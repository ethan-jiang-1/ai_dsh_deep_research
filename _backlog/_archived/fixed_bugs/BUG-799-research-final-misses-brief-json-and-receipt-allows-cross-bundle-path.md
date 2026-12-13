---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-799：`research-final` 右侧栏未认领 `brief*.json`，且 `deliveryFromReceipt` 对跨 bundle / 越界 `present.path` 不校对归属直接放行

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-final-address-family-and-receipt-ownership](../../../notes/implemented/bug-fix/2026-12-13-final-address-family-and-receipt-ownership.md)）

## 症状
围绕研究终稿发现与认领契约存在两处同源缺口：
1. **右侧栏未认领 `brief*.json` 结构化简报**：`packages/deep-research-pack/src/lib/run/final-target.ts`（L355、L486）与 `ResearchFinalTab` 均显式支持 `brief.json` / `brief-vN.json` 终稿载体，但 `packages/deep-research-pack/src/client/apply.ts`（L188）注册 `research-final` 页签时仅声明 `[RESEARCH_FINAL_PATTERN, RESEARCH_FINAL_PATTERN_LEDGER, RESEARCH_FINAL_PATTERN_READER]`（即 `final.md` / `v*.md` / `readable*.md`），缺 `brief*.json`，在文件树直接打开 `drt_<slug>/final/brief.json` 时不会被 `research-final` 精读页签认领；
2. **`deliveryFromReceipt` 放行跨 bundle 与路径穿越的 `present.path`**：`decodeDeliveredReceipt` 与 `deliveryFromReceipt(receipt, boundSlug)`（`final-target.ts` L379–L454）只校验回执顶层 `record.slug` 是否等于 `boundSlug`，从不校验 `present.path` 所属的 bundle 是否真的就是 `drt_${receiptSlug}/` 或合法终稿族。当 `drt_alpha/delivered.json` 中携带 `slug: "alpha"` 与 `present: { path: "drt_evil/final/v9.md", version: 9 }` 时，`deliveryFromReceipt(receipt, 'alpha')` 返回 `path: "drt_evil/final/v9.md"`，进而 `probeFinalAvailability` 顺着 `drt_evil` 探测出 `state: 'available'`（用别的 run 终稿伪证本 run 已就绪）；携带 `present: { path: "../secrets.txt" }` 亦原样通过 `deliveryFromReceipt`。

## 分诊与授权
- 严重级：P1 — `brief.json` 从文件树无法用终稿工作台打开，且畸形/串位 `delivered.json` 可把其它 run 终稿当成本 run 已交付终稿亮绿灯
- 表面 / 边界：client + pack lib（`client/apply.ts`、`client/contract/keys.ts`、`lib/run/final-target.ts`） / 纯函数与文件可用性探测边界
- DSH 不变量：地址族认领表与 `finalReadPlan`/`bundleDirOf` 单源契约严格闭环
- 触及面：none — 局部修复
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W10 — 批 Note：[2026-12-13-final-address-family-and-receipt-ownership](../../../notes/implemented/bug-fix/2026-12-13-final-address-family-and-receipt-ownership.md)

