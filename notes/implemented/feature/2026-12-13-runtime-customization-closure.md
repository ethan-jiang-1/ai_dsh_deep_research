# Agent Note: 运行态极简定制闭环（立项回读、协议入账与双路径写库收口，Goal A）

Status: implemented

## Problem

在 Goal B 将 [research-brief SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md) 压回 `8,192` 码点以内之后，运行态极简定制仍有四处闭环断档：
1. **口头规矩回读与协议 `library` 入账缺位（D2）**：用户开题顺带提出口头约束时，缺少同轮可检回读位置（既不能撑爆 `ask_user_question` 200 字计划确认卡，也不能新增第三道人工停靠）；且 `protocol-audit-core.ts` 虽早已支持 `method.kind="library"`，但 `research-brief` 及其 `protocol-guide.md` 未教 Lead 填写，导致使用 `method-library.md` 条目仍退回 `kind="preset"` 空转。
2. **主对话与工作台写库护栏不对称（D6）**：工作台 `method-editor` 走 [method-library-tool.ts](../../../packages/deep-research-pack/src/method-library-tool.ts)（含 `flock` 文件锁、四字段 `foldLibrary` 校验、唯一默认不变量与写后回读），而 Lead 此前被 `agentPreset !== 'method-editor'` 拦截，只能靠通用 `write`/`edit` 裸写工作区根 `method-library.md`，随时可能破坏标题格式或双默认标记；同时工作区存在 `working_directory` `cd`（如进入 `drt_demo`）时，仅凭相对路径/当前 `cwd` 判定还会带来 `../method-library.md` 绕过或 `drt_demo/method-library.md` 误杀风险。
3. **默认库读取失败静默吞错（A4）**：[defaults/context.ts](../../../packages/deep-research-pack/src/defaults/context.ts) 在读取工作区 `method-library.md` 异常（如 symlink 越界或 I/O 错误）时使用空 `catch` 静默回退 `null`，导致宿主日志误以为无默认方法。
4. **UI 预填内置与访谈提示内战（D4）**：[useDraftState.ts](../../../packages/deep-research-pack/src/client/method-library/useDraftState.ts) 点「以此为基础开始」已预填内置四格，但 [coach-prompts.ts](../../../packages/deep-research-pack/src/client/method-library/coach-prompts.ts) 与 [method-interview SKILL.md](../../../packages/deep-research-pack/presets/method-editor/skills/method-interview/SKILL.md) 仍写「不要照抄成品」，强迫只想微调一格的用户从头重写。

## Decision

- **同轮正文回读 + `kind="library"` 协议直连（D2）**：
  - 在 [research-brief SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md)、[references/protocol-guide.md](../../../packages/deep-research-pack/presets/lead/skills/research-brief/references/protocol-guide.md) 与 [lead.patch.yml](../../../packages/deep-research-pack/presets/lead.patch.yml) 明确「五种说法」统一纪律（盖住了 / 无可执行约束 / 想拿掉底线 / 两处来源打架 / 说的是另一道题），带口头规矩时在 `ask_user_question` 计划确认卡上方同轮正文输出 `≤6` 行回读块（`quick_factual` 免卡时在派工前输出 3 行回读），维持 `≤200` 字确认卡与两道 HITL 不变；点选「按计划开跑」不自动存库，仅用户显式要求记住/保存/设默认/删除时写入 `method-library.md`。
  - 选用工作区 `method-library.md` 条目时，Lead 写入 `method.kind: "library"`、`library_name: "<条目名>"`、`library_fields_sha256: null` 与单次 `method.adjustments`。
- **单源码双模式 `method-library-tool` + R1 `cd` 漂移抗性守卫（D6）**：
  - 在 [method-library-tool.ts](../../../packages/deep-research-pack/src/method-library-tool.ts) 导出 `Config`（Zod 默认 `mode: 'method-editor' | 'lead'`），抽取 `requireAuthorizedSession`（禁止非 `lead` 或 `origin === 'subagent'` 越权）、`executeUpsertEntry`、`executeSetDefault`、`executeRemoveEntry`、输出 Schema/Render/Logger 等共享辅助（0 重复块）。仅在 [lead.patch.yml](../../../packages/deep-research-pack/presets/lead.patch.yml) 以 `mode: lead` 挂载免 UI-claim 窄工具 `lead_method_library_{save,set_default,remove}`（不注册 UI projection），共享同一把 `flock` 文件锁、四字段非空校验（并干净剥离 provenance 中残留的 `〔默认偏好〕`）、单默认不变量与写后回读；工作台 `method-editor` 仍严格校 `operationId` / `operationHash` / UI claim。同步将 `@deepseek-ai/schemastery` 登记进 [semantic-guardrails.test.ts](../../../tests/checks/repo/semantic-guardrails.test.ts) 的 `method-library-tool.ts` 允许表（供 CLI `--dump-config-schema` / `node` 直跑兼容），并在 [preset.e2e.ts](../../../checks/smoke/preset.e2e.ts) 补 `pluginInventory/list` 挂载后工具隔离实测。
  - 在 [guards/policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts) 与 [guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) 新增 `isWorkspaceMethodLibraryTarget(pathStr, workspaceRoot, workingDir)` 与 `LEAD_METHOD_LIBRARY_BARE_WRITE` 单调守卫：相对路径按工具当前 `workingDir` 落真实路径后，严格对照不可变工作区根 `session.header.cwd` 判定，拦截 Lead 用 `write`/`edit`/`apply_patch` 裸改工作区根 `method-library.md`（含 `working_directory cd('drt_demo')` 后的 `../method-library.md`、绝对路径、跨目录 symlink 与大小写变体），同时放行 `drt_<slug>/method-library.md` 与普通研究文件。
