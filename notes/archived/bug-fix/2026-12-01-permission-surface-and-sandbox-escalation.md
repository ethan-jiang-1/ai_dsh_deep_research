# Agent Note: 权限面收窄与沙箱升级硬边界（BUG-506 / D64）

Status: implemented
Archived: 2026-12-30

## Problem

研究产品的产物**全部**住在 run 工作区（D17）：`drt_<slug>/`、`method-library.md`、
`research-defaults.json`，加上会话日志与 Host 投影。也就是说 `workspace-write` 已经覆盖了本产品
所有合法的写入面，`danger-full-access` 没有任何正当用途。

但出厂形态把这件事交回给了用户：`packages/deep-research-pack/cordis.patch.yml` 此前没有任何
`permission` 行，于是 bundle 层直接继承 vendor 的整张预设表——其中
`danger-full-access` 绑的是 `sandbox: danger-full-access` + `approval: never`
（`vendor/dsh/packages/interaction/permission-presets/src/index.ts:193`）。选中它不只是"少问几次"，
而是**把宿主文件系统交给模型，并同时关掉此后所有审批**；状态还会写进会话日志
（`permission/preset` → `sandbox/mode` → `approval/policy`）跨重启存活。同一形态的另一半在模型侧：
`write` / `edit` 在 confining 后端下会广告 `sandbox_permissions`（enum 含 `danger-full-access`），
而 `src/guards/` 当时只挡了 Critic 越权写、present 前置与 Team 通道，没有挡它。

这条缺口在真会话里尚未被触发（本次扫了 1332 场会话，零次 `sandbox_permissions` 调用），但它
属于「用户一次误点即失去围栏」的可用性/安全面缺陷，且没有任何机械面把「产品不得提供全权预设」
钉住。

## Decision

1. **产品自己声明权限表**（`cordis.patch.yml` 新增 `permission` replace 行）：只保留
   `workspace-write`（`approval: ask`），`defaultPreset: workspace-write`；不提供
   `danger-full-access`。`read-only` 后续由 BUG-687 移出产品权限表（现行合同 =
   [presets.md §8.5](../../../docs/contracts/presets.md)）。部署方仍可显式用
   `DSH_PERMISSION_MODE=danger-full-access` 越权，那是显式选择，不属产品默认面。
2. **模型侧硬边界**（`src/guards/`）：新增 `validateSandboxEscalationGuard`，`ctx.tools.guard`
   在最先执行的判据位拦下任何带 `sandbox_permissions` 的 `write` / `edit` / `bash` / `pwsh` 调用，
   返回 `[guard:no-sandbox-escalation]` 与可执行修法（写回工作区；被拒就如实报告）。
   这与 D61 的第 1 条（硬边界住 `ctx.tools.guard`，散文不重复挂载）一致。
3. **披露与判据同 diff**：双语 README 的 host 级行披露补 `permission` 收窄（`readme-bilingual`
   门禁要求；`plugins` 安装者必须知道整个 profile 的权限面被改动）；新契约测试
   `tests/pack/contract/permission-surface.spec.ts` 把①行在场、②无全权预设、③缺省
   `workspace-write`、④pack 全部 YAML 取值零处 `danger-full-access` 钉成机械判据。

## Alternatives considered

- **只在 README / 安装手册里写「别选 danger-full-access」**：散文不拦人，也不拦模型；用户误点
  一次即可跨会话持久越权。本仓纪律是「硬边界优先于散文」（D61），故不取。
- **改 vendor 的预设表或删除 `sandbox_permissions` 字段**：`vendor/dsh` 只读铁律；字段由上游广告，
  删除它等于改宿主合同。取「产品层不提供该预设 + Host 守卫把该字段变成不可用」。
- **把 `permission` 行只写 `presets` 不写 `defaultPreset`**：Loader 的 replace 是**整体替换**
  `config`，省略 `defaultPreset` 会把新会话缺省交给组合缺省（可能回落到 vendor 计算），
  不能保证「新会话默认 workspace-write」。故两个字段都写全。
- **顺带把 `DSH_PERMISSION_MODE` 的环境分支也删掉**：那会改变部署语义（CI / 试点显式越权），
  超出本卡范围；如需收口另立决定。

## Verification

- **红证（修复前实跑）**：`node --import tsx/esm --test tests/pack/guards/guards-effect.spec.ts
  tests/pack/contract/permission-surface.spec.ts` → guards ⑥ 红（`false !== true`：
  危险升级未被拦），permission-surface ①②③ 红（`permission` 行缺席、`defaultPreset=undefined`）。
- **绿证（修复后实跑）**：同一命令 10/10 绿（guards ①–⑥ + permission-surface ①–④）；
  `tests/pack/contract/*.spec.mjs` 全绿；`pnpm typecheck` 0 error；`pnpm lint` 0 warning / 0 error；
  `pnpm docs:gen` 后 `pnpm verify` 见下。
- **overlay 同源**：`node tools/record/render-overlay.ts` 重渲染（replace 块直读 pack patch），
  `overlay-fresh` 门禁绿——源码域通道与安装形态拿到同一张权限表。
- **未跑（如实分列）**：真模型档（`l4-lite.e2e` / `client-hitl.entry`）与 `preset.e2e` 真挂载本轮
  未重跑；本轮不改变 persona / 工具行，只改 replace 行与 Host 守卫。L1 已在同日修复前实跑绿
  （5 角色 + 2 worker 全挂载），权限行的装配面由 `dump-config` 与 overlay 同源保证。

## Related

- [contracts/presets.md §8.5](../../../docs/contracts/presets.md) · BUG-506（`_backlog/_archived/fixed_bugs/BUG-506-permission-surface-ships-danger-full-access.md`）
- 同源制度：[硬边界优先于散文](../testing/2026-11-29-agent-eval-and-harness-evolution.md) ·
  [run 状态唯一住 bundle](../../../docs/architecture.md) ·
  [E2E 雷达（本卡的守卫落在进程内 spec）](../../archived/testing/2026-11-29-e2e-as-radar-dsh-native-assets.md)
- 上游合同：`vendor/dsh/packages/interaction/permission-presets/src/index.ts`（预设表与
  `approval: never` 绑定）· `vendor/dsh/packages/fs/tool-fs/README.zh.md`（升级字段广告面）

## Consequences

- **代价：产品不再提供一键全权通道。** 需要宿主全权的部署方必须显式设
  `DSH_PERMISSION_MODE=danger-full-access`；这是一次有意的摩擦，用于把「失去围栏」从单击变成决定。
- **换到：研究角色的一切越权请求都被 Host 单调阻断并给出修法**，且产品权限表与 README 披露、
  源码域 overlay 三处同源（`permission-surface` + `readme-bilingual` + `overlay-fresh` 把守）。
- **残余风险：升级字段仍在 vendor 的 schema 里。** 模型会看到该字段并可能请求；守卫返回的是
  guard 错误而不是静默失败，模型据此改写到工作区。若上游将来改变 `approval: ask` 的语义或
  预设表形状，本卡的 ①②③ 会变红——这是有意的失败方向。