## 复现
复现状态：稳定 — `patterns` 不含 `brief*.json`；`deliveryFromReceipt` 直接返回跨 bundle `drt_evil/final/v9.md` 并使 `probeFinalAvailability` 判 `available`
边界：pack lib 与客户端模式表直接检验（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { RESEARCH_FINAL_PATTERN, RESEARCH_FINAL_PATTERN_LEDGER, RESEARCH_FINAL_PATTERN_READER } from './packages/deep-research-pack/src/client/contract/keys.ts';
import { deliveryFromReceipt } from './packages/deep-research-pack/src/lib/run/final-target.ts';
import { probeFinalAvailability } from './packages/deep-research-pack/src/lib/run/final-availability.ts';
const patterns = [RESEARCH_FINAL_PATTERN, RESEARCH_FINAL_PATTERN_LEDGER, RESEARCH_FINAL_PATTERN_READER];
const cross = { version: 1, slug: 'alpha', acceptedAt: '2026-12-13T00:00:00Z', gate: { status: 'PASS' }, present: { path: 'drt_evil/final/v9.md', version: 9 } };
const trav = { version: 1, slug: 'alpha', acceptedAt: '2026-12-13T00:00:00Z', gate: { status: 'PASS' }, present: { path: '../secrets.txt', version: 1 } };
const d = deliveryFromReceipt(cross, 'alpha');
const avail = await probeFinalAvailability({
  async read(rel) { return rel === 'drt_evil/final/v9.md' ? { ok: true, value: { text: '# hijacked', lines: 1, eof: true } } : { ok: false, reason: 'missing' }; },
  async version(rel) { return rel === 'drt_evil/final/v9.md' ? { ok: true, value: 'v1' } : { ok: false, reason: 'missing' }; },
  async list(rel) {
    if (rel === '.' || rel === '') return { ok: true, value: [{ name: 'drt_evil', type: 'directory' }] };
    if (rel === 'drt_evil') return { ok: true, value: [{ name: 'final', type: 'directory' }] };
    if (rel === 'drt_evil/final') return { ok: true, value: [{ name: 'v9.md', type: 'file' }] };
    return { ok: false, reason: 'missing' };
  },
}, d.path);
console.log({ patterns, crossDelivery: d, traversalDelivery: deliveryFromReceipt(trav, 'alpha'), avail });
"
```

实测输出：
- `patterns`: `['final.md', 'v*.md', 'readable*.md']`（缺少 `brief*.json`）；
- `crossDelivery`: `{ path: 'drt_evil/final/v9.md', turn: 0, callId: '' }`，`avail`: `{ state: 'available' }`；
- `traversalDelivery`: `{ path: '../secrets.txt', turn: 0, callId: '' }`。

## 根因（假设 → 已证）
已证：1）`packages/deep-research-pack/src/client/contract/keys.ts` 与 `apply.ts` 在后续扩展 `brief*.json` 支持后未同步扩展 `sidebarRightTabs.register` 的 `patterns`；2）`packages/deep-research-pack/src/lib/run/final-target.ts` 中 `decodeDeliveredReceipt` 与 `deliveryFromReceipt` 只检查 `present.path` 非空字符串，未用 `finalPathOf` / `bareBundleSlugOf(bundleDirOf(declared))` 验证该路径确实位于 `drt_${receiptSlug}/` 终稿族之内。

根因证据：`packages/deep-research-pack/src/client/apply.ts` L185–L192、`packages/deep-research-pack/src/client/contract/keys.ts` L31–L33、`packages/deep-research-pack/src/lib/run/final-target.ts` L379–L454，及上方实测输出。
DSH 不变量：同一产品域（终稿地址族 + 回执校验）在注册面与解析面使用单一闭环契约。

## 牵出的失败类
- 同机制第 2 次（前例 `BUG-772` 收口终稿可用性但未校验回执路径归属同一 slug）｜处置：类修（对齐 `patterns` 含 `brief*.json` 与 `deliveryFromReceipt` 强校同 slug 终稿路径）

## 修法
1. 在 `packages/deep-research-pack/src/client/contract/keys.ts` 与 `apply.ts` 为 `research-final` 注册表补全 `brief*.json` pattern（如 `RESEARCH_FINAL_PATTERN_BRIEF = 'brief*.json'`）；
2. 在 `packages/deep-research-pack/src/lib/run/final-target.ts` 的 `deliveryFromReceipt`（及 `decodeDeliveredReceipt`）对声明的 `present.path` 规范化后校验其属于 `finalReadPlan(path)` 合法终稿族，且其 bundle slug 严格等于 `receiptSlug`（支持 `archive/` / `_abandoned/` 前缀同 slug 迁移）；跨 bundle 或非法路径视为无效并回退/拒绝。

## 修复判据
- 报告例：`patterns` 含 `brief*.json`；`drt_alpha` 回执携带 `present.path = 'drt_evil/final/v9.md'` 或 `'../secrets.txt'` 时，`deliveryFromReceipt(..., 'alpha')` 不得返回跨 bundle / 越界路径（返回 `null` 或回退校验拒绝）；
- 邻接变体：已归档 run 的合法同 slug 回执（`archive/drt_alpha/final/v1.md` 且 `slug: 'alpha'`）仍正常识别；`drt_alpha/final/brief.json` 与 `final/brief-v2.json` 可被 `research-final` 页签模式命中；
- 负控/互补态：工作区根普通 `brief.json`（不在 `drt_*/` 内）不被 `research-final`（经 `finalReadPlan` 复核）误当研究终稿。

## 修复关联
修复已进树（W10 批）：`research-final` patterns 补 `brief*.json`；回执 `present.path` 强校同 slug 终稿族，跨 bundle/穿越拒绝。去向：implemented — 批 Note [2026-12-13-final-address-family-and-receipt-ownership](../../../notes/implemented/bug-fix/2026-12-13-final-address-family-and-receipt-ownership.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/lib/run/final-target.ts", "packages/deep-research-pack/src/client/contract/keys.ts", "packages/deep-research-pack/src/client/apply.ts", "tests/cockpit/client/final-tab-patterns.spec.ts", "tests/run/gates/final-target.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/run/gates/final-target.spec.ts tests/cockpit/client/final-tab-patterns.spec.ts -t 'BUG-799'（注入旧回执路径判定/缺 brief）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/run/gates/final-target.spec.ts tests/cockpit/client/final-tab-patterns.spec.ts -t 'BUG-799'", "exit": 0 },
  "guard": { "path": "tests/run/gates/final-target.spec.ts" }
}
```
