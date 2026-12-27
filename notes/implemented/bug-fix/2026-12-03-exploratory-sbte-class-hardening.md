# Agent Note: 并行 SBTM 探索测试暴露的八类跨面失效模式收口（EXP-001..074）

Status: implemented

## Problem

在针对近期高 churn 目录与测试盲区开展的 2 轮 × 7 条并行探索测试中，74 项此前未被已有回归捕获的真实缺陷（`EXP-001..074`）集中在同一批反复出现的结构断点上：

1. **CLI 与配置解析双形态漂移**：`cliArgsOf` 等脚本只认空格分隔而不认 `--flag=value`，导致 `--profile=`、`--port=`、`--workspace=` 被悄悄忽略或跌回当前工作目录/默认 home；
2. **`null` / 空串被 `Number(...)` 折算成合法零值**：系统可用内存 `null`、`DevToolsActivePort` 空串、`--older-than=""` 被强转成 `0`，把「指标未知 / 端口损坏 / 缺参」误判成「健康 0.00 / 立即清理」；
3. **仅靠词法前缀与 `existsSync` 检查边界**：软链、目录环（`ELOOP`）、macOS 大小写路径以及未加 `-c core.quotepath=false` 的 `git diff` 输出同时穿透了包内运行时守卫（`critic-readonly`、`method-editor-readonly`）、启动目录保护、写边界检查与 `replay-scene` 夹具校验；
4. **自写围栏开关与无编码/格式字符归一的文本解析**：手写 `startsWith('```')` 开关、缺引号意识的 `#` 注释剥离、`U+2060` WORD JOINER 遗漏、UTF-8 BOM 未剥、以及子串 basename 匹配造成整篇误掩、URL 截断和真 `drt_*` 束误报；
5. **门禁与回放的「空前提假绿」与外网逃逸**：缺必需列/坏 JSON 被关键词命中或 `WARN` 豁免，通道驱动阻塞零 radio 纯文本题面，离线闸漏掉字符串端口与空 `{ path }` 对象；
6. **并发接管竞态与异常退出泄漏**：陈旧锁 `rmSync` + `renameSync` 存在 TOCTOU 窗口，入口 `try` 块内调用 `process.exit()` 绕过 `finally` 导致子进程与锁目录残留；
7. **前端会话切换与异步取消覆盖状态**：旧中止请求的 `finally` 清除新请求 `sending`、切换会话首帧混用新 `sid` 与旧 `slug`、预检期无锁导致双击并发与 React key 冲突；
8. **指令面（preset/模板/手册）与运行校验面契约分叉**：`critic.patch.yml` 教模型产出已淘汰的 `readiness.json` `version=1`，`review-contract` 拒收手册与技能明确示例的内联 `gap：<reason>`。

这些问题单点修补会在相邻文件复发，需要把跨面规则落回单一正本并配最低可观层反证。

## Decision

按八条跨面合同统一收敛受影响模块（详目与逐项映射见 总归档卡（`_backlog/_archived/settled_issues/2026-12-03-exploratory-sbte-hardening-program.md`））：

1. **CLI 入口统一接收空格与 `=` 两种形态且缺值/空值 fail-loud**：
   - [cli-entry.mjs](../../../checks/lib/shared/cli-entry.ts) 的 `cliArgsOf` 统一拆解 `--flag=value` 与 `--flag value`，把缺值、空串（如 `--workspace=`）及错误位置参数结构化报错（退出码 2）；
   - `run-driver.mjs`、`hitl-answer.mjs`、`run-e2e.mjs`、`runtime-clean.mjs`、`export-handoff.mjs` 与 `market.mjs` 在执行任何副作用之前先校验 `--help`、未知参数与整型端口/天数，并把 `workspaceRoot` 缺失来源与显式 `flag` 区分开。
   - 本决定局部更新并扩展了 [2026-11-24 CLI 解析 Note](./2026-11-24-gate-cli-parsing-and-session-local-state.md) 中关于「`cliArgsOf` 暂不识别 `--flag=value`」的旧现状陈述。
2. **「未知 / 空输入」不得经 `Number()` 折算成 `0`**：
   - [host-health.mjs](../../../checks/lib/harness/host-health.ts) 对 `null` / 空指标显式按 `unknown` 判不健康；[cdp-driver.mjs](../../../checks/lib/shared/cdp-driver.ts) 仅接受正整数 `DevToolsActivePort` 并严格消费 `bootTimeoutMs`；[port-reclaim.mjs](../../../checks/lib/harness/port-reclaim.ts) 拒绝 `<= 0` 或非整数端口；
   - [credentials-status.ts](../../../packages/deep-research-pack/src/doctor/credentials-status.ts) 剥除 YAML/`.env` 行尾 `#` 注释且禁止空 `refs: {}` 通过预置检查；[doctor-core.ts](../../../packages/deep-research-pack/src/doctor/doctor-core.ts) 对异常相对路径与空 `workspace` 字段明确告警而非崩溃或静默跳过。
