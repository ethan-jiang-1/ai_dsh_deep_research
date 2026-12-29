# Agent Note: 当前安装事实：本地 tarball，npm/Plugins staged

Status: implemented
Archived: 2026-12-30

## Problem

0.3.0 的当前安装事实与 D40/D41 的决定语境分叉：D40/D41 说 bundle + custom profile、Plugins 页是发布后的默认形态，而实际可安装物只有本地 tarball，npm 包名、Plugins 页与 Discover 都还没发布（staged）。

台账里的旧句会让 fresh agent 在「默认 Plugins 页」上猜，而装/卸/验证命令已经在安装手册里有 owner。若不把这层当前事实单独立一个可判读入口（D42）并在 D40/D41 行尾加指针，读者要么把 staged 当成已发布，要么在台账里再复制一份会漂的命令。

## Decision

[release-model-terms](./2026-11-02-release-model-terms.md) 保留 bundle + custom profile 的交付模型语境（Plugins 页是发布后的默认形态）。当前安装事实（[contracts/release.md](../../../docs/contracts/release.md) · [contracts/run-forms.md](../../../docs/contracts/run-forms.md)）：本地 tarball 是唯一发布形态，npm 包名 / Plugins 页 / Discover 均未发布（staged）。装/卸/验证命令的 owner = [安装手册](../../../_dist/安装手册.md)；文档其余位置不复制命令。

D40/D41 行尾加“0.3.0 当前安装事实 = D42”指针，不修改原决定正文；历史语境与当前事实各有一个可判读入口，fresh agent 不会在“默认 Plugins 页”上猜。

## Alternatives considered

- **直接改写 D40/D41 的安装句**：会把 2026-11-01/02 的决定记录变成事后修订，失去“当时为什么这样定”的证据。
- **只改手册、不碰台账**：D 号台账是入口链的按需权威页；旧的“默认 Plugins 页”仍在，fresh agent 会先信它。
- **删掉 D40/D41 的 Plugins 页句**：等于抹掉发布后目标形态，后续发布时又要重新考古。

## Verification

- `pnpm verify` → `verify: 全绿`（52 道门禁；含 `readme-shape` 顺序断言、`content-shape` 手册预算、`pack-bundle-compat` engines 副本同步）。
- `pnpm test` → 全绿（含 `decisions-now` D1–D42 连续性与新增 `host-health` 直测）。
- `node scripts/smoke/gates.e2e.mjs --case=readme-shape-install-before-profile,content-shape-manual-over-budget,pack-bundle-compat-engines-copy-drift` → 注入案例全绿（3 案例、0 对照；全量对照由 `pnpm verify` 绿作对照）。
- `node scripts/smoke/lifecycle.entry.mjs` / `install-shape.entry.mjs` / `doctor.e2e.mjs` → ALL PASS。
- 真安装：干净 home `plugin add file:_dist/dsh-deep-research-pack-0.3.0.tgz` → 启动打印 `dsh web:` URL；remove 后 profile bundles 回 base + web-app，无本包行。

## 环境状态

macOS 已验；`client-load.entry` 在 2026-11-10 低内存主机上的复跑由 [lib/host-health](../../../checks/lib/harness/host-health.ts) 归类为 NOT-RUN（exit 2），健康主机复跑仍待；未跑 ≠ 通过。

## Related

> 版本事实已迁至现行发布合同 [docs/contracts/release.md](../../../docs/contracts/release.md)；安装形态与 staged 结论不变。

## Consequences

- **代价 = 台账里同时住着两个时态的安装事实**：D40/D41 的 2026-11-01/02 决定语境保留，0.3.0 当前事实
  另立 D42，读者要按行尾指针分辨「当时为什么这样定」与「现在能装什么」；换来的是 D40/D41 不变成
  事后修订，「当时为什么这样定」的证据还在（改写安装句、删 Plugins 页句两条路都被否）。
- **代价 = 台账不再复制装/卸/验证命令**：命令的 owner 只有 `_dist/安装手册.md`，台账只留指针；换来的是
  命令不会在台账里再漂一份，手册的形状与预算由门禁咬住（`pnpm verify` 52 道门禁全绿，含
  `readme-shape` 顺序断言、`content-shape` 手册预算、`pack-bundle-compat` engines 副本同步）。
- **代价 = 「可安装物」只有本地 tarball 这一条路**：npm 包名 / Plugins 页 / Discover 都未发布（staged），
  读者容易把 staged 当已发布；换来的是当前形态可被真安装证实——干净 home
  `plugin add file:_dist/dsh-deep-research-pack-0.3.0.tgz` → 启动打印 `dsh web:` URL，remove 后
  profile bundles 回 base + web-app、无本包行。
- **代价 = 真安装与低内存主机上的复跑要分开记**：`client-load.entry` 在 2026-11-10 低内存主机上被
  `host-health` 归类为 NOT-RUN（exit 2），健康主机复跑仍未做；换来的是「未跑 ≠ 通过」在台账里可见，
  而不是把 exit 2 记成绿。
