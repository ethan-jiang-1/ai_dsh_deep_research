---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-699：`useDraftPrefill` 向已有草稿追加追问时无换行粘连正文，且在 `insertText` 失败时仍提前退出全屏

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `prefill.ts` 导出 `appendPayloadOf` 纯函数自动前置 `\n` 分隔，并将 `toggleFullscreen` 严格延后至 `setDraft`/`insertText` 成功后执行，单测与真实 Chromium 复测通过。

## 症状

1. 当用户在对话输入框已写有草稿（如 `我先问一个问题：`）时，从终稿「核查清单」点击「针对此缺口发起 v2 补查 →」或从底部点击「下一版优先项 / 三种改法」预填按钮，`useDraftPrefill` 直接将长段追问无缝拼接在原文本末尾：`我先问一个问题：请针对以下尚待核实的关键主张...`，中间无任何换行分隔；
2. 当右栏处于全屏态且输入框处于不可写/提交锁导致 `inputActions.insertText(...)` 返回 `false` 时，`useDraftPrefill` 已经在调用 `insertText` 之前调用了 `toggleFullscreen?.()`，导致预填失败却无端把用户踢出全屏精读台（与 `ResearchEvidenceTab.tsx:157`、`ResearchGraphTab.tsx:299` 先成功再退全屏的约束矛盾）。

## 分诊与授权

- 严重级：P1 — 破坏非破坏性预填（`BUG-640` / `BUG-654`）的真实可用性：已有草稿被粘连成难以阅读的一整行，失败时还会意外打断全屏阅读
- 表面 / 边界：`packages/deep-research-pack/src/client/research-final/prefill.ts` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：honest state transition · non-destructive draft prefill
- 授权：用户 2026-12-07 第二轮显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第二轮探索性测试修复批（BUG-693…702）

## 复现

复现状态：稳定 — 真实 Chromium（`task-719` `[PREFILL-APPEND]`）+ 单测 100% 复现
边界：② 客户端单测 + ④ 真实 Chromium

1. 在 Composer 输入 `我先问一个问题：`，然后点击核查清单中风险主张的「针对此缺口发起 v2 补查 →」；
2. Composer 内容变为 `我先问一个问题：请针对以下尚待核实的关键主张...`（无 `\n` 分隔）；
3. 核对 `prefill.ts:88-96`：`if (isFullscreen) toggleFullscreen?.()` 在 `if (!inputActions.insertText(copyText, span)) return` 之前执行。

## 根因（已证）

- `packages/deep-research-pack/src/client/research-final/prefill.ts:95-96` 在 `action === 'append'` 分支未像 `StartCard.tsx:96` 一样对已有非空且非换行结尾的草稿前置 `\n`；
- `prefill.ts:88` 将 `toggleFullscreen?.()` 提前到 `replace` / `append` 实际写入成功之前。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `prefill.ts` 提取 `appendPayloadOf(currentDraft, copyText)` 纯函数保障非空非换行结尾草稿前置 `\n`，并将 `toggleFullscreen?.()` 下移到 `setDraft` / `insertText` 确认成功之后。

## 修法

1. 在 `packages/deep-research-pack/src/client/research-final/prefill.ts` 中：
   - 导出纯函数 `appendPayloadOf(currentDraft, copyText)`：当 `currentDraft !== null && currentDraft.length > 0 && !currentDraft.endsWith('\n')` 时返回 `\n${copyText}`，否则返回 `copyText`；
   - `replace` 分支执行 `setDraft` 后再 `if (isFullscreen) toggleFullscreen?.()`；
   - `append` 分支先 `if (!inputActions.insertText(payload, span)) return`，确认返回 `true` 后再 `if (isFullscreen) toggleFullscreen?.()` 并记录 `setPrefilledCopy(copyText)`；
2. 在 `tests/cockpit/client/research-final/prefill.spec.mjs` 增补先红后绿的 `BUG-699` 守卫。

## 修复判据

1. 新增 `BUG-699` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中向已有草稿追加预填时存在 `\n` 分隔；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/research-final/prefill.ts` 新增导出 `appendPayloadOf(currentDraft, copyText)` 在非空且未换行结尾的草稿前自动补 `\n`，且仅在 `setDraft`/`insertText` 成功后才执行 `if (isFullscreen) toggleFullscreen?.()`；在 `tests/cockpit/client/research-final/prefill.spec.mjs` 增补永久守卫并在真实 Chromium 验证向已有草稿追加追问含 `\n` 分隔。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/prefill.ts",
    "tests/cockpit/client/research-final/prefill.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-699\" tests/cockpit/client/research-final/prefill.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-699：必须导出 appendPayloadOf 纯函数处理换行分隔"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home --port 3109",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/prefill.spec.mjs"
  }
}
```
