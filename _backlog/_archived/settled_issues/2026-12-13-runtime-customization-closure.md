---
status: 已结
opened: 2026-12-13
---

# 推敲：运行态极简定制闭环——立项回读、协议入账与双路径写库收口（Goal A）

> 立卡：2026-12-13 ｜ 状态：已结（2026-12-13，A1–A8 落地验收全绿；去向 implemented — [runtime-customization-closure Note](../../../notes/implemented/feature/2026-12-13-runtime-customization-closure.md)） ｜ 类型：Feature ｜ 结论倾向：现在做（2026-12-13 用户确认按 Owner 7 项拍板落地，继 Goal B 之后实施） ｜ 可关闭：是
> 去向：implemented — [runtime-customization-closure Note](../../../notes/implemented/feature/2026-12-13-runtime-customization-closure.md)（技术验收：agent；业务验收：用户；交付与关卡通变更）

**落地记录（2026-12-13）：** A1–A8 全部落地闭环——[research-brief SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md)（6,999 cp）与 [protocol-guide.md](../../../packages/deep-research-pack/presets/lead/skills/research-brief/references/protocol-guide.md) 补齐五种口头规矩处理、同轮 `≤6` 行正文回读（`quick_factual` 派工前 3 行）、显式入库及 `method.kind="library"`/`library_name`/`library_fields_sha256: null` 填写指导；[method-library-tool.ts](../../../packages/deep-research-pack/src/method-library-tool.ts) 导出 Zod `Config`（`mode: 'method-editor' | 'lead'`），共享文件锁/四字段/单默认/写后回读，在 [lead.patch.yml](../../../packages/deep-research-pack/presets/lead.patch.yml) 独占挂载 `lead_method_library_{save,set_default,remove}`（禁子代理调用）；[guards/policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts) 与 [guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) 新增抗 `working_directory` `cd` 漂移的 `LEAD_METHOD_LIBRARY_BARE_WRITE` R1 守卫；[defaults/context.ts](../../../packages/deep-research-pack/src/defaults/context.ts) 与 [defaults/index.ts](../../../packages/deep-research-pack/src/defaults/index.ts) 为坏库补全 `readError`/`warnOnce`；[method-interview SKILL.md](../../../packages/deep-research-pack/presets/method-editor/skills/method-interview/SKILL.md) 与 [coach-prompts.ts](../../../packages/deep-research-pack/src/client/method-library/coach-prompts.ts) 对齐内置起步只改差异；完成对抗交付自审与全量 Vitest（spec + checks + vendor）、`verify`、`typecheck`、`lint:type-aware`、`dup`、`preset.e2e`（含 `③b` 工具隔离）、`method-library-tool.e2e`、`client-load.entry`、`snapshot-replay.entry`、`pack.e2e`、`release.entry --install-only` 与 `l4-lite.e2e` 验证。

