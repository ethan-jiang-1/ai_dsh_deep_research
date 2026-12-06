---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-690：DSH 0.2.2 `ui-brand-official` 的 `PixelWhale` 全画布泄漏至 Orca 深度研究空白首页

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 在 `cordis.patch.yml` 禁用 `ui-brand-official` 并完成四方对账与空白首页真浏览器守卫，去向：none — 品牌画布收口，审查：agent（2026-12-07）

## 症状

升级至 DSH `0.2.2-rc.5` 后，打开 Orca 深度研究空白首页（新建研究页）时，整片主区域背景被 `ui-brand-official` 注入的 `1000×760` 像素鲸鱼画布（`canvas[data-home-whale]`）覆盖；点击空白区触发 DeepSeek 通用代码助手的像素鲸鱼彩蛋动画，与 Orca 深度研究专属品牌和 V5.5 零混杂画布定位严重冲突。

## 分诊与授权

- 严重级：P1 — 首次打开产品首页即混入通用 DSH 官方鲸鱼画布，破坏品牌一致性与空白首页纯净度
- 表面 / 边界：bundle `cordis.patch.yml` 表面收口 + `SURFACE_HIDDEN` 同步合同（`bundle-composition.vendor.spec.mjs`、`docs/contracts/client-ui.md` §2.0、双语 pack README、`research.overlay.yml`） / ③ 真实组合 + ④ 真实 Chromium
- DSH 不变量：surface-ownership · single-source-sync（`surface-disabled-sync` 门禁）
- 触及面：合同 `docs/contracts/client-ui.md` §2.0（新增 `ui-brand-official` 禁用条目）、`packages/deep-research-pack/README*.md`
- 授权：用户 2026-12-07 显式授权全自主探索发现、修复并归档本批 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 探索性测试修复批（BUG-687…692）

## 复现

复现状态：稳定 — 真实 Chromium 100% 稳定复现
边界：③ 真实 bundle 组合 + ④ 真实 Chromium

1. 启动 DSH `0.2.2` Web，点击「新研究」打开空白首页；
2. 检查 DOM：`document.querySelector('canvas[data-home-whale]')` 存在且尺寸为 `1000×760`（覆盖整片主画布）。

## 根因（已证）

- 核对 `vendor/dsh/packages/client/ui-brand-official/src/client/index.ts:16-26`：`ui-brand-official` 仅做两件事——① 无条件向 `conversation.hero.frame` 注册 `PixelWhale`（`canvas[data-home-whale]`）；② 在 `official` 构建下注册 `sidebar.brand.mark` / `sidebar.brand.name`；
- 本包已通过 `OrcaBrandMark` / `OrcaBrandName` / `OrcaHeroBrand` 完整接管侧栏与首页品牌，但 `cordis.patch.yml` 在 0.2.2 升级时未关闭 `ui-brand-official`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `cordis.patch.yml` 关闭 `ui-brand-official`，并同步写入 `tests/vendor/bundle-composition.vendor.spec.mjs` 的 `SURFACE_HIDDEN` 与 `client-load.entry.mjs` 空白首页断言（`canvas[data-home-whale]` 为 `null`），由 `surface-disabled-sync` 门禁长期锁死四处同步。

## 修法

1. 在 `packages/deep-research-pack/cordis.patch.yml` 新增 `- id: ui-brand-official` / `disabled: true`；运行 `node tools/record/render-overlay.mjs` 刷新 overlay；
2. 同步更新 `tests/vendor/bundle-composition.vendor.spec.mjs`（`SURFACE_HIDDEN`）、`docs/contracts/client-ui.md` §2.0、`packages/deep-research-pack/README.md` 与 `packages/deep-research-pack/README.zh.md`；
3. 在 `checks/smoke/client-load.entry.mjs` 空白首页段增加断言确认 `canvas[data-home-whale]` 不再挂载。

## 修复判据

1. `tests/vendor/bundle-composition.vendor.spec.mjs` 在加入 `ui-brand-official` 断言后修复前实跑报红，禁用并刷新 overlay 后转绿；
2. 真实 Chromium 空白首页 `document.querySelector('canvas[data-home-whale]') === null`；
3. `pnpm verify`（含 `surface-disabled-sync` 与 `overlay-fresh`）、`pnpm test`、`pnpm test:vendor`、`client-load.entry.mjs` 全绿。

## 修复关联

- 落地：在 `packages/deep-research-pack/cordis.patch.yml` 显式关闭 `ui-brand-official`，刷新 `tools/record/research.overlay.yml` 与 `docs/reference/package-catalog.generated.md`，同步登记 `SURFACE_HIDDEN`（`tests/vendor/bundle-composition.vendor.spec.mjs`）、`docs/contracts/client-ui.md` §2.0 与双语 pack README，并在 `checks/smoke/client-load-audit.support.mjs` 的 `auditBlankHeroScene` 增加真浏览器 `whale === 0` 断言。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/cordis.patch.yml",
    "tools/record/research.overlay.yml",
    "docs/contracts/client-ui.md",
    "docs/reference/package-catalog.generated.md",
    "packages/deep-research-pack/README.md",
    "packages/deep-research-pack/README.zh.md",
    "tests/vendor/bundle-composition.vendor.spec.mjs",
    "checks/smoke/client-load-audit.support.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "node --import tsx/esm --test tests/vendor/bundle-composition.vendor.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: 这些出厂入口没有被真关闭（行缺席或 disabled !== true）：ui-brand-official"
  },
  "green": {
    "command": "pnpm test:vendor && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home --port 3109",
    "exit": 0
  },
  "guard": {
    "path": "tests/vendor/bundle-composition.vendor.spec.mjs"
  }
}
```
