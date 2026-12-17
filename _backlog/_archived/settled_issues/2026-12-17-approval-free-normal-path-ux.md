---
status: 已结
opened: 2026-12-17
---

# 推敲：启动与运行正常路径零审批 UX 铁律

> 立卡：2026-12-17 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [approval-free-normal-path Note](../../../notes/implemented/process/2026-12-17-approval-free-normal-path-ux.md) ｜ 业务验收 owner：用户（2026-12-17 确认正常路径零审批 UX 与极端例外口径；实现证据由本卡审查记录承载）

**问题与期望结果：** 用户启动插件、跑研究或拿到交付时，不应看到 DSH 的英文授权/审批对话框；他们既无法判断该不该点，也不知道点了会让模型拿到什么权限。期望把「正常启动与运行不请求用户授权」定义成产品原则：我们的设计让正常路径的写入与命令发生在用户工作区内（随包只读内容可读），审批机制仍作为安全网保留。

**当前情况：** 仓内已有相邻规则：[D64 / BUG-506](../../../notes/implemented/bug-fix/2026-12-01-permission-surface-and-sandbox-escalation.md) 收窄产品权限表（只留 `workspace-write`，`approval: ask`）并阻断模型侧 `sandbox_permissions`；[dev-loop §0](../../../docs/guides/dev-loop.md) 与根 [AGENTS.md](../../../AGENTS.md) 区分工具许可、实施授权与验收。缺的是一条有 owner 的产品 UX 原则，覆盖启动/诊断/内容指令、例外边界与新增功能的检查，以及模型可见文本/源码的机械扫描。

**2026-12-17 审计：** 宿主启动、doctor、run 通道不经过工具审批；模型侧五类升级请求由 guards 阻断；preset/skill/content 无升级/全权指令；未发现正常路径审批触发点，缺口是原则 owner、例外边界与机械扫描。

**未决问题：** 无。用户口径（2026-12-17）：正常路径的英文授权弹窗是必须避免的 UX 问题；极端情况仍容许请求用户授权，边界由 owner 决定。

**下一步：** 已按 implemented 交付：合同页 owner + 根 AGENTS / presets §8.5 / run-forms §6 链接 + keyless 契约守卫 + implemented Note；本卡同变更归档。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - 相邻决定：[permission-surface-and-sandbox-escalation Note](../../../notes/implemented/bug-fix/2026-12-01-permission-surface-and-sandbox-escalation.md)（权限面/升级守卫归属）、[dev-loop §0](../../../docs/guides/dev-loop.md)（工具执行许可与实施授权分开）。
  - 同域否决：`notes/rejected/` 无审批 UX 相关否决；`workflow-adoption` 只说明子代理 approval 固定为 `never` 的既有限制，与本卡不冲突。
- **owner 裁定：** 插件 Host 直接读写的 `$DSH_HOME/deep-research/` 状态不经过 DSH 工具/沙箱，不算审批面；产品正常启动与运行路径是铁律主体；开发态沿用 [dev-loop §0](../../../docs/guides/dev-loop.md) 与根 AGENTS 的工具许可规则，不另造一套。
- **安全网不变：** 不放宽权限面，不把审批改成 `never`；研究路径的 `sandbox_permissions` 守卫保留。

## 方案与取舍

- **原则载体：** 新合同 [approval-ux.md](../../../docs/contracts/approval-ux.md) 拥有正常路径零审批不变量、极端例外条件、设计检查与验收表；根 AGENTS 只留一条常驻规则并路由到合同，presets §8.5 与 run-forms §6 交叉链接。
- **例外留口但收紧：** 仅无工作区替代、用户显式触发、一次性/fail-closed、理由可理解的极端情况可请求审批；当前模型侧五类工具的升级仍被守卫一律阻断。
- **机械把守：** 除既有的权限面与升级守卫外，新增 [approval-ux.spec.ts](../../../tests/pack/contract/approval-ux.spec.ts) 扫描模型可见面的升级/全权诱导与产品可执行源码中的直接 approval 请求，防止后续改动把弹窗重新带回正常路径。
- **不采用的路线：** 只补 D64 守卫（管不住未来设计）、把审批设为 `never`（丢掉 fail-closed）、只本地化英文弹窗（仍把权限判断推给用户）、把 host 状态迁入工作区（无审批收益且违背数据归属）、只写 prompt（不是边界）。完整理由 = implemented Note。