**问题与期望结果：** 用户在运行态想用自然语言微调研究做法或沉淀为长期打法时，当前存在三处断口：① 主对话加了口头规矩却没有任何回读告诉他「这句话挂到哪一格」，`protocol.json` 也未真正教模型区分 `kind=library`；② 工作台 `method_library_*` 有四道强护栏，但主对话 Lead 却用通用 `write`/`edit` 裸写同一份 `method-library.md`，且 `defaults/context.ts` 读坏库静默吞错；③ 工作台点「以此为基础开始」已经预填内置四格，Prompt 却禁止照抄内置，自相矛盾。期望：形成「说一句 → 同轮正文回读 → 紧凑卡开跑 → 一句话安全写库」的零填表闭环，并拉齐主对话与工作台的双路径安全护栏。
**当前情况：** 前置 [Goal B 卡](2026-12-13-research-thinking-explicitness.md) 与研究题 [customization-two-goals](../research/customization-two-goals/README.md)（结论正本 = [2026-12-13-conclusion.md](../research/customization-two-goals/2026-12-13-conclusion.md)）均已完成并同步归档；本卡 A1–A8 已全部技术落地闭环。
**未决问题：** 业务验收（真带 Key LLM 会话中口头约束→回读→确认→`method.kind=library`）待用户实测；技术层无未决项。
**下一步：** 本卡已结案归档；研究题 [customization-two-goals](../research/customization-two-goals/README.md) 同步整目录归档进 `_backlog/_archived/research/`。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - 已核对 [hitl-feedback-protocol](../../../notes/rejected/feature/2026-10-06-hitl-feedback-protocol.md)（遵守 DSH `ask_user_question` 结构化选项卡与 D17 HITL1 一轮制，不引入 `[ACCEPTED]/[EDIT_PLAN]` 机械文本标记协议、不增设第三道人工停靠）、[ui-skin](../../../notes/rejected/feature/2026-09-24-ui-skin.md)、[client-ui.md](../../../docs/contracts/client-ui.md)、[presets.md](../../../docs/contracts/presets.md) 与 [packages/deep-research-pack/AGENTS.md](../../../packages/deep-research-pack/AGENTS.md)（R1 硬边界优先于散文）。
  - 不重开已归档的偏好层收口（[preference-layer](../research/preference-layer/README.md)）：四字段 schema 不重开、`protocol.json` 六个 typed 面不变、lens 留在 `topics.md`、工作台首屏不加三个可点下拉旋钮。
- **现状与 `0.4.14` 复核事实：**
  - [lead.patch.yml](../../../packages/deep-research-pack/presets/lead.patch.yml) persona 当前为 `2,249 / 3,200` 字符（余量 951 字符），有足够空间简短呼应回读与窄写库工具。
  - 现存四条运行态定制路径（A1 主对话显式动词 / A2 `/method` & `/lens` / A3 方法库页 Method Editor / A4 库默认注入）护栏不对称：[method-library-tool.ts](../../../packages/deep-research-pack/src/method-library-tool.ts) 有 `agentPreset === 'method-editor'` 闸门、`operationHash`、UI claim、`flock` 锁与写后回读，而 Lead 走 `tool-fs` 通用写毫无约束。
  - [defaults/context.ts](../../../packages/deep-research-pack/src/defaults/context.ts) 第 158–163 行读取 `method-library.md` 失败时使用空 `catch` 静默吞错；[protocol-audit-core.ts](../../../checks/lib/gates/protocol-audit-core.ts) 虽已实现 `kind=library` 与 `checkMethodLibrary`，但 [research-brief SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md) 全文未教模型写 `kind`，导致真 run 仍填 `kind: "preset"` 空转。
  - [useDraftState.ts](../../../packages/deep-research-pack/src/client/method-library/useDraftState.ts) 点「以此为基础开始」已预填内置四格，但 [coach-prompts.ts](../../../packages/deep-research-pack/src/client/method-library/coach-prompts.ts) 与 [method-interview SKILL.md](../../../packages/deep-research-pack/presets/method-editor/skills/method-interview/SKILL.md) 仍写「不要照抄成品」。

## 方案与取舍

