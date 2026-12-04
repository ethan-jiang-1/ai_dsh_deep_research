---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-576：`MethodLibraryToolCard` 未剥离半角英文括号 provenance `(date)`，工具卡标题泄露后缀

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — MethodLibraryToolCard 复用共享 parseMethodHeading 与 linesOf 剥除半/全角出处后缀，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
与 `library-fold.ts` 中 `parseMethodHeading` 同时剥离全角 `（…）`、方角 `〔…〕` 与半角 `(…)` 不同，`MethodLibraryToolCard` 在解析 `method_library_upsert` 的 `args.entry` 标题时仅匹配全角 `（` 与 `〔`。当条目标题携带半角 provenance（如 `## Competitor Scan (2026-12-04)`）时，侧栏与折叠层提取出的名称为 `"Competitor Scan"`，而对话流工具卡标题却显示 `"已写入库：Competitor Scan (2026-12-04)"`。

## 分诊与授权
- 严重级：P2（英文/半角写法或 LLM 生成半角括号 provenance 时工具卡标题出现不一致后缀）
- 表面 / 边界：`packages/deep-research-pack/src/client/MethodLibraryToolCard.tsx`
- DSH 不变量：同一方法条目标题规则必须复用唯一正则/解析正本 `parseMethodHeading`（禁止组件内第二套正则）
- 触及面：`packages/deep-research-pack/src/client/MethodLibraryToolCard.tsx`
- 授权：待定（改为复用 `parseMethodHeading`）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch3b.mjs` `A4_toolCardAsciiParens`。

实测输出：
```json
{
  "libraryFoldParsedName": "Competitor Scan",
  "toolCardRenderedText": "已写入库：Competitor Scan (2026-12-04)",
  "leaksProvenanceInTitle": true
}
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/MethodLibraryToolCard.tsx` 内手写了 `/^##\s+(.+?)(?:（|〔|\n|$)/m`，漏掉半角 `(`，未复用 `lib/method-library/library-fold.ts` 的 `parseMethodHeading`。

## 牵出的失败类
多处各自手写 Markdown 标题提取正则而非复用 `library-fold.ts` 正本。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/MethodLibraryToolCard.tsx",
    "tests/cockpit/client/method-library/method-library-tool-card.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/method-library/method-library-tool-card.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-576：Tool Card 标题含半角 (2026-04-08) 后缀未剥除"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/method-library/method-library-tool-card.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/method-library/method-library-tool-card.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
