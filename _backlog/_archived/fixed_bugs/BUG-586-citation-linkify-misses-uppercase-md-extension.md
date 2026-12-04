---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-586：`linkifyEvidenceCitations` 拒绝大写 `.MD` 扩展名证据卡，导致正文引用不链化

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — linkifyEvidenceCitations 正则兼容大小写 .[mM][dD] 扩展名证据卡路径，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
`isEvidenceCardName()`（`artifact-content.ts`）与 `parseEvidenceAddress()`（`evidence-card.ts`）均按大小写不敏感匹配 `.md`/`.MD` 证据卡，但终稿行内引用链化器 `linkifyEvidenceCitations` 却只认小写 `.md`。当正文或草稿包含 `[来源: evidence/REPORT.MD]` 或 `[evidence/REPORT.MD]` 时，文本保持原样不被转为可点击证据卡引用（悬停预览与右侧栏对照联动全部失效）。

## 分诊与授权
- 严重级：P2（大写后缀 `.MD` 在证据目录中被计数/寻址，却在终稿交互引文里失灵，上下游大小写口径分裂）
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/citation-linkify.ts`
- DSH 不变量：同一证据卡文件名规则在发现/寻址与终稿引用链化之间应保持大小写一致性（或同步检查 `artifactPolicyOf`）
- 触及面：`packages/deep-research-pack/src/lib/run/citation-linkify.ts`
- 授权：待定（正尾扩展名加 `/i` 大小写不敏感或复核 `artifactPolicyOf`）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch5.mjs` `K3_citationLinkifyRejectsUppercaseMD`。

实测输出：
```json
{
  "isEvidenceCardNameUpper": true,
  "isEvidenceAddressUpper": true,
  "linkifyUpper": "See [来源: evidence/REPORT.MD] for details",
  "linkifyUpperBare": "See [evidence/REPORT.MD] for details"
}
```

## 根因（假设 → 已证）
已证：`citation-linkify.ts` 匹配 `evidence/<card>.md` 的正则未使用 `i` 标志或大小写不敏感扩展名，与 `artifact-content.ts:61` 及 `evidence-card.ts:32` 的 `/i` 口径不一致。

## 牵出的失败类
证据文件扩展名正本用 `/i` 放行大写 `.MD`，下游正则却硬编码小写 `.md` 造成局部失效。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/citation-linkify.ts",
    "tests/cockpit/lib/run/citation-linkify.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/run/citation-linkify.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-586：引用 `evidence/report.MD` 未被 linkifyEvidenceCitations 转成可读链接"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/run/citation-linkify.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/citation-linkify.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