- **切片 1：立项「说一句 → 看回读」与协议 `kind=library` 真接通（D2）**
  - 在 `presets/lead/skills/research-brief/SKILL.md` 落定「五种说法」统一处理纪律（盖住了 / 没有钉子 / 想拿掉底线 / 两处来源打架 / 说的是另一道题——统一命名，不引入原型词「钉子」）。
  - **同轮正文回读 + 紧凑计划确认卡**：
    - 用户未加口头规矩 → 维持现行零废话紧凑计划确认卡；
    - 用户加了口头规矩 → Lead 在调 `ask_user_question` 发计划确认卡的**同一轮正文**里先输出 ≤6 行回读块（命中哪条内置打法骨架 + 只列被改到的角色动作 `找来源→scout` / `怎么核实→analyst` / `报告→lead` / `禁忌→critic` + 一句「其余沿用默认，六条底线不变」），下方紧跟严格 `≤200` 字的计划确认卡——绝不把摘句塞进 `ask_user_question.question` 撑爆 200 字硬门禁，也不增加新的交互按钮或第三道弹窗；
    - 冲突（两处来源打架）/ 试图取消底线 / 说的是另一道题 → 在第一段澄清卡条件第 4 问或修订意见中当场拦截，不静默忽略；
    - `quick_factual`（免计划确认卡）若带口头规矩 → 派 `research-worker` 前输出 3 行回读（命中骨架 + 你的规矩挂到哪 + 底线不变）；
    - 「点头按计划开跑」不自动写盘入库；用户听完回读或看完终稿显式说「记住/存成 XX」才触发写库。
  - **接通协议 `kind=library`**：在 `research-brief`（与 Goal B 拆出的 `references/protocol-guide.md`）明确教 Lead：采用内置打法写 `method.kind: "preset"`；采用工作区 `method-library.md` 条目（含刚保存的条目）写 `method.kind: "library"` + `library_name` + `library_fields_sha256: null`（交由 `protocol-audit --write` 回填）；单次口头微调写 `method.adjustments`。同步在 `presets/lead.patch.yml` persona 补简短呼应（保持 `≤3,200` 字符）。

- **切片 2：双路径写库收口 + R1 守卫 + 坏库非静默（D6 升级）**
  - 保留 [method-library-tool.ts](../../../packages/deep-research-pack/src/method-library-tool.ts) 供 `method-editor` 使用的三枚带 UI-claim / `operationHash` 严格校验工具不变。
  - 利用 DSH `ctx.tools` preset 级隔离机制，在 `presets/lead.patch.yml` 的 preset 层挂载 Lead 专用窄写库工具插件（例如复用同一底层 `mutateMethodLibrary`、`foldLibrary` 四字段/名称校验、`upsertMethodEntry` / `setDefaultMethodEntry` / `removeMethodEntry`、唯一默认不变量与写后回读），无需 UI-claim 即可供 Lead 在主对话显式动词时调用，但强制校验 `session.header.agentPreset === 'lead'`（`method-editor` 与子代理不可见）。
  - 在 [guards/policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts) 补强 R1 硬边界：通过 `ctx.tools.guard` / `tools/post-execute` 拦截 Lead 使用通用 `write`/`edit` 直改工作区 `method-library.md`，明确提示改用 Lead 专用窄写库工具——既 100% 保留 A1「说一句就存」零填表体验，又让 A1 与 A3 共享同一把文件锁与格式不变量。
  - 修复 [defaults/context.ts](../../../packages/deep-research-pack/src/defaults/context.ts) 第 158–163 行读 `method-library.md` 失败时静默 `catch` 的问题，改为可观测告警/状态感知，不再静默伪装成无默认库。

- **切片 3：Method Editor「以内置为底、只改差异」收口（D4）**
  - 更新 [method-interview SKILL.md](../../../packages/deep-research-pack/presets/method-editor/skills/method-interview/SKILL.md) 与 [coach-prompts.ts](../../../packages/deep-research-pack/src/client/method-library/coach-prompts.ts)：明确区分「从空白新建（逐格一次一问，不编造）」与「从内置参考起步（认可 UI 预填的四格底稿，首问只确认哪一格要改成用户自己的规矩，未提及格保留内置写法）」，仅禁止「零实质修改仅改名克隆」。
  - 核查确认前置 Goal B 清理的 `DRAFT_INSTRUCTION` / `DISTILL_INSTRUCTION` 死常量无残留；不采纳原型的三处越线（首屏三下拉不变可点旋钮、不取消一次一问、不改大 textarea）。

## 判据形状

