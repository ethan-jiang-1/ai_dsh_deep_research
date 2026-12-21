---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-894：`portableBundlePath` 对 symlink 的 bundle 目录用 realpath basename 当标签（`data-v2/…` 而非 `drt_x/…`）→ symlink 形态 bundle 过不了交付门

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；portableBundlePath 标签用词法 drt_ 名）

## 抓法

读 `checks/lib/shared/path-hygiene.ts:85-111` 的 `portableBundlePath`（合同 77–80 行：「bundle 内绝对路径：`drt_<slug>/<相对路径>`」；88–89 行自己承认「同一目录可能经 symlink 访问…统一归约到 realpath 的 bundle base」）；`runtime/classics-round2/parsegap-hunter/probe3.ts` 建 `drt_x -> data-v2` 的 symlink 后直调。

## 症状

bundle 目录是 symlink `drt_x -> data-v2` 时：

- `portableBundlePath(realPath, link)` 与 `portableBundlePath(linkPath, link)` 都返回 `data-v2/final/v1.md`（不是 `drt_x/final/v1.md`）。
- `finalPathOf(real absolute)` 返回 null（realpath 路径里没有 `drt_` 段）。
- `buildDelivered` 据此写 `present.path = data-v2/final/v1.md` → `decodeDeliveredReceipt`（`finalPathOf` 为 null）拒收；vendor `deliverables/presented` 记录 realpath → `scanWitnessLogs` 的 `finalPathOf` 也 null → 门② NONE。symlinked bundle 永远过不了交付门。

## 分诊与授权

- 严重级：P1 — 合法（symlink 工作区）交付被门② 判红，且回执写出的标签不是 bundle 身份。
- 表面 / 边界：checks lib（`path-hygiene.ts`）+ run gates / ② 行为
- DSH 不变量：verify the world — 身份标签来自 `drt_<slug>` 的 bundle 名，不是 realpath 的物理目录名
- 触及面：门禁与验收合同 — present 回执 / 门② witness
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/parsegap-hunter/probe3.ts`

边界：② 行为（临时 fs 沙箱，symlink）

```text
portableBundlePath(real path, link): data-v2/final/v1.md
portableBundlePath(link path, link): data-v2/final/v1.md
finalPathOf(real absolute): null
finalPathOf(link absolute): drt_x/final/v1.md
```

## 根因（假设 → 已证）

已证：`portableBundlePath` 先 `bundle = canonicalPathBestEffort(bundleDir)`（realpath），然后 `realBase = basename(bundle)`（= `data-v2`）并把它作为标签前缀；`lexicalBase = basename(resolve(bundleDir))`（= `drt_x`）只用于剥输入前缀，不用于产出。BUG-859 的「祖先目录含 drt_*」修复没有覆盖「bundle 目录自身是 symlink」的形态。

## 牵出的失败类

- 同机制第 2 次（BUG-859 的 bundle 身份解析）｜处置：类修 — bundle 身份标签唯一取自词法 `drt_<slug>` 名（lexicalBase），realpath 只用于 containment。

## 修法

产出标签用 `lexicalBase`（若其形如 `drt_*`），`realBase` 仅用于 `startsWith` containment 与剥前缀；或 `bundleSlug` 从调用方传入的 bundle 名派生。补 symlink bundle 的 `portableBundlePath`/`buildDelivered`/门② 用例。

## 修复判据

`drt_x -> data-v2` 下：`portableBundlePath` 返回 `drt_x/final/v1.md`（两种输入）；`finalPathOf` 的 realpath 路径仍 null（负控）；非 symlink bundle 仍 `drt_x/...`。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/gates/path-hygiene.spec.ts BUG-894 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/path-hygiene.ts",
    "tests/run/gates/path-hygiene.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/path-hygiene.spec.ts -t BUG-894",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/path-hygiene.spec.ts -t BUG-894",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/path-hygiene.spec.ts"
  }
}
```
