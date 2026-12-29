# Agent Note: 正常启动与运行零审批 UX

Status: implemented

## Problem

DSH 的审批对话框是英文的一次性权限询问。终端用户（不是开发者）在启动插件或看研究运行时看到它，通常不知道是否该点、点了会给什么授权。对本产品而言更关键的是：研究产物全部住在用户工作区，正常路径本来不需要任何额外权限，把权限决定推给用户是设计选择，不是运行必需。

[权限面收窄与沙箱升级硬边界](../../archived/bug-fix/2026-12-01-permission-surface-and-sandbox-escalation.md)（D64 / BUG-506）已经把产品权限表收窄到 `workspace-write`（`approval: ask`）并阻断模型侧的 `sandbox_permissions`；[dev-loop §0](../../../docs/guides/dev-loop.md) 与根 [AGENTS.md](../../../AGENTS.md) 也区分了工具执行许可与实施授权。这些覆盖了安全边界和"被拒后怎么办"，但正常路径零弹窗还不是一条有 owner 的产品原则：启动/诊断/内容指令是否可能引入审批，极端例外如何受限，以及未来新功能如何检查，都没有统一答案。模型可见文本和本包源码也没有针对新升级指令/审批请求的类级守卫。

## Decision

1. 新增 [approval-ux.md](../../../docs/contracts/approval-ux.md)，拥有产品级 UX 不变量：正常启动与运行路径不出现 DSH 审批弹窗；出现即按设计缺陷修复。模型可见的写入、命令效应与指令都留在用户工作区（Session `header.cwd` 及 run bundle），随包只读内容可正常读取；host 自有的 `$DSH_HOME/deep-research/settings.json` 不是审批面；面向终端用户的建 profile、装包与凭据是用户前置，不是代理运行步骤。
2. 极端例外只在无工作区替代、用户明确触发、范围最小且 fail-closed、理由可理解时允许；设计级例外须有记录，一次性例外由 DSH 审批审计承载。本包当前对 `write` / `edit` / `apply_patch` / `bash` / `pwsh` 的 `sandbox_permissions` 一律阻断，未来若为极端场景放行须有显式决定。
3. 安全网不撤：权限表保留 `workspace-write`（`approval: ask`），不提供 `danger-full-access` / `read-only`；零弹窗不通过 `approval: never`、全权模式或删除升权字段获得。
4. 根 [AGENTS.md](../../../AGENTS.md) 只留一条常驻规则并路由到合同；[presets.md §8.5](../../../docs/contracts/presets.md) 与 [run-forms.md §6](../../../docs/contracts/run-forms.md) 链接合同页，不复制规则。
5. 新增 keyless 契约守卫 [approval-ux.spec.ts](../../../tests/pack/contract/approval-ux.spec.ts)：扫描 `presets/`、`workers/`、`content/` 中的升级/全权诱导，并扫描 `src/`、`scripts/` 是否直接请求 approval 服务。

## Alternatives considered

- **只沿用 D64 的权限表和升级守卫**：那是运行时安全网，能挡住既有工具请求，却不会阻止后续功能把"弹窗请求授权"设计成正常流程，也不管启动/诊断与模型可见文本。缺的是 UX 原则和设计检查，不是再加一条拒绝。
- **把审批策略改成 `never`，让弹窗永不出现**：删掉了 fail-closed 兜底和极端情况的用户同意，和 D64 的方向相反；用户并不知道自己被悄悄提高到什么权限面。
- **保留弹窗，只把英文文案本地化**：仍把权限决定交给不了解上下文的用户，语言只是症状；正常路径根本不应产生这个决定。
- **把插件 host 自有状态也迁进用户工作区，做到字面上的"都在 workspace"**：host 代码直接读写自己的 `$DSH_HOME/deep-research` 状态，不经过 DSH 工具/沙箱，本就不会触发审批；迁移会违背 [run-forms.md](../../../docs/contracts/run-forms.md) §6 的归属并把跨工作区状态塞进 run 数据面。
- **只写进模型 prompt / 角色 skill**：散文不构成硬边界，且主要读者是开发者；规则应住合同页，模型侧由守卫和扫描负责。
- **禁止任何例外**：用户已明确极端情况允许请求授权；把原则写成绝对禁止会挡住用户显式要求访问工作区外对象的合法场景。合同用条件闸住例外，而不是假装不存在。

## Verification

- 新契约守卫初始绿：`source tools/env.sh && pnpm exec vitest run --project spec tests/pack/contract/approval-ux.spec.ts` → 2/2 通过。
- 负例同 diff 留证：向 `content/` 临时注入含 `sandbox_permissions` 的文件、向 `src/` 与 `scripts/` 临时注入含 `ctx.approval.request(` / `ctx["approval"]` 的文件，同一命令两用例均红（`content/_red-control-approval-ux.md`、`src/_red-control-approval-ux.ts`、`scripts/_red-control-approval-ux.mjs`）；删除后复绿。
- 相关守卫回归：`permission-surface.spec.ts` + `guards-effect.spec.ts` 连同新测试，3 文件 33 用例通过。
- 全量：`pnpm test` → 397 文件 / 3033 用例通过；`pnpm verify` → 全绿；`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint` → 0 error。
- 新测试资产由 `node tools/record/record-asset-ledger.ts` 登记；0.4.19 本地制品与手册由 `node tools/release/export-dist.ts` 重导出以满足 `dist-tarball`。
- 本地会话日志抽检（2026-12-17）：dev home 的 44 份 `session.v4.jsonl.zstd` 中 `approval/asked` 0 次；`sandbox_permissions` 只出现在请求头与用户消息（schema/提示），没有工具调用事件。这是历史样本，不是受控真模型 E2E，不能替代新一轮运行证据。

## Consequences

- 正常研究运行保持零审批，用户不需要为产品自己的路径做权限判断；启动/诊断/内容作者在设计新入口时必须先证明访问留在工作区。
- 需要工作区外动作的功能只能设计为用户前置或极端例外，不能拿审批当功能兜底；这会让部分需求在设计阶段被拒或改写。
- 残余风险：DSH 宿主对极端例外的弹窗文案不归本包控制，本包能控制的展示必须本地化；vendor 将来新增审批来源或升级字段时，守卫与扫描要同变更扩展。
- D64 的权限表、升级守卫与 [permission-surface.spec.ts](../../../tests/pack/contract/permission-surface.spec.ts) 保持有效，本决定不改变其判据。

## Related

- 已结 issue 卡：[2026-12-17-approval-free-normal-path-ux](../../../_backlog/_archived/settled_issues/2026-12-17-approval-free-normal-path-ux.md)