## 判据形状

| 判据 | 权威事实 | 读取方 | 坏输入处置 | 旧形态 | 反证 |
|---|---|---|---|---|---|
| 正常路径零审批守卫 | pack `presets/`、`workers/`、`content/` 文本；`src/`、`scripts/` approval 请求；权限表与升级守卫 | [approval-ux.spec.ts](../../../tests/pack/contract/approval-ux.spec.ts)、[permission-surface.spec.ts](../../../tests/pack/contract/permission-surface.spec.ts)、[guards-effect.spec.ts](../../../tests/pack/guards/guards-effect.spec.ts) | 目录/文件读错 → 红；模型可见面出现 `sandbox_permissions` / `danger-full-access` → 红；产品可执行源码出现 approval 服务请求 → 红；真实会话记录非例外 `approval/asked` → 缺陷卡 | 既有权限面/升级守卫判据继续有效，不设旧形态豁免 | 临时注入 `content/_red-control-approval-ux.md`、`src/_red-control-approval-ux.ts` 与 `scripts/_red-control-approval-ux.mjs` → 2/2 红；删除后绿（2026-12-17） |

## 验收标准

1. 合同页拥有正常路径零审批原则、极端例外界限、host 状态边界与设计检查；根 AGENTS、presets §8.5、run-forms §6 与 docs 文档地图都指向它。
2. 新守卫两用例在同变更内先红后绿：模型可见面带 `sandbox_permissions` / `danger-full-access` 即红；包源码直接请求 approval 服务即红。
3. 既有 [permission-surface.spec.ts](../../../tests/pack/contract/permission-surface.spec.ts) 与 [guards-effect.spec.ts](../../../tests/pack/guards/guards-effect.spec.ts) 持续通过，权限面与升级守卫不回退。
4. `pnpm verify` 与 `pnpm test` 通过；issue 与 implemented Note 同变更归档，文档地图/归档索引更新。

## 关闭条件

原则合同与路由落盘、新守卫红绿留证、既有门禁与回归通过、implemented Note 成立并同变更归档本卡。当前均已满足，见下方记录。

### 审查与验收记录（2026-12-17）

- **机械证据：**
  - 新守卫 [approval-ux.spec.ts](../../../tests/pack/contract/approval-ux.spec.ts)：2/2；向 `content/`、`src/`、`scripts/` 临时注入红控件时 2/2 红，删除后复绿。
  - 相关权限/升级守卫：[permission-surface.spec.ts](../../../tests/pack/contract/permission-surface.spec.ts) + [guards-effect.spec.ts](../../../tests/pack/guards/guards-effect.spec.ts) 连同新测试，3 文件 33 用例通过。
  - 全量：`pnpm test` → 397 文件 / 3033 用例通过；`pnpm verify` → 全绿；`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint` → 0 error。
  - 本地会话日志抽检：dev home 的 44 份会话日志中 `approval/asked` 0 次；`sandbox_permissions` 只出现在请求头与用户消息（schema/提示），无工具调用请求。历史样本，不等于受控真模型 E2E。
- **收尾时处理的既有测试基线漂移：** 根 README 仍指 `0.4.18` tarball（阻断 `install-copies` / `readme-manual-commands`），已对齐当前 `0.4.19`；本地 `_dist` 制品早于 pack `lib` 重建（`dist-tarball` 红），已用 `export-dist` 重导出。新测试资产已由 `record-asset-ledger` 入账。
- **未跑：** 真模型/真浏览器 E2E。本变更只改原则合同、文档与 keyless 契约守卫，不改运行时代码或 UI；未来若新增审批来源，再按对应面补装配/行为证据。
- **独立交付自审：** 隔离上下文 reviewer 审 staged diff。首轮 2 个 blocker 已消：只读访问与工作区口径冲突（改为写入/状态变更留在工作区，`{{research_pack_root}}` 只读正常）；归档卡的自审记录与业务验收 owner 未落地（已补）。建议全部采纳：开发通道与终端用户前置划界；源码扫描扩至 `src/` + `scripts/` 并覆盖 `.mjs`/方括号访问；权限面重复细节收归 presets §8.5；D64 的 `read-only` 事实同步；例外 #5 区分设计级与一次性；三处措辞按复检修正。复检无剩余 blocker。
