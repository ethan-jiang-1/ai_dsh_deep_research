---
status: 已修
severity: P0
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-687：`/permission` 斜杠命令穿透 `ui-permission` 护栏且保留 `read-only` 预设，可一键瘫痪研究写盘

> 严重级别：P0｜发现：2026-12-07｜状态：已修 — `cordis.patch.yml` 权限表移除 `read-only` 仅留 `workspace-write`，同步合同与 `permission-surface.spec.mjs` 守卫，去向：none — 权限护栏收口，审查：agent（2026-12-07）

## 症状

在 DSH `0.2.2-rc.5` 真实浏览器中打开 Orca 深度研究空白或已绑定会话，在输入框键入 `/` 唤起命令菜单时，列表仍暴露 `权限 permission 切换权限预设（沙箱模式与审批策略）`；且 `packages/deep-research-pack/cordis.patch.yml:190-196` 在 `permission.config.presets` 中仍保留 `read-only` 档位（`sandbox: read-only, approval: ask`）。用户经 `/permission read-only` 即可把会话沙箱切换为只读，导致 Lead / Scout / Analyst / Critic 无法向 `drt_<slug>/` 写入任何研究产物，直接击穿 V5.5 定级的 P0 引擎护栏。

## 分诊与授权

- 严重级：P0 — V5.5 明确把禁止切至 `read-only` 定级为 P0 引擎护栏（`cordis.patch.yml:46`、`docs/contracts/client-ui.md` §2.0）；`/permission read-only` 绕过被禁用的 `ui-permission` 下拉直接改写宿主沙箱，导致整场研究彻底无法写盘
- 表面 / 边界：bundle `cordis.patch.yml`（`permission` 宿主配置）与权限面合同 / ③ 真实组合与 ② 合同单测（`permission-surface.spec.mjs`）
- DSH 不变量：fail-loud · single authority
- 触及面：合同 `docs/contracts/presets.md` §8.5、`packages/deep-research-pack/README*.md`、`cordis.patch.yml`（收紧产品权限表，去除 `read-only`，仅保留 `workspace-write`）
- 授权：用户 2026-12-07 显式授权全自主探索发现、修复并归档本批 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 探索性测试修复批（BUG-687…692）

## 复现

复现状态：稳定 — 真实 Chromium + 源码/单测 100% 稳定复现
边界：② 合同单测 + ④ 真实浏览器 `/` 菜单

1. 启动 DSH `0.2.2` Web（挂载 `research.overlay.yml`），在会话输入框键入 `/`：命令菜单列出 7 项，含 `权限 permission 切换权限预设（沙箱模式与审批策略）`。
2. 核对 `packages/deep-research-pack/cordis.patch.yml:190-204`：`permission.config.presets` 包含 `read-only` 键；核对 `vendor/dsh/packages/interaction/permission-presets/src/index.ts:263-273`：执行 `/permission read-only` 直接命中 `this.names.includes('read-only')` 并将当前会话切换为 `sandbox: read-only`。

## 根因（已证）

- `BUG-506`（2026-12-01）在 V5.5 之前编写 `cordis.patch.yml` 的 `permission` 行时，为当时的前端权限下拉保留了 `read-only` 与 `workspace-write` 两档；
- V5.5（2026-12-06）作为 P0 引擎护栏禁用了客户端 `ui-permission`，但宿主 `@deepseek-ai/dsh-permission-presets` 仍在 `ctx.commands` 注册 `/permission` 写通道，而 `cordis.patch.yml` 仍向宿主暴露 `read-only` 预设；
- 研究角色全员均需向 `drt_<slug>/` 写盘（Critic 亦需写 `review.md` 与 `review/readiness.json`，其跨文件只读围栏由 Host 守卫 `[guard:critic-write-boundary]` 承担），`read-only` 预设在本产品无任何合法用途；上游 DSH `0.2.2` 自身默认表也已不含 `read-only`（`vendor/dsh/packages/interaction/permission-presets/src/index.ts:182-191`）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `tests/pack/contract/permission-surface.spec.mjs` 钉死「产品 `permission.config.presets` 既不得含 `danger-full-access`，亦不得含 `read-only`，唯一允许档位为 `workspace-write`（`approval: ask`）」，并经 `render-overlay.mjs` 同步产物。

## 修法

1. 从 `packages/deep-research-pack/cordis.patch.yml` 的 `permission.config.presets` 中移除 `read-only`，仅保留 `workspace-write`（`sandbox: workspace-write`, `approval: ask`）并保持 `defaultPreset: workspace-write`；运行 `node tools/record/render-overlay.mjs` 刷新 overlay；
2. 更新 `docs/contracts/presets.md` §8.5、`packages/deep-research-pack/README.md`、`packages/deep-research-pack/README.zh.md` 与 `tests/fixtures/guard-ledger/ledger.json`（如门禁要求同步描述）；
3. 在 `tests/pack/contract/permission-surface.spec.mjs` 新增先红后绿的契约断言：禁止 `read-only` 出现在 `permission.config.presets`（及验证唯一预设即 `workspace-write`）。

## 修复判据

1. `permission-surface.spec.mjs` 新增断言在修复前实跑报红（exit 1），移除 `read-only` 后转绿（exit 0）；
2. `vendor/dsh` `PermissionPresetService.Config` 对单预设 `workspace-write` 真实挂载通过（`pnpm test:vendor` + `preset.e2e` 绿）；
3. `pnpm verify` 与 `pnpm test` 全绿。

## 修复关联

- 落地：从 `packages/deep-research-pack/cordis.patch.yml` 的 `permission.config.presets` 中移除 `read-only`（仅保留 `workspace-write` + `defaultPreset: workspace-write`），刷新 `tools/record/research.overlay.yml` 与 `docs/reference/package-catalog.generated.md`，同步 `docs/contracts/presets.md` §8.5 与双语 pack README，并在 `tests/pack/contract/permission-surface.spec.mjs` 新增用例 ⑤ 永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/cordis.patch.yml",
    "tools/record/research.overlay.yml",
    "docs/contracts/presets.md",
    "docs/reference/package-catalog.generated.md",
    "packages/deep-research-pack/README.md",
    "packages/deep-research-pack/README.zh.md",
    "tests/pack/contract/permission-surface.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "node --test tests/pack/contract/permission-surface.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-687：产品权限表不得保留 read-only——/permission read-only 会直接瘫痪 drt_<slug>/ 写盘"
  },
  "green": {
    "command": "node --test tests/pack/contract/permission-surface.spec.mjs && pnpm test:vendor && DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/permission-surface.spec.mjs"
  }
}
```