3. **工作区边界与 Git/缓存索引必须经过符号链接、大小写与原始路径解析**：
   - [policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts)、[defaults/context.ts](../../../packages/deep-research-pack/src/defaults/context.ts)、[startup/settings.ts](../../../packages/deep-research-pack/src/startup/settings.ts)、[clean-room-policy.mjs](../../../checks/lib/harness/clean-room-policy.ts) 与 [path-hygiene.mjs](../../../checks/lib/shared/path-hygiene.ts) 统一在比较前做真实路径（`realpathSync`）解析与分段归一，macOS 不区分大小写目录前缀（`DRT_*`/`EVIDENCE`）、`content/templates/` 祖先路径及 `drt_x/..` 穿越均不再绕过守卫；
   - [artifact-freshness.mjs](../../../checks/lib/shared/artifact-freshness.ts) 与 [replay-scene.mjs](../../../checks/lib/harness/replay-scene.ts) / [replay-workspace.mjs](../../../checks/lib/harness/replay-workspace.ts) 改用 `lstatSync` 拒绝或跳过符号链接，防止 `ELOOP` 中断遍历或静默忽略损坏夹具；
   - [write-boundary.mjs](../../../checks/lib/harness/write-boundary.ts) 同时核对重命名原路径（拦截 `git mv` 移出冻结归档 Note），[write-boundary-check.mjs](../../../tools/hooks/write-boundary-check.ts) 与 `f-repo.mjs` 使用 `git -c core.quotepath=false` 消除八进制转义导致的非 ASCII 路径逃逸。
4. **Markdown 围栏、注释、编码与命名匹配收敛到共享原语**：
   - [doc-surface.mjs](../../../checks/lib/repo/doc-surface.ts)、`a-docs.mjs`、`c-notes.mjs`、[plan-gate.mjs](../../../checks/lib/gates/plan-gate.ts) 与 [review-contract.mjs](../../../checks/lib/gates/review-contract.ts) 统一经由 `scanMarkdownFences` / `maskFencedCode` / HTML 注释剥离处理块级语法（含 `~~~` 与行首内联反引号 span），[note-format / note-owner](../../../checks/verify/gates/c-notes.ts) 不再受代码块内示例链接干扰；
   - [evidence-matrix.ts](../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts) 与 [frontmatter.mjs](../../../checks/lib/shared/frontmatter.ts) 对齐引号内 `#` 保护与行内 YAML 注释语义；[citation-linkify.ts](../../../packages/deep-research-pack/src/lib/run/citation-linkify.ts) 保留多反引号与外链作用域；[verdict-audit-core.mjs](../../../checks/lib/gates/verdict-audit-core.ts) 将 `U+2060` 等 `\p{Cf}` 纳入 `stripZws`；`protocol-audit.mjs` 与 [method-library-write.ts](../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts) 统一在解析前剥 UTF-8 BOM；
   - [first-attempt.mjs](../../../checks/lib/analyze/first-attempt.ts)、[unconsumed-evidence.mjs](../../../checks/lib/analyze/unconsumed-evidence.ts) 与 [run-trajectory-core.mjs](../../../checks/lib/analyze/run-trajectory-core.ts) 改为会话隔离加精确路径/词边界匹配。
5. **所有交付与审计门禁对「前提缺失 / 坏数据」坚持 fail-closed**：
   - [node-gate-delivery-gate.mjs](../../../checks/lib/gates/node-gate-delivery-gate.ts) 不再因散文出现「升级/未决项」豁免 `readiness: FAIL` 或损坏 JSON；[review-contract.mjs](../../../checks/lib/gates/review-contract.ts) 与 [findings-core.mjs](../../../checks/lib/gates/findings-core.ts) 强制缺必需 lens 列、非法 `scope_role`、不可解析 `lenses` 列表判红；[verdict-audit-core.mjs](../../../checks/lib/gates/verdict-audit-core.ts) 与 [schema-scan-core.mjs](../../../checks/lib/gates/schema-scan-core.ts) 对空终稿与占位模板判红；
   - [replay-network-offline.cjs](../../../checks/lib/harness/replay-network-offline.cjs) 补齐字符串端口与空 `path` 拦截；[test-placement.mjs](../../../checks/lib/repo/test-placement.ts) 与 [change-scope-route.mjs](../../../checks/lib/harness/change-scope-route.ts) 补齐未知域 `-helpers` 与 `notes/`、`pack scripts/` 路由；[hitl-card-driver.mjs](../../../checks/lib/channel/hitl-card-driver.ts) 与 [resume-kickoff.mjs](../../../checks/lib/channel/resume-kickoff.ts) 正确处理零 radio 卡、HITL1/HITL2 结构化分型与截断 JSONL fail-closed。
