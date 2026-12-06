---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-694：英文界面下 `DefaultsButton`、`DefaultsPanel` 与 `ProtocolCard` 直接显示原始中文内置打法名而非本地化显示名

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 三处纯 UI 显示面统一通过 `displayNameOf(..., t)` 投影内置打法显示名（严格保留 `BUG-561` `/method` canonical 语义），单测与英文 Chromium 复测通过。

## 症状

当工作区 `method-library.md` 将内置打法 canonical 名称（如 `全景调研`、`事实核查`、`深度研判`、`领域地图`）设为默认方法，或 `protocol.json` 的 `method.library_name` 引用了内置打法 canonical 名称时：
1. 英文界面下 Composer 左侧 `DefaultsButton` 的按钮文字（`Research defaults: method 全景调研`）与 Tooltip（`Default method: 全景调研`）直接泄漏原始中文；
2. 英文界面下全局工作台 `DefaultsPanel` 的方法行（`Auto (library default: 全景调研)`）直接泄漏原始中文；
3. 英文界面下 `ProtocolCard` 当 `method.libraryName` 命中内置名称时也直接显示原始中文；
而同仓 `InheritedBaselineCard.tsx:25` 已通过 `displayNameOf(snap.methodDefault, t)` 正确本地化为 `Landscape Survey` 等英文名，同一界面出现中英撕裂（注：`/method` 写入提示词草稿保留 canonical 键由 `BUG-561` 刻意锁定，本单只修纯 UI 展示位）。

## 分诊与授权

- 严重级：P1 — 英文用户主路径（Composer 按钮、工作台默认面板与立项蓝图卡）直接泄漏原始中文内置名，破坏双语一致性
- 表面 / 边界：`packages/deep-research-pack/src/client/defaults/DefaultsButton.tsx`、`defaults/DefaultsPanel.tsx`、`research-status/ProtocolCard.tsx` / ② 组件单测 + ④ 英文真实浏览器
- DSH 不变量：bilingual UI parity (`displayNameOf` single display projection; `BUG-561` canonical prompt untouched)
- 授权：用户 2026-12-07 第二轮显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第二轮探索性测试修复批（BUG-693…702）

## 复现

复现状态：稳定 — 英文 locale 组件渲染 100% 复现
边界：② 组件单测 + ④ 英文真实浏览器

1. 在 `method-library.md` 中将 `领域地图` 标为默认（或在 `protocol.json` 设置 `method.library_name: "领域地图"`）；
2. 以 `en` locale 渲染 `DefaultsButton`、`DefaultsPanel` 与 `ProtocolCard`：三处纯展示位均输出原始中文 `领域地图`，而非 `displayNameOf('领域地图', t)` 返回的英文显示名。

## 根因（已证）

- `DefaultsButton.tsx:34,86` 直接将 `state.methodDefault` / `button.methodDefault` 传入 `t('defaultsTooltipMethod', ...)` 与 `t('defaultsButtonMethod', ...)`，未调用 `displayNameOf(..., t)`；
- `DefaultsPanel.tsx:122` 直接将 `state.methodDefault` 传入 `t('defaultsMethodFollow', ...)`，未调用 `displayNameOf(..., t)`；
- `ProtocolCard.tsx:142-144` 仅对 `c.method.id` 调用了 `displayNameOf`，未对 `c.method.libraryName` 调用 `displayNameOf`（自定义名称在 `displayNameOf` 中会自动原样透传）。

## 牵出的失败类

- 同机制第 2 次（承接 `BUG-069` 内置条目显示投影规范）｜处置：类修 — 将三处纯 UI 展示位统一收口到 `displayNameOf(..., t)`（自定义方法名无损透传，内置 canonical 名按当前 locale 本地化显示），并在 `defaults-panel-confirm.spec.mjs` 永久钉死。

## 修法

1. `DefaultsButton.tsx`：导入 `displayNameOf`，对 `tooltipOf` 与按钮 `label` 中的 `methodDefault` 均经 `displayNameOf(..., t)` 投影；
2. `DefaultsPanel.tsx`：导入 `displayNameOf`，对 `methodText` 中的 `state.methodDefault` 经 `displayNameOf(..., t)` 投影；
3. `ProtocolCard.tsx`：对 `c.method.libraryName` 同样套用 `displayNameOf(c.method.libraryName, t)`；
4. 在 `tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs` 增补先红后绿的 `BUG-694` 守卫（覆盖英文 `DefaultsButton` + `DefaultsPanel` + `ProtocolCard` 以及自定义方法名透传）。

## 修复判据

1. 新增 `BUG-694` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. `BUG-561` 既有测试保持全绿；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`DefaultsButton.tsx`、`DefaultsPanel.tsx` 与 `ProtocolCard.tsx` 三处纯 UI 展示面统一调用 `displayNameOf(..., t)` 投影内置方法显示名，不改写 `/method` 规范名（`BUG-561` 保持全绿）；守卫按 `pack-mirror` 归属分落 `tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs` 与 `tests/cockpit/client/research-status/protocol-radar.spec.mjs`。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/defaults/DefaultsButton.tsx",
    "packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx",
    "packages/deep-research-pack/src/client/research-status/ProtocolCard.tsx",
    "tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "tests/cockpit/client/research-status/protocol-radar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-694\" tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-694：英文 DefaultsPanel 应展示本地化名 Landscape map，实际=Auto (library default: 领域地图)"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home --port 3109",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs"
  }
}
```
