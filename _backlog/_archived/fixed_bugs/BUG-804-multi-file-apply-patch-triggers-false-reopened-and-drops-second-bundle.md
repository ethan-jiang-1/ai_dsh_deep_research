---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-804：跨 bundle 多文件 `apply_patch` 对已交付 `drt_demo` 误判 `reopenedAt` 并丢弃第二 bundle 绑定，且 `patch-targets` 前导空白剪枝与 DSH `parsePatch` 不一致

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-run-projection-v4-wire-and-attribution](../../../notes/implemented/bug-fix/2026-12-13-run-projection-v4-wire-and-attribution.md)）

## 症状
`BUG-774` 将多文件写工具 `apply_patch` 纳入研究投影后，`packages/deep-research-pack/src/lib/events/research-projection.ts`（L214–L236）与 `journal-wire.ts`（L119–L134）仍按「单路径单 slug」假设消费 `apply_patch`，并与 `patch-targets.ts` 的路径剪枝一起暴露出两处语义错配：
1. **单次跨 bundle `apply_patch` 假触发 `reopenedAt` 并丢弃第二个 `drt_<slug>`**：假设 `drt_demo` 已在第 1 轮交付（`deliveredPath = 'drt_demo/final/v1.md'`），第 2 轮一次 `apply_patch` 先修改 `drt_demo/journal.md`（仅记账，非实质写），再同补丁修改另一个 bundle 的 `drt_other/findings.md`。`extractSlugFromToolArgs` 只返回首个命中的 `'demo'`（完全忽略 `'other'`），而 `research-projection.ts` 的 `hasSubstantiveWrite` 遍历全部 `toolWritePathsOf`，因 `'drt_other/findings.md'` 非记账文件而被算在 `writeSlug = 'demo'` 头上，立刻把原本未重开的 `drt_demo` 标为 `reopenedAt: 300`（UI 误亮「重跑中」）；
2. **`patch-targets.ts` 与 DSH `parsePatch` 对路径前导空白语义分歧**：对于 `*** Update File:  drt_demo/final/brief.json`（冒号后两个空格），`vendor/dsh/packages/fs/fs-patch/src/parse.ts` 按源码保留原路径 `' drt_demo/final/brief.json'`（带前导空格），而 `packages/deep-research-pack/src/lib/events/patch-targets.ts` 调用 `trimUnicode` 将其截为 `'drt_demo/final/brief.json'`，导致提取目标与 DSH 真正读写的文件路径不再一一对应。

## 分诊与授权
- 严重级：P1 — 多文件 `apply_patch` 混改其它目录时可把已交付报告错翻成「重跑中」，且补丁目标提取与 DSH `fs-patch` 路径解析存在前导空白漂移
- 表面 / 边界：pack lib (`research-projection.ts`, `journal-wire.ts`, `patch-targets.ts`) / DSH `parsePatch` 与状态投影实测边界（`node --import tsx/esm`）
- DSH 不变量：projections truth & wire parity（按目标归属逐路径判定 `reopenedAt`，并与 DSH `parsePatch` 真实路径保持一致）
- 触及面：none — 局部修复
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W8 — 批 Note：[2026-12-13-run-projection-v4-wire-and-attribution](../../../notes/implemented/bug-fix/2026-12-13-run-projection-v4-wire-and-attribution.md)

