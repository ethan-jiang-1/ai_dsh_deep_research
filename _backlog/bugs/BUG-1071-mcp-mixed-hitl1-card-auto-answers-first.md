---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1071：混有 research_type 与歧义澄清题的问卡被归为 hitl1_intake 并静默用 options[0] 替用户作答

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C7（RE-51 / RE-31）：构造同卡含 `research_type` + `scope_region`（国内/海外）；动态复现。

## 症状

`resolveHitlQuestion` 返回 `{ action: "reply", cardKind: "hitl1_intake", answers: [{ id: "research_type", selected: ["comparison"] }, { id: "scope_region", selected: ["国内"] }] }`，违背不猜原则替用户拍板了范围。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：mcp（mcp/src/hitl-resolver.ts） / ② 行为
- DSH 不变量：fail-loud — 未知澄清子题绝不得静默自动猜选第一项（N3）
- 触及面：mcp 公共行为 / HITL 安全
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `resolveHitlQuestion`

```text
resolveHitlQuestion({
  questions: [
    { id: 'research_type', question: 'Type', options: [{ label: 'comparison' }] },
    { id: 'scope_region', question: '国内还是海外？', options: [{ label: '国内' }, { label: '海外' }] },
  ],
  hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
})
// Actual: action='reply', silently answers scope_region=['国内']
```

## 根因（假设 → 已证）

已证：`mcp/src/hitl-resolver.ts:114-120,244-275` 只要任一题 `id === "research_type"` 就把整卡判成 `hitl1_intake`，随后对卡内**所有**问题无差别启用 `fallbackToFirst: true`。

## 牵出的失败类

- 同机制第 2 次（与 BUG-962/963 混卡自动答同类）｜处置：类修。

## 修法

对非标准 HITL1 槽位（不在结构化白名单内的额外澄清题）禁用 `fallbackToFirst`，存在未知必填澄清题时整卡 `suspend`（`mustAskUser: true`）。

## 修复判据

- 含 `scope_region` 的混合卡返回 `action: "suspend", mustAskUser: true`；纯标准 HITL1 三问卡照常按推荐/偏好自动应答。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "mcp/src/hitl-resolver.ts",
    "mcp/tests/unit/hitl-resolver.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-1071",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-1071",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/hitl-resolver.spec.ts"
  }
}
```