6. **并发锁与进程生命周期收尾禁止 TOCTOU 与 `try` 内早退**：
   - [run-lock.mjs](../../../checks/lib/harness/run-lock.ts) 的主锁变更由接管门串行，门残留时不自动回收；本项由[缺陷预防边界 Note](../testing/2026-12-23-defect-prevention-boundaries.md)局部更新，已证范围不等同于所有竞态均被消除；
   - [release.entry.mjs](../../../checks/smoke/release.entry.ts)、[lifecycle.entry.mjs](../../../checks/smoke/lifecycle.entry.ts)、[web-harness.mjs](../../../checks/lib/shared/web-harness.ts)、[web-banner.mjs](../../../checks/lib/shared/web-banner.ts) 与 [cdp-driver.mjs](../../../checks/lib/shared/cdp-driver.ts) 将失败路径收敛至抛错 + `finally` 回收整组进程与临时目录。
7. **客户端异步流、会话切换与操作队列按代次与作用域隔离**：
   - `useConfigFeed.ts`（已于 V5.5 收归 [ResearchHubPanel.tsx](../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx)）、[useStatusFeed.ts](../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts) 与 [useGraphFeed.ts](../../../packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts) 在切换会话时同步复位观察态与 slug 状态，按发送代次保护 `sending` 状态不被已中止请求覆写；
   - [useOperationQueue.ts](../../../packages/deep-research-pack/src/client/method-library/useOperationQueue.ts) 在进入异步 `readLibrary` 前加锁并校验取消世代；[session-stream-store.ts](../../../packages/deep-research-pack/src/client/contract/session-stream-store.ts) 保留报错前的未读入队帧并向新订阅者回放仅有 `event` 的快照；[health.ts](../../../packages/deep-research-pack/src/lib/run/health.ts)、[ResearchFinalTab.tsx](../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx)、[FinalToolbar.tsx](../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx)、[ClaimsAuditView.tsx](../../../packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx) 与 [protocol-fold.ts](../../../packages/deep-research-pack/src/lib/run/protocol-fold.ts) 对齐终局健康清理、裸证据名、草稿选中态与稳定 key。
8. **角色 preset、技能口径与验证门同源一致**：
   - [critic.patch.yml](../../../packages/deep-research-pack/presets/critic.patch.yml) 的 `readiness.json` 处方升级为 `version: 2` + `counts`，[tools/record/research.overlay.yml](../../../tools/record/research.overlay.yml) 与 `snapshots/replay/research-face/critic/system-prompt.expected.txt` 同步重录，[review-contract.mjs](../../../checks/lib/gates/review-contract.ts) 兼容内联 `gap：<reason>`，确保角色指令不再诱发确定性门禁自杀。

## Alternatives considered

- **仅针对 74 个报障位置做局部 `if` 补丁而不抽共享合同**：同一批模式横跨 `checks/lib/`、`tools/` 与 `packages/deep-research-pack/src/`，局部补丁会在下一次增删 CLI flag、卡片字段或门禁壳时继续产生「一个入口改对、另一条路径失真」的分叉。
- **放宽现有门禁而非修正 preset 与跨面分歧（如允许 `version=1` readiness 或容忍空 `final.md` 仅 WARN）**：会把验证 oracle 退化成橡皮图章，违背 [docs/testing.md](../../../docs/testing.md) 的 fail-closed 与唯一结构正本契约。
- **在 `_backlog/bugs/` 为 74 项逐条新建单卡并写 74 份重复 `fix-evidence`**：违反 [_backlog/README](../../../_backlog/README.md)（「当场修掉的不建单张 bug 卡」）与 [bug-to-fix](../../../_backlog/methods/bug-to-fix.md) §2 的批归档准则，在仓库内制造低信噪比模板噪声；改为一张已结总卡索引全量映射 + 本篇批 Note 沉淀跨面规则。
- **对 `host-health`、`release.entry` 与 `cdp-driver` 仅做人工代码走查而不补测试**：虽部分底层操作系统边界属于 `SMOKE_ONLY` 豁免范围，仍尽可能通过依赖注入、`test-surface` 对账与 [port-reclaim.spec.mjs](../../../tests/run/harness/port-reclaim.spec.ts) / [boot-timer.test.mjs](../../../tests/checks/shared/boot-timer.test.ts) / [host-health.spec.mjs](../../../tests/run/harness/host-health.spec.ts) 将回归钉在 L0 毫秒级单元测试面。

