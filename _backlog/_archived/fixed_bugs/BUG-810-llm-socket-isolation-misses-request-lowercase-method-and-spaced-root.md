---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-810：`llm-socket-isolation.cjs` 漏过 `Request` 入参、小写 `post` 方法及含空格仓路径，导致生产请求回落共享 socket 池

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-socket-isolation-fetch-and-path](../../../notes/implemented/bug-fix/2026-12-13-socket-isolation-fetch-and-path.md)）

## 症状
在 `tools/channel/llm-socket-isolation.cjs`（L18、L46–L48、L62、L72）与启动挂载面 `tools/channel/boot-run-body.sh`（L448）中，2026-10-13 事故（共享 HTTP 连接池导致上游零响应头 + 未声明 brotli 垃圾流）的预载隔离守卫在三类常见标准调用形态下直接漏放或退化为未隔离：
1. **传入 `fetch(new Request(url, { method: 'POST', ... }))` 时完全跳过隔离**：L48 仅判断 `(init && init.method) === 'POST'`——单参数 `Request` 时 `init` 为 `undefined`，`isDeepSeekPost` 恒为 `false`，直接走 `orig(input, init)` 共享池（同理，`headers`/`body`/`signal` 在 L62/L72 也仅从 `init` 读而未从 `Request` 读）；
2. **HTTP method 大小写敏感**：`fetch(url, { method: 'post' })` 因严格相等 `=== 'POST'` 同样透传 `orig` 共享池；
3. **仓路径含空格时初始化即崩回全局池**：L18 使用未加引号的 ``execSync(`ls -d ${PATH.join(...)}`)``，`ls -d` 在路径含空格时按空格拆成多参数导致报错找不到 `undici`，每次请求打印 `未隔离请求` 并直接降级回共享连接池（`boot-run-body.sh` L448 的 `NODE_OPTIONS="--require $ISOLATION_GUARD..."` 对含空格路径亦直接破裂）。

## 分诊与授权
- 严重级：P1 — Fetch API 标准 `Request` 调用或含空格工作路径静默失效，生产 LLM / web_search 流量退回共享连接池重现零响应头故障
- 表面 / 边界：tools/channel (`llm-socket-isolation.cjs`, `boot-run-body.sh`) / CommonJS 预载拦截边界（`node`）
- DSH 不变量：verify the world（标准 `fetch(Request | string | URL, init)` 全输入形态及含空格路径不退化回共享池）
- 触及面：none — 局部修复（run 通道隔离脚本）
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W13 — 批 Note：[2026-12-13-socket-isolation-fetch-and-path](../../../notes/implemented/bug-fix/2026-12-13-socket-isolation-fetch-and-path.md)

## 复现
复现状态：稳定 — `fetch(new Request(...))` 与 `{ method: 'post' }` 全部穿透 `llm-socket-isolation.cjs` 直接调用原生 `orig`（`origCalled: 2`）；含空格目录下退回全局池打出 `⚠ 未隔离请求 #1`
边界：`tools/channel/llm-socket-isolation.cjs` 预载运行边界（`node --input-type=commonjs`）

```sh
node --input-type=commonjs -e '
(async () => {
  let origCalled = 0;
  globalThis.fetch = async () => { origCalled++; return { ok: true, status: 200 }; };
  require("./tools/channel/llm-socket-isolation.cjs");
  await fetch(new Request("https://api.deepseek.com/anthropic/v1/messages", { method: "POST", body: "{}" }));
  await fetch("https://api.deepseek.com/anthropic/v1/messages", { method: "post", body: "{}" });
  console.log(JSON.stringify({ origCalled }));
})();
'
```

实测输出：
- `{"origCalled":2}`（两条目标 POST `/messages` 请求均绕过一次性 `undici.Agent`，直接回落调用未隔离的 `orig`）；
- 当源码副本置于含空格目录（`dir with space/`）且含有效 `vendor/dsh/.../undici` 时，stderr 输出 `[llm-socket-isolation] 初始化失败（LLM 请求退回全局池）: vendor pnpm 树里找不到 undici` 与 `⚠ 未隔离请求 #1`。

## 根因（假设 → 已证）
已证：`llm-socket-isolation.cjs` 把 Web Fetch API 等价形态简化成 `(input, init)` 散列读取，未对 `input instanceof Request`（或类 Request 对象）提取 `method`、`headers`、`body`、`signal` 与归一化大写 `method.toUpperCase() === 'POST'`；同时用 `execSync('ls -d ' + unquotedPath)` 在 shell 中寻找 `undici` 而未用 Node 原生 `fs.readdirSync` 或引号转义。

根因证据：`tools/channel/llm-socket-isolation.cjs` L17–L20、L33–L38、L46–L72 与 `tools/channel/boot-run-body.sh` L448，以及上方复现输出。
DSH 不变量：网络隔离层对 Web 标准 `Request` / `init` 等价语义及 POSIX 合法路径保持全覆盖。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（纯 Node API 查找 `undici` 消除 `ls -d` shell 注入/空格断裂；全面适配 `Request | URL | string` 与大小写无关 method）

## 修法
1. 在 `tools/channel/llm-socket-isolation.cjs` 用纯 Node `readdirSync` 查找 `vendor/dsh/node_modules/.pnpm/undici@*` 目录，彻底移除未加引号的 `execSync('ls -d ...')`；
2. 同时从 `init` 与 `input instanceof Request`（及类 Request 对象）提取规范化大写 `method`、`URL`（并用 `new URL` 精确核对 `hostname === 'api.deepseek.com'` 与路径而非脆弱子串）、`headers`、`body`/`arrayBuffer()` 与 `signal`。

## 修复判据
- 报告例：`fetch(new Request('https://api.deepseek.com/anthropic/v1/messages', { method: 'POST', body: '{}' }))`、`fetch(url, { method: 'post' })` 与含空格父目录加载时，均进入一次性隔离通道而不触发 `origCalled` 或 `初始化失败`；
- 邻接变体：`fetch(new Request(url, { method: 'POST', headers: new Headers({'x-a':'1'}) }))` 同样正确透传请求头并走隔离 Agent；
- 负控/互补态：非 `api.deepseek.com` 的 GET/POST 请求（如 `https://example.com/?q=api.deepseek.com/messages`）仍透传默认 `globalThis.fetch` 不被误劫持。

## 修复关联
修复已进树（W13 批）：Fetch 输入全形态归一、method 大写化、`new URL` 精确 host/path、纯 fs 扫描 undici、boot `--require` 路径引号化。去向：implemented — 批 Note [2026-12-13-socket-isolation-fetch-and-path](../../../notes/implemented/bug-fix/2026-12-13-socket-isolation-fetch-and-path.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["tools/channel/llm-socket-isolation.cjs", "tools/channel/boot-run-body.sh", "tests/checks/repo/isolation-preload.test.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project checks tests/checks/repo/isolation-preload.test.ts -t 'BUG-810'（注入旧 init.method==='POST' 判定）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project checks tests/checks/repo/isolation-preload.test.ts -t 'BUG-810'", "exit": 0 },
  "guard": { "path": "tests/checks/repo/isolation-preload.test.ts" }
}
```
