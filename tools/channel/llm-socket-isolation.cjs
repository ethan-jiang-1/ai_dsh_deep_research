// tools/channel/llm-socket-isolation.cjs — api.deepseek.com 请求的 socket 隔离（NODE_OPTIONS 预载，
// 用户指令 2026-10-13：「LLM 沟通和 web search 沟通不要复用 socket，用独立的 socket」）。
// 依据（postmortem 2026-10-13）：上游边缘对长命复用连接有相位性故障（零响应头 + 未声明 brotli 体，
// 实拍 64 健康 → 2 秒 → 23 垃圾的硬切换），而全新连接在 150+ 次受控请求中从未失败。
// 隔离版 soak 实证：LLM 流隔离后零异常，但**留在共享池的搜索客户端挨了 44 次零头**——故全量隔离。
// 语义：api.deepseek.com 的 POST /messages（LLM 流 + web_search 两类性质）→ 每请求一次性
// undici Agent（connections:1），响应体读尽后关闭——**永不复用 socket**；其余流量透传。
// 不改路由、不改协议、不碰 vendor；移除 = 摘掉 NODE_OPTIONS 一行。
// 家 = postmortem 2026-10-13 + 本文件头注；验收 = 隔离 soak（全量隔离后零头 = 0）。
const PATH = require('node:path');
const TAG = '[llm-socket-isolation]';
const AGENT_MAX_LIFETIME_MS = 10 * 60_000; // 兜底：流未终结也限时关闭，防 socket 泄漏
let undiciCache = null;
const undiciOf = () => {
  if (undiciCache === null) {
    try {
      // 纯 Node 目录扫描：路径含空格也不再经 shell 拆词（BUG-810）。
      const { readdirSync, existsSync } = require('node:fs');
      const pnpmDir = PATH.join(__dirname, '..', '..', 'vendor', 'dsh', 'node_modules', '.pnpm');
      const names = readdirSync(pnpmDir).filter(name => name.startsWith('undici@'));
      const dir = names
        .sort()
        .map(name => PATH.join(pnpmDir, name, 'node_modules', 'undici'))
        .find(candidate => existsSync(PATH.join(candidate, 'index.js')));
      if (dir === undefined) throw new Error('vendor pnpm 树里找不到 undici');
      undiciCache = require(PATH.join(dir, 'index.js')) ?? createRequireFallback(dir);
    } catch (e) {
      console.error(`${TAG} 初始化失败（LLM 请求退回全局池）: ${e.message}`);
      undiciCache = false;
    }
  }
  return undiciCache || null;
};
function createRequireFallback(dir) {
  const { createRequire } = require('node:module');
  return createRequire(PATH.join(dir, 'package.json'))('undici');
}
/** fetch 入参 → URL 字符串（string / URL / Request 三态；其余形态按空串处理 = 不隔离）。 */
function urlOf(input) {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  if (input !== null && typeof input === 'object' && typeof input.url === 'string') return input.url;
  return '';
}
const orig = globalThis.fetch;
let rideCount = 0;
let unisolatedCount = 0;
function requestOf(input) {
  if (input === null || typeof input !== 'object' || input instanceof URL) return null;
  return typeof input.method === 'string' || input.headers !== undefined || input.body !== undefined ? input : null;
}

function deepSeekMessagesUrl(url) {
  let parsed;
  try { parsed = new URL(url); } catch { return false; }
  const path = parsed.pathname.replace(/\/+$/, '');
  return parsed.hostname === 'api.deepseek.com' && (
    path.endsWith('/messages') || path === '/v1/tools/search' || path === '/v1/tools/fetch'
  );
}

// BUG-870：走 DSH 同一套代理环境语义（HTTP(S)_PROXY / ALL_PROXY / NO_PROXY），否则 `new Agent`
// 会绕开 dsh-http-proxy 装好的全局 dispatcher。单独 per-request agent 仍保证 connections:1。
function isolationDispatcher(undici) {
  const env = process.env;
  const httpProxy = env.HTTP_PROXY ?? env.http_proxy ?? env.ALL_PROXY ?? env.all_proxy;
  const httpsProxy = env.HTTPS_PROXY ?? env.https_proxy ?? httpProxy;
  const noProxy = env.NO_PROXY ?? env.no_proxy;
  if ((httpProxy || httpsProxy) && typeof undici.EnvHttpProxyAgent === 'function') {
    return new undici.EnvHttpProxyAgent({
      connections: 1,
      ...(httpProxy ? { httpProxy } : {}),
      ...(httpsProxy ? { httpsProxy } : {}),
      ...(noProxy ? { noProxy } : {}),
    });
  }
  return new undici.Agent({ connections: 1 });
}

