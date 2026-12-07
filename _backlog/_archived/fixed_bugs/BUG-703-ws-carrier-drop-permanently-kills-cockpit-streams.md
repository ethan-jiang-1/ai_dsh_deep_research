---
status: 已修
severity: P0
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-703：瞬态 `remote.mux` WebSocket 断连（`RemoteStreamCarrierError`）永久杀死全部研究驾驶舱流且阻断 `client-load`

> 严重级别：P0｜发现：2026-12-07｜状态：已修 — `session-stream-store.ts` 接入 DSH 0.2.2 `RemoteStreamCarrierError` 识别与 `connection/reset` 透明重连（覆盖主会话共享流与 subagent 透传流），`dsh-seam.ts` + `index.ts` 接线宿主 `connection/reset` 事件，`client-load.entry.mjs` WS 断流恢复由红转绿（全程零 `console.error`）。

## 症状

1. 当 DSH 0.2.2 Web 端的 `remote.mux` WebSocket 发生一次瞬态断连（如网络抖动或服务端重启发 `1012`）并自动重连恢复后，`SessionStreamStore` 共享上游流与 subagent 透传流全部永久异常退出，导致 `ResearchStatusTab`、`ResearchStatusTitle`、`ResearchHeaderPill`、`watchDelivery`、`useMemberActivity`、`useGraphFeed` 同时死亡并向浏览器控制台抛出一连串 `console.error`（`[ResearchStatusTab] 活标题流失败 RemoteStreamCarrierError: api gateway: Remote stream WebSocket closed`、`[research-final] 交付监听流失败 RemoteStreamCarrierError: ...`）；
2. 在 `ResearchStatusTab` 点击「重试（Retry）」按钮仅递增文件扫描 `retryNonce`，已死亡的 journal 流 `useEffect` 永不重启，页面永久停留在断连/无实时更新态；
3. Batch 1 新引入的 `checks/smoke/client-load.entry.mjs`（含 `routeWebSocket('**/api/remote.mux')` 断流恢复探针）在干净 HEAD 上直接报红（`exit 1`）。

## 分诊与授权

- 严重级：P0 — 核心实时观测流与交付监听在一次瞬态断连后永久不可恢复，且直接打红官方 `client-load.entry.mjs` 冒烟门禁
- 表面 / 边界：`packages/deep-research-pack/src/client/session-stream-store.ts`、`index.ts`、`research-status/useStatusFeed.ts` / ② 客户端单测 + ④ 真实 Chromium（`client-load.entry.mjs`）
- DSH 不变量：DSH 0.2.2 Gateway 物理载体故障（`RemoteStreamCarrierError` + `connection/reset`）透明恢复，不把可恢复网络抖动暴露为终态流死亡
- 授权：用户 2026-12-07 显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第三轮探索性测试修复批（BUG-703…713）

## 复现

复现状态：稳定 — `source tools/env.sh && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home` 及 `explore-all.mjs` WS drop 100% 复现
边界：② 客户端单测 + ④ 真实 Chromium

1. 启动隔离 Web 端并打开绑定了研究会话的 `ResearchStatusTab`；
2. 对 `**/api/remote.mux` 触发一次服务端断连（code `1012`）并等待网关自动重连（`ready` 帧到达、`connection/reset` 派发）；
3. 观察浏览器控制台立刻打印 `[ResearchStatusTab] 活标题流失败 RemoteStreamCarrierError` 等 6 条错误，流订阅永不恢复。

## 根因（已证）

- DSH 0.2.2 `api/gateway` 明确将可重试物理断流标为 `RemoteStreamCarrierError`（跨 bundle 用 `error?.name === 'RemoteStreamCarrierError'` 判别），并在 WebSocket 重新握手成功后经 `ctx.emit('connection/reset')` 通知所有客户端消费方重订阅；
- `packages/deep-research-pack/src/client/session-stream-store.ts` 的 `startUpstream` 捕获任何上游错误（含 `RemoteStreamCarrierError`）即把错误广播给所有订阅者并永久销毁流条目，同时 `typeof target !== 'string'` 的 subagent 流直接透传未受载体恢复保护；
- `packages/deep-research-pack/src/client/index.ts` 未把 `scoped.on('connection/reset', ...)` 接入 `createSessionStreamStore`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `session-stream-store.ts` 统一实现 DSH 0.2.2 物理载体恢复循环（同时覆盖主会话共享流与 subagent 透传流）：识别 `RemoteStreamCarrierError`（按 `name` 跨 bundle 判别），等待 `connection/reset` 信号（或有界退避兜底，支持立即 `AbortSignal` 取消）后静默重连上游流并重放新 `history` 帧；所有业务/协议终态错误仍 fail-loud 传播。

## 修法

1. `session-stream-store.ts`：
   - 扩展 `createSessionStreamStore(rawFollow, options?)` 接收可选 `{ subscribeConnectionReset?: (listener: () => void) => () => void, retryDelayMs?: number, maxConsecutiveCarrierRetries?: number }`；
   - 导出/内置 `isRemoteStreamCarrierError(error)`（检查 `error instanceof Error && error.name === 'RemoteStreamCarrierError'`，或递归检查 `cause` 链，并兼容普通对象 `{ name: 'RemoteStreamCarrierError' }`）；
   - `startUpstream` 与 subagent 透传流遇到 `isRemoteStreamCarrierError` 且未 abort 时，不向订阅者报错也不删流，而是等待下一次 `connection/reset`（或在无订阅器时走有界退避）后重新调用 `rawFollow` 拉起新代次流；若连续载体重试超上限才升级为终态错误；
   - 收到非载体终态错误时维持原有 fail-loud 行为；
2. `client/index.ts`：向 `createSessionStreamStore` 注入 `subscribeConnectionReset: (listener) => scoped.on('connection/reset', listener)`；
3. 补齐先红后绿单测并实跑 `checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home` 证明全绿。

## 修复判据

1. 新增 `BUG-703` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. `checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home` 在 WS drop/recover 下全程零 `console.error` 并 exit 0；
3. `pnpm build && pnpm typecheck && pnpm lint && pnpm test && pnpm verify` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/session-stream-store.ts` 导出 `isRemoteStreamCarrierError()` 并为主会话共享流与 subagent 透传流增加等待 `connection/reset`（含兜底超时与连续重试上限）的物理载体恢复循环；`dsh-seam.ts` 新增 `subscribeConnectionResetOf()` 并由 `index.ts` 接入 `createSessionStreamStore`；`tests/cockpit/client/session-stream-store.spec.mjs` 增补先红后绿永久守卫；`checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home` 实测 ALL PASS。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/session-stream-store.ts",
    "packages/deep-research-pack/src/client/dsh-seam.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "tests/cockpit/client/session-stream-store.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --test --test-name-pattern=\"BUG-703\" tests/cockpit/client/session-stream-store.spec.mjs",
    "exit": 1,
    "output": "Error [RemoteStreamCarrierError]: api gateway: Remote stream WebSocket closed"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/session-stream-store.spec.mjs"
  }
}
```
