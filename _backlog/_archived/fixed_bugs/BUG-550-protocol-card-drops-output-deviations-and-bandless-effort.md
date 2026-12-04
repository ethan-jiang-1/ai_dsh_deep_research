---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-550：`ProtocolCard` 静默丢弃 `protocol.json` 中的 `output` 与 `deviations` 字段，且 `band` 缺席时整行隐藏 `nodesMax`

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — ProtocolCard 在 band 为 null 时独立展示 nodesMax，并完整渲染 output（形态/受众/篇幅）与 deviations 条目，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
`protocol-fold.ts` 已从 `protocol.json` 解码出 `output`（`shape` / `audience` / `lengthMin-lengthMax`）与 `deviations`（立项后的偏离记录），以及 `effort.nodesMax`。但在「研究状态」页签的 `ProtocolCard` 摘要卡中：
1. `output` 与 `deviations` 信息从未被渲染，用户在状态卡上看不到约定输出形态、目标读者与已批准偏离记录；
2. 当 `effort.band` 为空（`null`）而 `effort.nodesMax` 非空（如 `12`）时，整条投入预算行直接不渲染，丢失节点上限预算。

## 分诊与授权
- 严重级：P2（HITL1 契约关键约定信息与偏离记录在状态契约卡上静默缺席）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-status/ProtocolCard.tsx` × `protocol-fold.ts`
- DSH 不变量：模型写入契约与用户可见面一致
- 触及面：`packages/deep-research-pack/src/client/research-status/ProtocolCard.tsx:123-145`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — RTL 渲染含完整字段的 `ProtocolContract`（`explore-rtl-probe.mjs` `protocolCardDropsFields`）
边界：keyless，传入 `output: { shape: 'comparison_table', audience: 'UNIQUE_AUDIENCE_CTO', ... }`、`deviations: ['UNIQUE_DEVIATION_NOTE']` 与 `effort: { band: null, nodesMax: 12 }`

实测输出（`explore-rtl-probe.mjs`）：
```json
"protocolCardDropsFields": {
  "renderedText": "研究契约（protocol.json）已定稿v1方法 fact-check信源 官方 · 一手优先 · 近 12 个月质量门 ≥3 · 主张核查 · 报告+主张双审",
  "showsAudience": false,
  "showsDeviations": false
}
```
（注：`effort` 行的 `nodesMax: 12` 也未出现在文本中。）

## 根因（假设 → 已证）
已证：`ProtocolCard.tsx:127-143` 仅渲染了 `method`、`effort`（强依赖 `effort.band` 非空）、`sourceScope` 和 `gates`，未消费 `contract.output` 与 `contract.deviations`。

## 牵出的失败类
- 同机制第 1 次｜处置：核对 `content/templates/run/protocol.json` 所有核心契约字段与摘要卡呈现对齐

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：只要 `effort?.band != null || effort?.nodesMax != null` 即渲染投入行；补齐紧凑的 `output`（形态/读者/篇幅）与非空 `deviations` 提示条。

## 修复判据
1. `ProtocolCard` 正常呈现 `output` 摘要与非空 `deviations`，且仅设 `nodesMax` 时仍展示节点上限。
2. 在 [tests/](../../../tests/) 补充完整 `ProtocolContract` 渲染回归断言。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/ProtocolCard.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-status/protocol-radar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-status/protocol-radar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-550：band=null 时仍须展示 effort.nodesMax 与 output / deviations"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-status/protocol-radar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-status/protocol-radar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