globalThis.fetch = async function llmSocketIsolationFetch(input, init) {
  let issued = false; // 一次性请求是否已发出——已发出则任何异常都原样抛出，绝不回落双发
  try {
    const url = urlOf(input);
    const request = requestOf(input);
    // method 大小写无关；Request 单参形态的 method/headers/body/signal 都要读（BUG-810）。
    const method = String((init && init.method) ?? request?.method ?? 'GET').toUpperCase();
    const isDeepSeekPost = deepSeekMessagesUrl(url) && method === 'POST';
    if (!isDeepSeekPost) return orig(input, init);
    const undici = undiciOf();
    if (undici === null) {
      // 初始化失败的回落必须**逐次可数**（BUG-028 判据底线：回退路径可数且不静默）。
      // undiciOf() 只记一次初始化日志并缓存失败——不在此逐次计数，长跑里整段未隔离将无迹可循。
      unisolatedCount += 1;
      console.warn(`${TAG} ⚠ 未隔离请求 #${unisolatedCount}（undici 不可用——回落全局池；核法 = 本行计数 + 修 vendor 构建产物）`);
      return orig(input, init);
    }
    rideCount += 1;
    const n = rideCount;
    if (n <= 3) console.warn(`${TAG} 第 ${n} 次骑行一次性连接（此后的不再逐条打印）`);
    const agent = isolationDispatcher(undici);
    const rawHeaders = (init && init.headers) ?? request?.headers ?? {};
    const headers = rawHeaders instanceof Headers ? Object.fromEntries(rawHeaders.entries()) : rawHeaders;
    let body = init !== undefined && 'body' in init ? init.body : request?.body;
    if (body === undefined && request !== null && request.body !== null) {
      try { body = Buffer.from(await request.clone().arrayBuffer()); } catch { body = request.body; }
    }
    const signal = (init && init.signal) ?? request?.signal;
    const redirect = (init && init.redirect) ?? request?.redirect;
    // 生命周期：响应体读尽（tee 旁路跟随到真末尾——vendor 在 message_stop 后弃读也不影响）
    // 或超时兜底 → 关闭 Agent（socket 随之释放，永不回池）。
    let closed = false;
    let lifetimeTimer;
    const close = () => {
      if (closed) return;
      closed = true;
      if (lifetimeTimer !== undefined) clearTimeout(lifetimeTimer);
      agent.close().catch(() => {});
    };
    lifetimeTimer = setTimeout(close, AGENT_MAX_LIFETIME_MS);
    lifetimeTimer.unref?.();
    issued = true;
    let res;
    try {
      // signal 保留调用方取消语义
      const streamBody = body !== null && typeof body === 'object' && typeof body.getReader === 'function';
      res = await undici.fetch(url, {
        method: 'POST',
        headers,
        ...(body === undefined ? {} : { body }),
        ...(streamBody ? { duplex: 'half' } : {}),
        ...(signal === undefined ? {} : { signal }),
        ...(redirect === undefined ? {} : { redirect }),
        dispatcher: agent,
      });
    } catch (e) {
      close(); // 失败必须关 Agent——否则每次失败泄漏一条 socket/句柄（长跑实证）
      throw e; // 不回落共享池：交给 vendor 重试策略（重试再走隔离 = 新连接）
    }
    if (res.body) {
      const [a, b] = res.body.tee();
      void (async () => { try { const rd = b.getReader(); try { for (;;) { const { done } = await rd.read(); if (done) break; } } catch { /* 弃读/中断视为结束 */ } } catch { /* getReader 失败也视为结束 */ } finally { close(); } })();
      return new Response(a, { status: res.status, statusText: res.statusText, headers: res.headers });
    }
    close();
    return res;
  } catch (e) {
    if (issued) throw e; // 已发出过一次性请求：原样抛，绝不双发、绝不踩共享池
    console.error(`${TAG} 预载侧异常（透传全局池）: ${e.message}`);
    return orig(input, init);
  }
};
// 预载自证（boot-run 导出 DSH_ISOLATION_ANNOUNCE=1）：让 boot 日志留下**确定性**证据行。
// 逐请求的"第 N 次骑行"行只在真有 LLM/web_search 调用时出现，故判读"隔离下"前不能只靠它；
// 本行在预载成功装载时无条件打印（stderr → boot-run 的 tee 进 web.log）。缺席 = 未隔离。
if (process.env.DSH_ISOLATION_ANNOUNCE === '1') {
  console.warn(`${TAG} 预载已生效 pid=${process.pid}（判读"隔离下"前先核本行；缺席 = 未隔离）`);
}
