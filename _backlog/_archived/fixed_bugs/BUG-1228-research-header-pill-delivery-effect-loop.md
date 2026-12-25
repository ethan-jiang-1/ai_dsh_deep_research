---
status: 已修
severity: P1
opened: 2026-12-25
source: audit
---

# BUG-1228：ResearchHeaderPill 把每渲染新建的 delivery 对象放进 effect 依赖 → 交付后无限重渲染并反复读 question.md（BUG-1164 回归）

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 特征化/React 状态机探针（jsdom + RTL，vitest probe，Node v24.23.0）

## 症状
有 delivered 事件 + question.md 的会话：900ms 内 question.md 被读 51 次（探针上限）、list() 202 次，render loop 永不静止；去掉 question.md 的同树负控 1.8s 只读 3 次并 settle。无 read cap 时 act 60s 超时（真无限）。机制：render → reset effect 清 questionText=null → scan effect read question.md → setQuestionText → re-render → delivery 新对象 → reset → …

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：client / ② 行为（in-process React）
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 会话 header 的 ResearchHeaderPill（每个 research 会话都挂）
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-client-ui — 同源：effect 依赖身份（BUG-1164 回归）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：client / ② 行为（in-process React）
```
node_modules/.bin/vitest run --config runtime/bughunt8/client-ui/vitest.probe.config.ts --reporter=verbose
PROBE question.md reads (with question.md): 51 listCalls: 202
PROBE question.md reads (without question.md): 3 listCalls: 7
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx:92` 的 `delivery = latestFinalDeliveryForSlug(...)` 每次调用返回新对象（`lib/run/final-target.ts:296-308` 新建字面量）；round-7（BUG-1164）把 delivery 加进 :106-110 的 reset effect 依赖（原只 [sessionId, slug]）。reset effect 每 render 清 questionText → :120-129 的 scan effect（也依赖 delivery）读完 setQuestionText → 新 render → 新 delivery → 再清……。现有回归只 grep 源码/在循环起势前 unmount。

## 牵出的失败类
- 同机制第 2 次（承 BUG-1164 的依赖修复）｜处置：类修 — effect 依赖用稳定值（delivery path/version 的 primitive identity），不是每次派生的对象

## 修法
把依赖改成稳定 primitive（如 deliveryPath / deliveryVersion，或 useMemo 按 value 缓存），或把 reset 的触发条件与 render 值身份解耦；同时让 scan effect 的写回只在新值不同时 set。

## 修复判据
delivered + question.md 场景 1s 内读取 ≤ 2 次且 listCalls 有界、渲染 settle；无 question.md 负控不变；真 delivery 变化（新版本/新 slug）仍触发一次重置重扫；BUG-1164 的 pill 行为回归仍绿。

## 修复关联
none — 机械/局部修复（round8-wave5）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx",
    "tests/cockpit/client/round8-wave5.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/round8-wave5.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 2 failed (2)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/round8-wave5.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/round8-wave5.spec.ts"
  }
}
```