- **默认库读取错误显性化（A4）**：在 [defaults/context.ts](../../../packages/deep-research-pack/src/defaults/context.ts) 与 [defaults/index.ts](../../../packages/deep-research-pack/src/defaults/index.ts) 为 `method-library.md` 读取/symlink 异常补 `readError: "read method-library.md: ..."` 与 `warnOnce` 诊断（区分部分注入与全量停注），其余有效 `research-defaults.json` 字段仍正常保留注入。
- **Method Editor「以内置为底 + 只改差异」（D4）**：更新 [method-interview SKILL.md](../../../packages/deep-research-pack/presets/method-editor/skills/method-interview/SKILL.md)、[method-editor.patch.yml](../../../packages/deep-research-pack/presets/method-editor.patch.yml) 与 [coach-prompts.ts](../../../packages/deep-research-pack/src/client/method-library/coach-prompts.ts)，区分「从零创建（逐格引导、不可编造）」与「基于内置参考调整（认可预填底稿、仅问要改的格，仅禁止零实质修改仅改名克隆）」，并同步更新包 README 与 [roles.md](../../../docs/contracts/roles.md)。

## Alternatives considered

- **把口头回读直接塞进 `ask_user_question.question`**：会稳定触发 `plan-card` 200 字硬门禁；放到同轮 Lead 正文上方 `≤6` 行保持卡片紧凑且避免新增交互控件（沿用 [hitl-feedback-protocol 否决边界](../../rejected/feature/2026-10-06-hitl-feedback-protocol.md)）。
- **仅为 A1 补充文档禁忌而不建 Lead 窄工具 + R1 守卫**：通用 `write`/`edit` 依然会破坏四字段结构或双默认标记；复用 `mutateMethodLibrary` 拆分双模式既保持主对话零填表体验，又消除了双轨不对称。
- **完全放开工作区根目录任意 `method-library.md` 写入或只查 `sessionCwdOf`**：`working_directory` `cd` 到子目录后会立即产生 `../method-library.md` 逃逸与 `drt_<slug>/method-library.md` 误杀漏洞，必须在 `session.header.cwd`（根）与 `workingDir`（解析基准）间显式解耦。

## Consequences

- Lead 根会话独占 `lead_method_library_{save,set_default,remove}`，研究队友（`scout` / `analyst` / `critic` / worker）与 subagent 会话物理隔离（`requireAuthorizedSession` 与 DSH preset scope 双重把守），Lead 用 `write`/`edit`/`apply_patch` 裸改根 `method-library.md` 稳定触发 `[guard:method-library-tool-only]`。
- 方法库双路径统一由 [method-library-tool-defaults.spec.ts](../../../tests/pack/contract/method-library-tool-defaults.spec.ts)、[method-library-tool-hmr.spec.ts](../../../tests/pack/contract/method-library-tool-hmr.spec.ts)、[export-shape.spec.ts](../../../tests/pack/contract/export-shape.spec.ts)、[export-shape.vendor.spec.ts](../../../tests/vendor/export-shape.vendor.spec.ts)、[loader-composition.vendor.spec.ts](../../../tests/vendor/loader-composition.vendor.spec.ts)、[guards-effect.spec.ts](../../../tests/pack/guards/guards-effect.spec.ts)、[defaults-effect.spec.ts](../../../tests/pack/defaults/defaults-effect.spec.ts)、[research-brief-contract.spec.ts](../../../tests/pack/contract/research-brief-contract.spec.ts)、[client-pure-logic.spec.ts](../../../tests/cockpit/shared/client-pure-logic.spec.ts) 以及真包/真挂/回放套件（`method-library-tool.e2e.ts`、`preset.e2e.ts` `③b`、`snapshot-replay.entry.ts`、`client-load.entry.ts`、`l4-lite.e2e.ts`、`pack.e2e.ts`、`release.entry.ts --install-only`）共同钉死；真 LLM 全流程（口头约束→回读→确认→写 `library`）留待带 Key 会话用户业务验收。
