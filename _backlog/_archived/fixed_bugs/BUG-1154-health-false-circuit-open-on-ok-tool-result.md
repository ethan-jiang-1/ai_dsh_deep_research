---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1154：health.ts 在 isError:false 的成功 tool/result 正文匹配 Error: 误锁 circuit_open

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 对抗输入探索（Node v24.23.0 动态复现）

## 症状
当工具成功读取了包含 `Error: [guard:failure-streak] quoted in doc` 行首文本的文档（`isError: false`）时，`runHealthOf` 仍误报 `blockedByGuard: "circuit_open"` 与 `stalled: true`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：model-visible ⟺ logged
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F2-projection-drift；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
runHealthOf([{ type: "tool/result", time: 1000, data: { message: { isError: false, content: [{ type: "text", text: "Error: [guard:failure-streak] quoted in doc" }] } } }], { now: 1000 + 31 * 60_000 })
// Actual: { blockedByGuard: "circuit_open", stalled: true }
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/run/health.ts:45` 在校验 `isError === true` 之前无条件匹配 `/^\s*Error:/i` 并传入 `guardBlockOf`。
根因证据：Node v24.23.0 动态复现：`{"blockedByGuard":"circuit_open","stalled":true}`。
DSH 不变量：违反 model-visible ⟺ logged。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 失败分类只信任结构化 `isError` 信号

## 修法
仅在 `data?.isError === true || message?.isError === true || blockIsError` 为真时提取错误与熔断标签；成功工具正文绝不触发 `circuit_open`。

## 修复判据
`isError: false` 读取含 `Error: [guard:failure-streak]` 的文档不触发熔断；`isError: true` 真实熔断正常告警。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/health.ts",
    "tests/contracts/round7-wave1.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1154\"",
    "exit": 1,
    "output": "AssertionError: false circuit_open"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1154\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave1.spec.ts"
  }
}
```
