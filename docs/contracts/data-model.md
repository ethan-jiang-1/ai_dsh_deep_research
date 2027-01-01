# Agent Loop 与状态模型（当前事实正本）

> **读法**：本页是 Agent Loop **组成总览**与**四类运行状态合同**（canonical 性质、writer/reader、恢复优先级、交付判定）的唯一正本；非 owner 文档只链接，不重述状态定语。
> 节点级 I/O 与回边语义归 [NODES.md](../../packages/deep-research-pack/presets/lead/skills/nodes-contract/SKILL.md)；操作步骤与排障归 [guides/run-ops.md](../guides/run-ops.md)；观察面构成归 [client-ui.md](./client-ui.md)。

## Agent Loop：谁在驱动一次研究

没有独立的仓级 JS 状态机——一次研究由四个部件组合驱动：

| 部件 | 提供什么 | 正本位置 |
|---|---|---|
| Lead preset（persona + 工具行） | 主编人格、组队与工具授权 | `presets/lead.patch.yml` |
| 角色 skills（方法论动作程序） | 每角色"怎么做" | `presets/<role>/skills/<n>/SKILL.md` |
| Agent Teams（spawn + 任务板，D3/D16） | 协作主通道 | vendor `agent-team` 层 |
| 研究工作区文件契约 | 节点 I/O、证据格式、owner 表 | [NODES.md](../../packages/deep-research-pack/presets/lead/skills/nodes-contract/SKILL.md) + [研究手册](../../packages/deep-research-pack/content/manual.md) |

驱动链（节点细节以 NODES.md 为准）：立项/HITL1 → 组队派工 → 侦察 → 挖掘 → 综合 → 审查 → 读者版派生（review PASS 后、HITL2 前）→ HITL2 → 拍板记账 + 复制 vN/readable-vN + present。GUI 与 [run-kickoff](../../tools/channel/run-kickoff.ts) 是两个可选的建会话入口；[hitl-answer](../../tools/channel/hitl-answer.ts) 与 [cdp-probe](../../probes/browser/cdp-probe.ts) 是开发/运维驱动或探针，不与产品交互面混称。

## 四类运行状态（canonical 合同）

| 状态 | canonical 性质 | writer | reader |
|---|---|---|---|
| run bundle（`<workspace>/drt_<slug>/`；dev 实例 = `research-workspace/drt_<slug>/`） | **研究事实正本**——恢复本次研究所需的全部变量（D17/D28；位置=操作桶，状态从内容读；根 / `archive/drt_<slug>/` / `_abandoned/` 只用于发现）；`plan.md` 是 Lead 的执行图过程件（不是交付门），Team 板是当前会话的执行镜像 | 各角色按手册 owner 表写自己的文件 | 全角色、审计、仪表盘 |
| DSH session log（`runtime/harness-home/sessions/…`） | **执行事件正本**——模型/工具/HITL/present 事件流 | DSH 宿主 | watch-run、仪表盘、evidence-audit |
| goal / 任务板 | 执行辅助——与 bundle 互为镜像，冲突以 bundle 文件事实为准 | DSH 宿主（goal 由 lead 钉住/暂停） | 人、仪表盘 |
| 仪表盘 / 研究驾驶舱（观察面） | **派生观察**——fail-soft 只读投影，不是交付绿灯 | run-dashboard 脚本投影 / 驾驶舱 client 套件渲染 | 人 |

扩展侧手工写入 `session/title` / `turn/*` 时必须满足 DSH V4 canonical 形状与关系：非 user 标题的 `messageSeqs` 引用真实 human `user/message`，`turn/start`/`turn/end` 带 `data.turn`（end 还带 `reason`）。恢复 oracle = `restoreReleasedV4Artifact`（决定理由 = [V4 会话事件形状 Note](../../notes/archived/bug-fix/2026-12-13-v4-session-event-shape.md)）。

**观察通道的时间事实**：`remote.workspaceFiles` 只暴露目录项与文本页，不暴露文件 mtime；观察面
任何"最近一条证据的时间"只能取 journal 工具调用事件时间，并显式标注"未知（观察窗口内无写入）"，
不得用盘上 mtime 冒充。证据时间可折自 journal 的 write/edit 调用（不进入活动流——活动流仍只显示
检索/抓取/成员/交付）；写者通常是队员会话，页签需合并 lead + member 流。需要真 mtime 时必须先扩
vendor `WorkspaceFileStat` 并升 pin，属上游改动。

**安装侧状态不在四类内**：custom profile、deep-research 设置文件（`$DSH_HOME/deep-research/settings.json`）、
首屏的浏览器提示键属于安装/启动面，不是研究状态；合同 = pack README §Data/§Compatibility +
[contracts/run-forms.md](./run-forms.md)。用户工作区 = 任意目录（首屏选择/`DEEP_RESEARCH_WORKSPACE`）；
dev 实例 = `research-workspace/`。角色与审计不得把它们当研究事实读写。

## quick_factual 的运行类型与审查义务

`quick_factual` 是研究类型，不等价于“免审”。运行期以 `question.md` 的类型声明 + 已批准的
`protocol.json` 作为锚点：无 protocol 的历史 quick 包保留旧兼容；有 protocol 时须为 `approved`、
`effort.band=quick`、gates 字段合法，且批准方式与 `gates.hitl1` 一致（`none → auto`；
`protocol_projection → card|revision`）。deep/draft/损坏/非法 gates 与 quick 声明相撞时
fail-closed 为 `protocol_conflict`，不得用 `question.md` 单方面降级。

