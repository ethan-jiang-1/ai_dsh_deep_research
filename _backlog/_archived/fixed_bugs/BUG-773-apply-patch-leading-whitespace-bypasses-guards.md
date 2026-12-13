---
status: 已修
severity: P0
opened: 2026-12-13
---

# BUG-773：apply_patch 首行空白允许 DSH parsePatch 落盘，但 guards 正则未剪枝致三项单调写守卫全绕过

> 严重级别：P0｜发现：2026-12-13｜状态：已修（2026-12-13；等人拍板（用户 2026-12-13 放行）；去向：implemented — 批 Note [2026-12-13-apply-patch-and-write-guards-closure](../../../notes/implemented/bug-fix/2026-12-13-apply-patch-and-write-guards-closure.md)）

## 症状

在 `packages/deep-research-pack/src/guards/policy.ts` 中，`extractApplyPatchTargets` 提取 `apply_patch` 目标路径时使用无前导空白匹配的正则 `/^\*\*\*\s+(?:Add File|Update File|Delete File|Move to):\s*(.+?)\s*$/`。
而上游 `vendor/dsh/packages/fs/fs-patch/src/parse.ts` 的 `parsePatch` 对头部行调用 `trim(line.text)` 后再匹配 `*** Add File:` / `*** Update File:` / `*** Delete File:`。
因此只要在补丁头行前加一个空格或制表符（例如 `" *** Update File: method-library.md"`、`"\t*** Update File: drt_demo/protocol.json"`），`parsePatch` 仍正常解析并实际改写磁盘文件，而 `extractApplyPatchTargets` 返回 `[]`，导致全部三项单调写守卫同时失效：
1. `LEAD_METHOD_LIBRARY_BARE_WRITE`：Lead 可用 `apply_patch` 直接裸写工作区根 `method-library.md`；
2. `CRITIC_READONLY`：Critic / `claim-verdict` 可用 `apply_patch` 篡改 `drt_<slug>/final.md`、`evidence/*`、`protocol.json`、`review/claims.json`；
3. `METHOD_EDITOR_READONLY`：Method Editor 可用 `apply_patch` 写入任意 `drt_<slug>/*` 研究 bundle 工件。

## 分诊与授权

- 严重级：P0 — 安全边界 / 隔离契约绕过（单字符前导空白可绕过全包全部三项 `apply_patch` 单调写守卫，包括最近 Goal A 新加的 Lead 禁裸写方法库守卫）
- 表面 / 边界：`host plugin`（`src/guards/`） / ② 行为（`ToolRuntime` + `NativeToolExecutor` + `deep-research-guards`）
- DSH 不变量：host read-only（不改 vendor，必须在适配层按 DSH 真解析语法对齐，不手抄脆弱影子正则）
- 触及面：pack 公共行为 — 守卫边界收紧可能拒绝先前靠前导空白漏过的 patch
- 授权：等人拍板（P0 永不自授权）
- 批：none

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `vendor/dsh` `parsePatch` 与挂载 `deep-research-guards` 的 `ToolRuntime` 100% 稳定复现。
边界：`host plugin` — `vendor/dsh/packages/fs/fs-patch/src/parse.ts` 与 `packages/deep-research-pack/src/guards/index.ts`

```sh
node --import tsx/esm -e '
import { parsePatch } from "./vendor/dsh/packages/fs/fs-patch/src/parse.ts";
import { extractApplyPatchTargets } from "./packages/deep-research-pack/src/guards/policy.ts";
for (const line of [" *** Update File: method-library.md", "\t*** Update File: drt_demo/final.md"]) {
  const patch = `*** Begin Patch\n${line}\n@@\n-a\n+b\n*** End Patch`;
  console.log({ parsePatch: parsePatch(patch).map(o => o.path), guardTargets: extractApplyPatchTargets(patch) });
}'
```

实测输出（含完整 `ToolRuntime` + `NativeToolExecutor` + `deep-research-guards` 挂载运行实录）：
```text
parsePatch(leadPatch): [{"kind":"update","path":"method-library.md"}]
parsePatch(criticPatch): [{"kind":"update","path":"drt_demo/final.md"}]
parsePatch(editorPatch): [{"kind":"update","path":"drt_demo/protocol.json"}]
extractApplyPatchTargets(leadPatch): []
extractApplyPatchTargets(criticPatch): []
extractApplyPatchTargets(editorPatch): []
control write lead->method-library.md: { executed: false, isError: true, text: 'Error: [guard:method-library-tool-only] ...' }
bypass apply_patch lead->method-library.md: { executed: true, isError: false, text: 'patched' }
bypass apply_patch critic->drt_demo/final.md: { executed: true, isError: false, text: 'patched' }
bypass apply_patch method-editor->drt_demo/protocol.json: { executed: true, isError: false, text: 'patched' }
```

