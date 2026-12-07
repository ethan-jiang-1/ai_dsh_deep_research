// scene-pack.mjs — 场景包（scene-capture 产物）的读取与列示纯函数（2026-10-21 卫生轮）。
//
// 为什么存在（六维卫生评审维度6 高项）：scene-capture 只管「抓」——抓完的场景包此前全仓
// 零消费者（grep 实证；runtime/README 目录表也没登记 scenes/），「看见当时页面」的闭环缺
// 读取半边（抓了只能人肉逐文件开；"三天前页面坏了"零存量可看）。本模块收读取半边：
// CLI 壳 = scene-capture 的 --list / --show 子命令；keyless 契约测试钉住
// （tests/run/analyze/scene-pack.spec.mjs——缺件与坏 meta 不静默）。
// 场景包形态（写盘正本 = scene-capture.mjs）：page.png / page.html / body.txt /
// console.txt / meta.json（url 已脱敏 / at / screenshot / consoleProblems / exceptions）。
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

/** 场景包五件套（与 scene-capture 写盘契约同清单；测试消费防漂移）。 */
export const PACK_FILES = ['page.png', 'page.html', 'body.txt', 'console.txt', 'meta.json'];

/**
 * 读单个场景包 → 概要。
 * 缺件如实标记 `present:false`（不装在场）；meta.json 不可解析 = `meta:null` + `metaError`
 * 带原因（不静默吞）；目录缺席 = null（CLI 壳负责 fail-loud 提示，纯函数不猜）。
 * @returns {{name:string, mtime:number, files:Object, sessionExportZip:{present:boolean, bytes?:number}, meta:Object|null, metaError:string|null,
 *   consoleProblems:number|null, exceptions:number|null}|null}
 */
export function readScenePack(dir) {
  if (!existsSync(dir)) return null;
  const files = {};
  for (const f of PACK_FILES) {
    const p = join(dir, f);
    files[f] = existsSync(p) ? { present: true, bytes: statSync(p).size } : { present: false };
  }
  let meta = null;
  let metaError = null;
  if (files['meta.json'].present) {
    try {
      meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
    } catch (error) {
      metaError = String(error?.message ?? error);
    }
  }
  const zipPath = join(dir, 'session-export.zip');
  const sessionExportZip = existsSync(zipPath)
    ? { present: true, bytes: statSync(zipPath).size }
    : { present: false };
  return {
    name: basename(dir),
    mtime: statSync(dir).mtimeMs,
    files,
    sessionExportZip,
    meta,
    metaError,
    consoleProblems: Array.isArray(meta?.consoleProblems) ? meta.consoleProblems.length : null,
    exceptions: Array.isArray(meta?.exceptions) ? meta.exceptions.length : null,
  };
}

/**
 * 扫描场景包根目录 → 概要列表（mtime 降序——最新现场先看；散件与点目录跳过）。
 * 根目录缺席 = 空数组（调用方区分「没抓过」与「抓了但空」由 CLI 壳提示承担）。
 */
export function listScenePacks(root) {
  if (!existsSync(root)) return [];
  /** @type {any[]} */
  const out = [];
  for (const ent of readdirSync(root, { withFileTypes: true })) {
    if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
    const pack = readScenePack(join(root, ent.name));
    if (pack !== null) out.push(pack);
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

/**
 * 调用控制面 `session/list`（DSH 0.2.2 `{ _request: {} }` + `items[0].sessionId` 线协议）
 * 与 `GET /api/session.export`，将目标会话（含子代）导包写为 `session-export.zip`。
 * 纯 IO 依赖注入（由调用方传 `httpRequest`/`authenticateUrl`，使回归层无网络闭包直测）。
 * @param {{
 *   targetUrl: string,
 *   explicitSessionId?: string | null,
 *   outDir: string,
 *   httpRequest: (url: string, init?: RequestInit) => Promise<any>,
 *   authenticateUrl?: (origin: string, token: string) => Promise<string>,
 * }} opts
 * @returns {Promise<{ ok: true, file: string, sessionId: string, bytes: number } | { ok: false, reason: string, sessionId?: string, status?: number }>}
 */
export async function exportSessionZip({ targetUrl, explicitSessionId = null, outDir, httpRequest, authenticateUrl }) {
  let parsedUrl;
  try {
    parsedUrl = new URL(targetUrl);
  } catch (err) {
    return { ok: false, reason: `invalid url: ${String(err)}` };
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return { ok: false, reason: `unsupported protocol: ${parsedUrl.protocol}` };
  }
  const trimmedExplicit = typeof explicitSessionId === 'string' ? explicitSessionId.trim() : '';
  try {
    const origin = parsedUrl.origin;
    const tok = parsedUrl.searchParams.get('token');
    const cookie = tok && typeof authenticateUrl === 'function' ? await authenticateUrl(origin, tok) : '';
    let sessionId = trimmedExplicit;
    if (!sessionId) {
      const listRes = await httpRequest(`${origin}/api/session/list`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
        body: JSON.stringify({
          type: 'client-request',
          rpcId: 'sc-list-1',
          method: 'session/list',
          payload: { args: { _request: {} } },
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!listRes.ok) {
        await listRes.body?.cancel?.().catch(() => {});
        return { ok: false, status: listRes.status, reason: `session/list HTTP ${listRes.status}` };
      }
      const listBody = await listRes.json().catch(() => null);
      if (listBody?.result?.ok === false) {
        return { ok: false, reason: `session/list RPC error: ${String(listBody.result.error?.message ?? 'unknown')}` };
      }
      /** @type {Array<{ sessionId?: unknown, blank?: unknown }>} */
      const items = Array.isArray(listBody?.result?.value?.items) ? listBody.result.value.items : [];
      const preferred = items.find((it) => it?.blank !== true && typeof it?.sessionId === 'string' && it.sessionId !== '')
        ?? items.find((it) => typeof it?.sessionId === 'string' && it.sessionId !== '');
      const firstId = preferred?.sessionId;
      if (typeof firstId !== 'string' || firstId === '') {
        return { ok: false, reason: 'session/list returned no active session to export' };
      }
      sessionId = firstId;
    }
    const exportUrl = `${origin}/api/session.export?sessionId=${encodeURIComponent(sessionId)}&includeDescendants=true`;
    const res = await httpRequest(exportUrl, {
      headers: cookie ? { cookie } : {},
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      await res.body?.cancel?.().catch(() => {});
      const reason = res.status === 404
        ? 'HTTP 404 (session missing or session-log-download disabled; boot with --inspector to enable /api/session.export)'
        : `HTTP ${res.status}`;
      return { ok: false, sessionId, status: res.status, reason };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(join(outDir, 'session-export.zip'), buf);
    return { ok: true, file: 'session-export.zip', sessionId, bytes: buf.byteLength };
  } catch (err) {
    return { ok: false, ...(trimmedExplicit ? { sessionId: trimmedExplicit } : {}), reason: String(/** @type {any} */ (err)?.message ?? err) };
  }
}
