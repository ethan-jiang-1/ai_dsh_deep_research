---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-712：状态自救、推理图与证据卡向非空对话草稿插入内容时无分隔符直接粘连用户正文

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `research-final/prefill.ts` 导出 `inlineMentionPayloadOf()` 与零强转 `useOptionalDraft()`，统一收口 `ResearchStatusTab`、`ResearchGraphTab` 与 `ResearchEvidenceTab` 的非空草稿插入分隔。

## 症状

`BUG-699` 仅修复了终稿页签（`research-final/prefill.ts`）向非空草稿追加时的前置换行，但另外三处直接调用 `inputActions.insertText(...)` 的驾驶舱入口仍把文本原样粘在用户已输入文字后面：
1. `ResearchStatusTab` 的「向主研询问进展（`askLeadForStatus`）」直接插入整段中文/英文提示语，若框内已有草稿会被粘在同一行末尾；
2. `ResearchGraphTab` 的「针对此路追问 / 纠偏（`insertReference`）」直接插入 `@drt_<slug>/W1 `（仅带尾空格、无前置空格），若框内已有非空白文本（如 `请复核`），会拼成 `请复核@drt_<slug>/W1 `，既粘连难读又破坏 `@` 引用词边界；
3. `ResearchEvidenceTab` 的「插入引用（`insertRef`）」存在完全相同的无前置空格粘连问题（`请复核@drt_<slug>/evidence/E01.md `）。

## 分诊与授权

- 严重级：P1 — 破坏 `@` 研究引用词边界并污染用户正在起草的对话文本，属 `BUG-699` 未收净的同类草稿插入缺陷族
- 表面 / 边界：`packages/deep-research-pack/src/client/research-final/prefill.ts`（或共享 helper）、`ResearchStatusTab.tsx`、`ResearchGraphTab.tsx`、`ResearchEvidenceTab.tsx` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：非破坏性草稿插入——既不抹掉用户正文，也不与前文无分隔粘连
- 授权：用户 2026-12-07 显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第三轮探索性测试修复批（BUG-703…713）

## 复现

复现状态：稳定 — `ResearchStatusTab`、`ResearchGraphTab`、`ResearchEvidenceTab` 三处组件在 `draft = "请复核"` 时点击插入 100% 复现粘连
边界：② 客户端单测 + ④ 真实 Chromium

1. 在对话输入框输入 `请复核`（末尾无空格、无换行）；
2. 分别点击：状态页签自救「询问进展」、推理图节点「针对此路追问 / 纠偏」、证据卡「插入引用」；
3. 观察插入文本直接紧贴 `请复核` 后方（`请复核@drt_...` 或 `请复核请汇报...`）。

## 根因（已证）

- `ResearchStatusTab.tsx:236-242`、`ResearchGraphTab.tsx:292-302`、`ResearchEvidenceTab.tsx:152-161` 均未读取 `props.useInput` 中的当前草稿，也未复用分隔符计算逻辑；
- 其中整句询问（`askLeadForStatus`）在非空非换行结尾草稿后应前置 `\n`（与 `appendPayloadOf` 同口径），行内 `@` 引用（`insertReference` / `insertRef`）在非空非空白结尾草稿后应前置空格 `' '`。

## 牵出的失败类

- 同机制第 2 次（延续 `BUG-699`）｜处置：类修 — 在 `research-final/prefill.ts`（已存在且全客户端共享的草稿插入模块）补充纯函数 `inlineMentionPayloadOf(currentDraft, mentionToken)`（非空且不以空白结尾时前置 `' '`、始终带尾随 `' '`），并将 `ResearchStatusTab`（复用 `appendPayloadOf`）、`ResearchGraphTab`、`ResearchEvidenceTab`（复用 `inlineMentionPayloadOf`）全部收口到同一组纯函数与 `useInput` 读取。

## 修法

1. `packages/deep-research-pack/src/client/research-final/prefill.ts`：导出 `inlineMentionPayloadOf(currentDraft: string | null, mentionToken: string): string`；
2. `ResearchStatusTab.tsx`：读取 `useInput?.((s) => s.draft) ?? null`，`askLeadForStatus` 使用 `appendPayloadOf(currentDraft, text)`；
3. `ResearchGraphTab.tsx`：读取 `useInput?.((s) => s.draft) ?? null`，`insertReference` 使用 `inlineMentionPayloadOf(currentDraft, text)`；
4. `ResearchEvidenceTab.tsx`：读取 `useInput?.((s) => s.draft) ?? null`，`insertRef` 使用 `inlineMentionPayloadOf(currentDraft, mentionText)`；
5. 增补先红后绿单测覆盖空草稿、已有非空正文、末尾已有空格/换行、以及无 `useInput` 降级四种边界。

## 修复判据

1. 新增 `BUG-712` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 非空草稿 `请复核` 后插入引用产出 ` @drt_... `、插入状态询问产出 `\n...`；空草稿或已有空白结尾时不产生多余前导空白；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/research-final/prefill.ts` 导出 `inlineMentionPayloadOf()` 与 `useOptionalDraft()`；`ResearchStatusTab.tsx`（`askLeadForStatus` 复用 `appendPayloadOf`）、`ResearchGraphTab.tsx`（`insertReference`）与 `ResearchEvidenceTab.tsx`（`insertRef`）全部接入前导分隔符防粘连；`tests/cockpit/client/research-final/prefill.spec.mjs` 增补先红后绿永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/prefill.ts",
    "packages/deep-research-pack/src/client/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/ResearchGraphTab.tsx",
    "packages/deep-research-pack/src/client/ResearchEvidenceTab.tsx",
    "tests/cockpit/client/research-final/prefill.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-712\" tests/cockpit/client/research-final/prefill.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-712：prefill 必须导出 inlineMentionPayloadOf 处理行内 @ 引用边界 ('undefined' !== 'function')"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/prefill.spec.mjs"
  }
}
```
