---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1215：§Decisions 模板「最新在上」但 decisionsProtocolVersionOf 取最后一条：合法 v2 协议修订一律 protocol-audit 红

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-51 双投影 / RE-31 模板顺序差分（protocol-audit-core 直调，Node v24.23.0）

## 症状
§Decisions 按模板最新在上写（第1条 `protocol: v2`，旧 `protocol: v1` 留下面）。`decisionsProtocolVersionOf` 取 matches.at(-1) → 1；`checkProtocolStatus` 比 protocol.version=2 → red `protocol-status`「Decisions=1」，run-accept 被挡。BLOCK-1067 的回归测试只喂 oldest-first 顺序。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：gate / pure（protocol-core + protocol-audit-core）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — 协议版本自证
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-gates — 同源：§Decisions 协议版本解析；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：gate / pure（protocol-core + protocol-audit-core）
```
node --import tsx/esm runtime/bughunt8/gates/repro-decisions-order.ts
decisionsProtocolVersionOf = 1 (expected 2 per newest-on-top template)
node --import tsx/esm runtime/bughunt8/gates/repro-decisions-v2-audit.ts
RED count: 1 ; protocol-status §Decisions 的 protocol: vN 与 JSON 不一致（Decisions=1）
```

## 根因（假设 → 已证）
`checks/lib/gates/protocol-core.ts:232-237` 的 `protocolVersionIn` = matches.at(-1)（注释写「最新（最后一条）」）；但模板 `content/templates/run/question.md:75` 明写 `## Decisions（append-only，最新在上）`，protocol-guide.md:20-21 让协议级变更落第1条。同一 §Decisions 的轮次解析（round）也按轮次高低而非位置；这里两套口径漂移。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 以「最新在上」为文档正本取第一条，或解析条目序/时间并在两套顺序间明确裁决

## 修法
按模板取 §Decisions 中第一条（最新）`protocol: vN`；若要兼容 oldest-first 旧档，则按可识别的条目日期/轮次选最新，至少不能无脑 at(-1)。补双序测试。

## 修复判据
newest-on-top（v2 在第1条，v1 在下）→ 2 且 protocol-audit 绿；oldest-first 旧档仍能绿；无 §Decisions / 无 protocol → 既有 null 行为；不相等的协议版本仍红。

## 修复关联
none — 机械/局部修复（round8-wave2）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/protocol-core.ts",
    "tests/contracts/round8-wave2.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave2.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 10 failed (10)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave2.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave2.spec.ts"
  }
}
```