- 权威事实：工作区 `method-library.md` 经 `mutateMethodLibrary` + `foldLibrary` 锁保护写盘与回读结果；`protocol.json` 的 `method.kind` / `library_name` / `library_fields_sha256` / `adjustments`；`guards/policy.ts` 对 Lead 写 `method-library.md` 的守卫判定；`defaults/context.ts` 读库异常诊断记录；`ask_user_question` 计划确认卡字数 `≤200`。
- 读取方：Host `method-library-tool` 与 Lead 专用写库工具、`guards/policy.ts`、`defaults/context.ts`、`protocol-audit-core.ts`、Vitest（`tests/pack/guards/`、`tests/pack/contract/`、`tests/cockpit/`）、`preset.e2e`、`client-load.entry`、`l4-lite.e2e`。
- 坏输入：非 `lead` preset 调 Lead 写库工具 → 拒绝；缺四字段/非法方法名/非法条数 → 拒绝写盘；Lead 用通用 `write`/`edit` 直改 `method-library.md` → 守卫拦截并给窄工具指路；`method-library.md` 不可读/损坏 → `defaults/context.ts` 显式告警而非静默吞错；计划确认卡超 200 字 → `protocol-audit` 记账告警。
- 旧形态：Lead 旧的通用 `write`/`edit` 裸改 `method-library.md` 路径由守卫收口到窄工具；Method Editor 旧的「禁照抄内置」一刀切禁令替换为「空白新建 vs 内置差异起步」双分支。
- 反证：Lead 窄写库工具单测 + HMR 生命周期测试（复用 DSH `ToolRuntime` 验 `dispose` 洁净、preset 越权拒访、缺字段拒写、单默认不变量与写后回读）；`guards/policy.ts` 对 Lead 裸写 `method-library.md` 的正/反例矩阵；`defaults/context.ts` 坏文件故障注入测试；`preset.e2e` 证工具 preset 隔离；`l4-lite.e2e` 真模型验证口头规矩同轮回读、`kind=library` 与主对话窄工具写库。

## 验收标准

| 编号 | 做成什么样 |
|---|---|
| A1 | `research-brief` 落地五种说法纪律与同轮正文回读（计划确认卡保持 `≤200` 字，`quick_factual` 带口头规矩时发 3 行回读），`lead.patch.yml` persona 简短呼应且总长 `≤3,200` 字符，`research-brief/SKILL.md` 改动后仍满足 `≤8,192` 码点守卫 |
| A2 | `research-brief` 与 `references/protocol-guide.md` 明确教写 `method.kind: "library"` + `library_name` + `adjustments`，真模型/审计链路可识别库条目 |
| A3 | Lead 专用安全窄写库工具在 `lead.patch.yml` preset 层挂接（复用 `mutateMethodLibrary` + `foldLibrary` + 单默认 + 回读），`method-editor` 与子代理不可见；补齐工具单测与 `ToolRuntime` HMR dispose 生命周期测试及 `preset.e2e` 工具隔离断言 |
| A4 | `guards/policy.ts` 对 Lead 试图用通用 `write`/`edit` 裸写 `method-library.md` 实施 R1 拦截并指引窄工具，配正/反例单测 |
| A5 | `defaults/context.ts` 读 `method-library.md` 异常不再静默 `catch`，带故障注入回归测试 |
| A6 | `method-interview/SKILL.md` 与 `coach-prompts.ts` 收口为「从空白新建 vs 以内置为底只改差异（禁零改纯改名）」且消除 UI/Prompt 冲突 |
| A7 | `pnpm verify`、`pnpm test`、`pnpm typecheck`、`pnpm lint`、`pnpm build`、`DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts`、`client-load.entry`、`l4-lite.e2e` 全部通过（且真模型实测留档） |
| A8 | 成立 `notes/implemented/feature/2026-12-13-runtime-customization-closure.md` 并挂链所属活文档，本卡翻 `已结` 与 Note 同变更归档（业务验收由用户确认） |

## 关闭条件

A1–A8 全绿 + 目标 Note 成立并在所属活文档原地入链 + 本卡翻 `已结` 同变更归档进 `_backlog/_archived/settled_issues/`（业务验收归用户）。
