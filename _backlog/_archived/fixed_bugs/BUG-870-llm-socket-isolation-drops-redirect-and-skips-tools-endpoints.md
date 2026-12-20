---
status: 已修
severity: P1
opened: 2026-12-20
source: toolchain
---

# BUG-870：`llm-socket-isolation.cjs` 丢弃 `redirect: 'error'`、漏隔离 `/v1/tools/*` 并绕过代理

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；redirect 透传、/v1/tools 端点隔离、EnvHttpProxyAgent 代理 dispatcher、clearTimeout；去向：none — 机械修复；审查：通过 — agent 自审，isolation-preload 6 passed）

## 抓法
读 `tools/channel/llm-socket-isolation.cjs` 与 vendor `llm-deepseek/src/adapter.ts` 的 `redirect:'error'`；读 `cordis.patch.yml` 的 tools 端点与 vendor http-proxy 装配。

## 症状
- adapter 设 `redirect:'error'` 防 `x-api-key` 自定义头跨源泄露；预载 wrapper 调 `undici.fetch` 时未带 `redirect` → 默认 follow。
- 只匹配 `/messages`，漏 `/v1/tools/search`、`/v1/tools/fetch`（`cordis.patch.yml` 使用）。
- `new undici.Agent` 绕过 `dsh-util-http-proxy` 全局代理，并泄漏 10 分钟定时器。

## 分诊与授权
- 严重级：P1 — 认证头可能随跨源重定向外泄；tools 端点未走隔离；代理策略失效。
- 表面 / 边界：channel 运维工具（`tools/channel/llm-socket-isolation.cjs`） / ② 行为
- DSH 不变量：fail-loud — 安全选项必须原样透传
- 触及面：入口链 / 运维通道
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：未复现 — 读法协议：读 `llm-socket-isolation.cjs` 的 `undici.fetch` options（缺 redirect）与 `deepSeekMessagesUrl` 的 `/messages` 匹配、以及 `new undici.Agent` 与 `dsh-util-http-proxy` 的装配差异即可判定；实跑需构造重定向 / 代理环境。

## 根因（假设 → 已证）
wrapper 复制 fetch init 时漏 `redirect` 字段；URL 匹配范围只覆盖 `/messages`。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「包装 fetch 未逐字段透传安全选项；端点匹配写死旧路径」。

## 修法
透传 `redirect`；URL 匹配覆盖 `/v1/tools/search|fetch`；使用与 DSH 相同的 proxy dispatcher 或显式尊重 `HTTP(S)_PROXY`；清理定时器。

## 修复判据
重定向不被跟随（自定义头不跨源）；tools 端点走隔离 agent；代理环境生效。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`tests/checks/repo/isolation-preload.test.ts` 6 passed）

```json fix-evidence
{
  "changes": ["tools/channel/llm-socket-isolation.cjs", "tests/checks/repo/isolation-preload.test.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/checks/repo/isolation-preload.test.ts -t BUG-870", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/checks/repo/isolation-preload.test.ts -t BUG-870", "exit": 0 },
  "guard": { "path": "tests/checks/repo/isolation-preload.test.ts" }
}
```