## 根因（假设 → 已证）

`packages/deep-research-pack/src/guards/policy.ts:196` 手抄了一段 Codex patch 头正则 `APPLY_PATCH_TARGET_RE = /^\*\*\*\s+(?:Add File|Update File|Delete File|Move to):\s*(.+?)\s*$/`，未允许行首空白且未按 `vendor/dsh/packages/fs/fs-patch/src/parse.ts:147` 对行首尾做 `trim(line.text)`（后者明确只在 `*** End Patch` 或非 update hunk header 之前对行 `trim()` 并识别 `*** Add File:` / `*** Update File:` / `*** Delete File:`）。
`extractApplyPatchTargets` 返回空数组后，`guards/index.ts:253` `writeTargets.length > 0` 为假，直接跳过第 255、265、275 行的全部写保护分支。此外注意 `Move to:` 属于 `Update File` 的 rename 目标，即使无缩进也会把原路径与新路径一并受控，但带缩进的 header 会整段漏检。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-guards.ts` 对 `vendor/dsh` `parsePatch` 与挂载 `deep-research-guards` 的 `ctx.tools.execute` 对照实测 — 前导 1 空格 / Tab 使三项单调守卫全部静默放行。
DSH 不变量：pack 手抄上游语法影子正则导致契约漂移；安全守卫应对齐 DSH 真解析语法或直接复用纯解析逻辑。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 需盘点所有解析工具参数（尤其 `apply_patch`）的代码，禁止各自用残缺正则手抄 DSH `parsePatch` 语法（如 `journal-wire.ts` 若后续补齐 `apply_patch` 也须复用同一 parser/target extractor）。

## 修法

在 `packages/deep-research-pack/src/guards/policy.ts` 的 `extractApplyPatchTargets` 中直接按 DSH `parsePatch` 语义（或容忍前导空白 `^\s*\*\*\*\s+...` 与 EOF heredoc 包装）解析全部目标文件；或经 `fs-patch` 纯 `parsePatch` 解析并安全降级回退行扫描（针对截断/半截 patch 仍抓出已出现的目标，保证不因后半段语法错误漏拦前半段 `Add/Update/Delete`）。

## 修复判据

1. 报告例：`" *** Update File: method-library.md"`、`" *** Update File: drt_demo/final.md"`、`"\t*** Update File: drt_demo/protocol.json"` 对 `lead` / `critic` / `method-editor` 均被 `deep-research-guards` 稳定拦截（`executed === false`）。
2. 邻接变体：`Add File` / `Delete File` / `Move to:`（例如合法更新安全文件再 `*** Move to: ../method-library.md`）、`\r\n` 换行、全角或混合空格缩进、`<<'EOF'` heredoc 包裹的 patch 均能正确命中并拦截。
3. 负控：Lead 对 `drt_demo/findings.md`、Critic 对 `drt_demo/review.md` / `drt_demo/review/readiness.json`、Method Editor 对工作区根或无 `drt_` 路径带前导空格的合规 `apply_patch` 仍正常放行。

## 修复落地

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/patch-targets.ts",
    "packages/deep-research-pack/src/lib/faces.json",
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/tsconfig.host.json",
    "tests/pack/guards/guards-effect.spec.ts",
    "tests/vendor/patch-targets-parity.vendor.spec.ts",
    "tests/run/shared/journal-wire.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json",
    "notes/implemented/bug-fix/2026-12-13-apply-patch-and-write-guards-closure.md",
    "docs/contracts/presets.md"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/cockpit/client/research-turn.spec.ts tests/run/gates/bundle-bind.spec.ts tests/run/gates/verdict-audit.spec.ts",
    "exit": 1,
    "output": "BUG-773 guards: assert.equal(indentedLead.isError, true) received false"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/cockpit/client/research-turn.spec.ts tests/run/gates/bundle-bind.spec.ts tests/run/gates/verdict-audit.spec.ts && pnpm exec vitest run --project vendor tests/vendor/patch-targets-parity.vendor.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