## 复现
复现状态：稳定 — 跨 bundle `apply_patch`（`drt_demo/journal.md` + `drt_other/findings.md`）稳定使 `drt_demo` 投影产生 `reopenedAt: 300`；`parsePatch` 返回 `' drt_demo/final/brief.json'` 而 `extractApplyPatchOps` 返回 `'drt_demo/final/brief.json'`
边界：DSH `parsePatch` + `applyResearchRunEvent` 纯函数边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { parsePatch } from './vendor/dsh/packages/fs/fs-patch/src/parse.ts';
import { extractApplyPatchOps } from './packages/deep-research-pack/src/lib/events/patch-targets.ts';
import { applyResearchRunEvent, initialResearchRunState, projectResearchRunView } from './packages/deep-research-pack/src/lib/events/research-projection.ts';
const wsPatch = '*** Begin Patch\n*** Update File:  drt_demo/final/brief.json\n@@\n-a\n+b\n*** End Patch';
const dshPath = parsePatch(wsPatch)[0]?.path;
const packPath = extractApplyPatchOps(wsPatch)[0]?.path;
let s = initialResearchRunState({ createdAt: 0 });
for (const ev of [
  { type: 'tool/call', seq: 0, time: 100, data: { turn: 1, name: 'write', arguments: { path: 'drt_demo/final/v1.md', content: '# v1' } } },
  { type: 'deliverables/presented', seq: 1, time: 200, data: { turn: 1, files: [{ path: 'drt_demo/final/v1.md' }] } },
  { type: 'tool/call', seq: 2, time: 300, data: { turn: 2, name: 'apply_patch', arguments: { input: '*** Begin Patch\n*** Update File: drt_demo/journal.md\n@@\n+n\n*** Update File: drt_other/findings.md\n@@\n+f\n*** End Patch' } } },
]) s = applyResearchRunEvent(s, ev);
console.log({ dshPath, packPath, view: projectResearchRunView(s) });
"
```

实测输出：
- `dshPath`: `' drt_demo/final/brief.json'`，`packPath`: `'drt_demo/final/brief.json'`；
- `view`: `{ schemaVersion: 1, slug: 'demo', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_demo/final/v1.md', reopenedAt: 300, updatedAt: 300 }`。

## 根因（假设 → 已证）
已证：1）`research-projection.ts` L224–L233 对 `hasSubstantiveWrite` 全局判定「本次调用的任意写路径不是记账路径」，却没有限定这条实质写路径自身归属当前 `writeSlug`（`drt_<writeSlug>/...`）；且 `extractSlugFromToolArgs` 在首条命中的 `drt_<slug>` 即 `return`，丢弃同一多文件调用中的其余 bundle；2）`patch-targets.ts` 统一 `trimUnicode` 后丢失了与 `parsePatch` 对照时对原始含空白前缀路径的精确表示（或在安全侧未同时保留原始路径与裁剪后路径双视图供比对）。

根因证据：`packages/deep-research-pack/src/lib/events/research-projection.ts` L214–L236、`packages/deep-research-pack/src/lib/events/journal-wire.ts` L119–L134、`packages/deep-research-pack/src/lib/events/patch-targets.ts` L215–L221 与 `vendor/dsh/packages/fs/fs-patch/src/parse.ts`，及上方实测输出。
DSH 不变量：多目标补丁投影必须按 path 逐条归因到各自 `drt_<slug>`，不得用他人的实质写触发本 bundle 的重开态。

## 牵出的失败类
- 同机制第 2 次（`BUG-771`/`BUG-774` 联立多文件 `apply_patch` 后的边界遗漏）｜处置：类修（按 path 所属 `drt_<slug>` 过滤实质写，只对属于当前交付 bundle 的非记账写判定重开；保留/对齐补丁路径空白语义）

## 修法
1. 在 `research-projection.ts` 计算 `hasSubstantiveWrite` 时，按目标路径前缀过滤只属于 `state.writeSlug`（即 `drt_${writeSlug}/`）的非记账写路径，避免 `drt_other/findings.md` 错算到 `drt_demo`；同时审慎处理同一调用触及多个不同 `drt_<slug>` 的归因规则；
2. 审视并协调 `patch-targets.ts` 中 `extractApplyPatchOps` 对前导/尾随空白的处理与 DSH `parsePatch` 契约，对含前导空白的目标在安全检查侧同时覆盖原始路径与规范化路径（或显式拒绝含异常空白的路径）。

## 修复判据
- 报告例：第 2 轮单次 `apply_patch` 同时修改 `drt_demo/journal.md` 与 `drt_other/findings.md` 时，`drt_demo` 的 `reopenedAt` 保持 `null`；`parsePatch` 与安全检查对含空白补丁路径的判定一致不漏不偏；
- 邻接变体：若同一 `apply_patch` 内确实同时写入 `drt_demo/journal.md` 与 `drt_demo/findings.md`，`drt_demo` 应正常置为 `reopenedAt`；
- 负控/互补态：单 bundle 正常记账更新 `drt_demo/journal.md` 维持 `reopenedAt === null`。

## 修复关联
修复已进树（W8 批）：`research-projection` 按当前 bundle 过滤实质写；`patch-targets` 头部路径与 `parsePatch` 保留前导空格一致。去向：implemented — 批 Note [2026-12-13-run-projection-v4-wire-and-attribution](../../../notes/implemented/bug-fix/2026-12-13-run-projection-v4-wire-and-attribution.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/lib/events/research-projection.ts", "packages/deep-research-pack/src/lib/events/patch-targets.ts", "tests/cockpit/lib/events/research-projection.spec.ts", "tests/vendor/patch-targets-parity.vendor.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/lib/events/research-projection.spec.ts -t 'BUG-804'；node_modules/.bin/vitest run --project vendor tests/vendor/patch-targets-parity.vendor.spec.ts（注入旧全局判定/trimUnicode）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/lib/events/research-projection.spec.ts -t 'BUG-804'；node_modules/.bin/vitest run --project vendor tests/vendor/patch-targets-parity.vendor.spec.ts", "exit": 0 },
  "guard": { "path": "tests/cockpit/lib/events/research-projection.spec.ts" }
}
```
