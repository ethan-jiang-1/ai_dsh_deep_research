---
status: 已修
severity: P1
opened: 2026-12-23
source: audit
---

# BUG-1164：ResearchHeaderPill/useStatusFeed 用绝对路径判 /final/ 误判根交付悬垂且每事件闪清胶囊

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51/RE-31 路径边界与状态机源码审计（BUG-1103 残差）

## 症状
工作区位于 `/Users/me/final/ws/drt_demo/final.md` 时，`!path.includes("/final/")` 恒为 `false`，合法根 `final.md` 交付被误判悬垂；同时 `ResearchHeaderPill` 在每条 `tool/result` 触发 `scanTrigger` 时同步清空 `diskDelivered` 造成「已交付」胶囊闪烁/丢状态。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：client / ② 行为
- DSH 不变量：model-visible ⟺ logged
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F2-projection-drift；批 Note：待补

## 复现
复现状态：未动态跑 React hook — 源码机制确定
边界：client / ② 行为
传入 `fromReceipt.path = "/tmp/final/ws/drt_demo/final.md"` 计算 `isRootFinal` 得 `false`；已交付 run 收到 `tool/result` 时 `useEffect` 执行 `setDiskDelivered(null)`。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx:110-112,138-154` 与 `useStatusFeed.ts:369-379` 未先截取 bundle 相对路径且在异步重读前同步清空已确认状态。
根因证据：源码行核对：`ResearchHeaderPill.tsx:110-112,138` 与 `useStatusFeed.ts:369-371`。
DSH 不变量：违反 model-visible ⟺ logged。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1103）｜处置：类修 — 复用 bundle-relative 根判定，仅切 bundle/delivery 时清状态

## 修法
先抽 `drt_<slug>/` 后相对路径再判 `rel === "final.md"`；`scanTrigger` 变动时保留上一次 `diskDelivered` 直到新读返回（仅 `sessionId`/`slug`/`delivery` 切换时清空）。

## 修复判据
祖先目录含 `/final/` 的工作区根 `final.md` 正确判 `isRootFinal === true`；同 bundle 收到 `tool/result` 时胶囊不闪烁。

## 修复关联
BUG-1103 残差（已归档）（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "tests/contracts/round7-wave2.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave2.spec.ts -t \"BUG-1164\"",
    "exit": 1,
    "output": "AssertionError: diskDelivered cleared on scanTrigger"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave2.spec.ts -t \"BUG-1164\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave2.spec.ts"
  }
}
```
