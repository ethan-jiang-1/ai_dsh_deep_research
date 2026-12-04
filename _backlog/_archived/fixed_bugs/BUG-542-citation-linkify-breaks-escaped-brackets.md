---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-542：`linkifyEvidenceCitations` 误改写带反斜杠转义的引用（`\[来源: evidence/foo.md]`）

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — citation-linkify 按奇偶反斜杠判定转义且不再在未成链 [ 处截断前置反斜杠，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
终稿 Markdown 中若存在用反斜杠显式转义、意图按纯字面展示的引用示例（例如反斜杠转义方括号），`linkifyEvidenceCitations()` 仍会匹配并把未封闭转义的后半段改写成破坏括号语法的半残链接格式，使字面括号变成畸形链接与裸路径尾巴。

## 分诊与授权
- 严重级：P2（Markdown 转义写法在终稿呈现层被改写破坏）
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/citation-linkify.ts`
- DSH 不变量：呈现层预处理器只转换真实引用语法，不误伤代码块、行内代码、既有链接及转义 `[`
- 触及面：`packages/deep-research-pack/src/lib/run/citation-linkify.ts:13-52`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — 直接调用 `linkifyEvidenceCitations`（`explore-lib-probe-2.mjs`）
边界：纯函数单测，无外部依赖

实测输出（`explore-lib-probe-2.mjs`）：
```text
输入：'Escaped syntax \\[来源: evidence/foo.md\\] or \\[来源: evidence/bar.md]'
输出：'Escaped syntax \\[来源: evidence/foo.md\\] or \\[来源: evidence/bar.md](evidence/bar.md)'
```

## 根因（假设 → 已证）
已证：`CITATION_RE` 匹配 `[` 前未检查前置奇数个反斜杠转义；在 `replaceCitationsAvoidingLinks()` 中直接对未配对 `(` 的片段执行 `chunk.replace(CITATION_RE, ...)`，把紧跟在 `\` 后的 `[来源: ...]` 改写成了链接形态。

## 牵出的失败类
- 同机制第 1 次｜处置：核对 `citation-linkify.ts` 与 `evidence/a(1).md` 括号路径兼容性

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：对 `[` 前统计连续反斜杠数量，若为奇数则视为已转义不链接化。

## 修复判据
1. `\[来源: evidence/bar.md]` 经 `linkifyEvidenceCitations()` 后保持原文不变。
2. 在 [tests/](../../../tests/) 补充反斜杠转义引用不被误链接的用例。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/citation-linkify.ts",
    "tests/cockpit/lib/run/citation-linkify.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/run/citation-linkify.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-542：转义 \\[ 不得被 linkify (actual=转义方括号示例 \\[来源: evidence/escaped.md](evidence/escaped.md))"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/run/citation-linkify.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/citation-linkify.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
