# Agent Note: 预载隔离必须覆盖标准 Fetch 输入与真实路径解析（BUG-810）

Status: implemented
Archived: 2026-12-30

## Problem

`tools/channel/llm-socket-isolation.cjs` 是 LLM / web_search 的 socket 隔离预载，但把 Web Fetch
等价形态简化成 `(input, init)` 的散装字段：

- `fetch(new Request(url, { method: 'POST', ... }))`：单参 Request 时 `init=undefined`，
  `(init && init.method) === 'POST'` 恒 false，直接 `orig()` 共享池；headers/body/signal 也只从
  `init` 读。
- `fetch(url, { method: 'post' })`：method 大小写敏感，直接透传。
- `undiciOf()` 用未加引号的 `execSync('ls -d ' + path)` 找 vendor pnpm 树：工作区路径含空格时
  shell 拆词失败，初始化退化为全局池；`boot-run-body.sh` 的
  `NODE_OPTIONS="--require $ISOLATION_GUARD"` 同样在空格路径上断裂。

结果不是“隔离弱一点”，而是标准调用形态静默回到 2026-10-13 事故的共享长命连接池。

## Decision

1. **Fetch 输入全形态归一**：`urlOf` / `requestOf` 同时支持 `string | URL | Request`（及类 Request
   对象）；method 取 `init.method ?? input.method ?? 'GET'` 后 `toUpperCase()`；headers 从
   `init` 或 `Request` 取并转 plain object；body 优先 `init.body`，否则 `Request.clone().arrayBuffer()`；
   signal 从 `init` 或 `Request` 透传。
2. **URL 精确核对**：`new URL(url)` 后要求 `hostname === 'api.deepseek.com'` 且
   `pathname.endsWith('/messages')`；不再用 `url.includes(...)`，负控
   `https://example.com/?q=api.deepseek.com/messages` 不劫持。
3. **路径用纯 Node API**：`readdirSync(vendor/dsh/node_modules/.pnpm)` 找 `undici@*`，
   `existsSync(.../node_modules/undici/index.js)` 选中；彻底移除 `execSync` 拼 shell。
4. **NODE_OPTIONS 引号**：`boot-run-body.sh` 写
   `NODE_OPTIONS="--require \"$ISOLATION_GUARD\"..."`，含空格路径不再拆词（Node 的 NODE_OPTIONS
   解析器支持引号，已实测）。
5. **一次性请求失败仍不回落**：`issued` 后异常原样抛；body 为流时补 `duplex: 'half'`。

## Alternatives considered

- **只把 `init.method` 转大写**：Request 单参与含空格路径仍漏。否决。
- **信任 `url.includes('api.deepseek.com')`**：query 可伪造主机；必须 `new URL` 核 host/path。
  否决。
- **用 `execSync` 加 shell 引号**：仍是 shell 注入面；纯 fs 扫描更小且无转义规则。否决。
- **把 NODE_OPTIONS 改为 `--import` / 不引号**：`--import` 是 ESM 语义，预载是 CJS；引号已足够。
  否决。

## Consequences

- 标准 `fetch(new Request(...))`、小写 `post`、含空格仓路径都进入一次性 undici Agent；
  非 `api.deepseek.com` 主机/非 `/messages` 路径继续透传。
- 预载初始化不再依赖 shell 与 `ls`，路径空格/特殊字符不再使隔离静默降级。
- 一次性请求失败仍不双发、不回落共享池；流 body 以 `duplex: 'half'` 传给 undici。
- 结构守卫同时钉住“无 execSync”与 boot 的引号形态。

## Verification

- `node_modules/.bin/vitest run --project checks tests/checks/repo/isolation-preload.test.ts`
  （新增 Request/小写/负控/空格目录与结构断言；注入旧 `init.method === 'POST'` 后转红，还原后绿）。
- 手工复现：`node --input-type=commonjs` 注入假 `fetch` + 真预载，`origCalled=0`。
- `pnpm test`、`pnpm typecheck`。

## Related

- BUG-810（`_backlog/_archived/fixed_bugs/BUG-810-llm-socket-isolation-misses-request-lowercase-method-and-spaced-root.md`）