## Verification

全部修复完成并在重构建产物（`pnpm build` + `export-dist.mjs` + `overlay` + `replay` 快照导出）之后实测通过：

- `pnpm verify`：**PASS**（全项绿，含结构、包边界、notes、repo、workspace 与 ledger 一致性门禁）。
- `pnpm test`：`test:spec` **1979/1979 PASS**，`test:checks` **340/340 PASS**（0 fail，0 skip）。
- `pnpm typecheck`：两份 `tsconfig` 均 **PASS**（零诊断）。
- `pnpm lint`：**PASS**（0 warnings，0 errors，699 files）。
- `pnpm test:vendor`：**8/8 PASS**。
- `node checks/smoke/gates.e2e.ts --gate=note-owner --gate=note-format --gate=doc-paths`：**PASS**（21 个注入回归样本全红→全绿 + 1 对照组通过）。
- `COLD_START_PORT=3193 node checks/smoke/cold-start.entry.ts`：**GREEN**。
- 孤立 `DSH_DEV_HOME` 下 `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts --port 3192`：**ALL PASS**（5 角色 preset + 2 worker profile）。
- 孤立 `DSH_DEV_HOME` 下 `node checks/smoke/snapshot-replay.entry.ts --read-only --face research-face --layers a,b`：**ALL PASS**（5 场景 A/B 两层全过）。

显式未跑边界（NOT-RUN ≠ pass）：`snapshot-replay.entry` layer C、`client-load.entry` 浏览器压测与全量真模型 L4 长跑 run 未在本批触发；`pnpm release:check` 因仓库既有 tag 尚停在 `0.3.9`（未切版本提交与 tag）按预期 exit 1。

## Related

- 总卡与 74 项映射表：exploratory-sbte-hardening-program（`_backlog/_archived/settled_issues/2026-12-03-exploratory-sbte-hardening-program.md`）
- 前置关联 Note：[gate-cli-parsing-and-session-local-state](./2026-11-24-gate-cli-parsing-and-session-local-state.md) · [encoding-equivalence-and-gate-prerequisites](../../archived/bug-fix/2026-11-24-encoding-equivalence-and-gate-prerequisites.md) · [guard-contract-hardening](../../archived/bug-fix/2026-11-16-guard-contract-hardening.md) · [verification-oracle-hardening](../../archived/testing/2026-11-14-verification-oracle-hardening.md)
- 现行 Owner 与核心守卫：[docs/testing.md](../../../docs/testing.md) · [gate-cli-args.spec.mjs](../../../tests/run/gates/gate-cli-args.spec.ts) · [guards-effect.spec.mjs](../../../tests/pack/guards/guards-effect.spec.ts) · [review-contract.spec.mjs](../../../tests/run/gates/review-contract.spec.ts) · [evidence-matrix.spec.mjs](../../../tests/cockpit/lib/run/evidence-matrix.spec.ts) · [session-stream-store.spec.mjs](../../../tests/cockpit/client/session-stream-store.spec.ts) · [run-lock.spec.mjs](../../../tests/run/harness/run-lock.spec.ts)

## Consequences

- **代价：CLI 选项解析与编码/路径标准化对坏输入不再静默宽容**——空白 `--workspace=`、坏 JSONL 尾行、缺失 lens 列及未清理符号链接会直接阻断并报错；所得是消灭了「输入畸形却产出绿灯结论」的高隐蔽假绿类。
- **代价：修改 `critic.patch.yml` 触发了 `research-face/critic` 快照重录与 `_dist` 重新导出**；所得是模型可见指令与 [review-readiness.ts](../../../packages/deep-research-pack/src/lib/review/review-readiness.ts) 及驾驶舱终局判据对齐在单一 `version: 2` schema。
- **残余边界**：`release.entry`、`lifecycle.entry` 与 `port-reclaim` 的部分重型 OS 进程交互路径仍受 `SMOKE_ONLY` 分层边界约束，由集成烟测与 [port-reclaim.spec.mjs](../../../tests/run/harness/port-reclaim.spec.ts) 中的静态边界契约共同兜底。