`gates.critic` 与 `gates.claim_verification` 只派生义务，不改写 quick 类型：`critic=none` 且
claim 策略为 `none` 时才有 `reviewExempt`；`critic=light|report|claim|both` 时 `review.md` 与
`review/readiness.json` PASS 仍须在场；claim 策略由既有 `claimPolicyOf` 单源派生
（`claim_verification=on` 需 claim-capable critic：`light` 派生 `claims`，`claim|both` 派生
`full`；`none|report` 搭配 `on` 由 schema/anchor fail-closed）。`gates.hitl2` 只是记录性 gate，
HITL2 拍板记录仍始终按交付门强制，不是免审开关。
`review_submit_readiness` 在落盘 readiness 前与 `node-gate` 共用 review-contract parser：
有 lens 的 run 必须有 `topic × lens` 覆盖表；PASS 时未解释的 CRITICAL 必须拒收。
纯判据正本 = [run-policy.ts](../../packages/deep-research-pack/src/lib/run/run-policy.ts)；
协议 schema/校验 = [protocol-schema.ts](../../packages/deep-research-pack/src/lib/run/protocol-schema.ts)；
`GATE_ENUMS` / `claimPolicyOf` 单一正本 = [run-policy.ts](../../packages/deep-research-pack/src/lib/run/run-policy.ts)。
Host 写态守卫、交付前置、claim 覆盖、schema-scan、node-gate 与 MCP 均消费同一份派生结果。
决定理由 = [quick policy 单源 Note](../../notes/implemented/bug-fix/2026-12-31-quick-policy-single-source-and-client-effect-gate.md)。

## 恢复优先级

run 观察投影（`health` / `research-turn` / `research-projection`）必须按 DSH v4 canonical 字段解码（`turn/end.reason`、`message.toolCallId`/`message.isError`），并按路径所属 `drt_<slug>` 归因；`apply_patch` 目标与 vendor `parsePatch` 逐字对齐（含额外前导空格）。决定理由 = [run 投影 wire/归属 Note](../../notes/archived/bug-fix/2026-12-13-run-projection-v4-wire-and-attribution.md)。

断点续跑只认 run bundle 的文件事实：重跑 [run-driver](../../tools/channel/run-driver.ts)（内部调 boot-run）→ 新开 lead 会话 → "继续 <slug>"——lead 只凭 bundle 重建上下文，不依赖聊天记忆。session log 佐证执行事件，但不充当研究事实；观察面与任务板不参与恢复判定（操作步骤 = [Run 指南 §5](../guides/run-ops.md)）。

## 交付判定

"研究完成"的唯一依据 = 文件事实链，**判据逐字正本 = [研究手册 §完成判据](../../packages/deep-research-pack/content/manual.md) 与 [NODES 交付行](../../packages/deep-research-pack/presets/lead/skills/nodes-contract/SKILL.md)**——本页不复述件数与清单（缺件以那两处为准）。机械把守 = node-gate（门②③④ + 门A 交付完整性 + 门C 读者版合同）+ `run-accept` 回执。口头宣告、观察面显示、任务板状态都不是交付依据。

## 关键决策依据（ADR 指针）

- 宪章与数据面收口：[run-bundle-charter](../../notes/implemented/architecture/2026-10-23-run-bundle-charter.md) · [data-plane-hardening](../../notes/implemented/architecture/2026-10-28-data-plane-hardening.md) · [release-data-contract](../../notes/implemented/architecture/2026-10-27-release-data-contract.md)
- Schema、计划表解码、版本面与哈希归属：[schema-debt-clearance](../../notes/implemented/architecture/2026-09-29-schema-debt-clearance.md) · [rerun-version-face](../../notes/implemented/feature/2026-10-23-rerun-version-face.md) · [provenance-hash-contract](../../notes/implemented/architecture/2026-11-11-provenance-hash-contract.md) · [pack-production-prevention](../../notes/implemented/architecture/2026-11-20-pack-production-prevention.md) · [readiness-content-hash-binding](../../notes/implemented/architecture/2026-12-26-readiness-content-hash-binding.md) · [delivery-claim-coverage-and-readiness-legacy-date](../../notes/archived/bug-fix/2026-12-27-delivery-claim-coverage-and-readiness-legacy-date.md) · [artifact-guard-single-source-schemas](../../notes/implemented/architecture/2026-12-26-artifact-guard-single-source-schemas.md) · [lead-narrow-tools-and-journal-alignment](../../notes/implemented/feature/2026-12-26-lead-narrow-tools-and-journal-alignment.md) · [review-standards-and-host-seam-unification](../../notes/implemented/architecture/2026-12-28-review-standards-and-host-seam-unification.md) · [producer-fidelity-eval-narrow-tools-and-prompt-diet](../../notes/archived/feature/2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet.md)
- V7 统一方法元数据、协议提交快照隔离与状态容错：[V7 终局 UX 架构收口](../../notes/implemented/feature/2026-12-15-v7-final-ux-architecture-closure.md)
