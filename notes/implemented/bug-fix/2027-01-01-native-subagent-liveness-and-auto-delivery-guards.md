# Agent Note: 原生 worker 活性、HITL 首答与自动交付闸的接线修复

Status: implemented

## Problem

DSH 0.4 删 workflow 后，Lead 的正常路径是派原生 `research-worker` 后先结束自己的回合；`watch-run` 仍只用 `turnOpen` 判 RUNNING，于是活跃 worker 被当 TIMEOUT，`run-e2e` 真发「继续」污染在飞 run。界面侧栏/顶栏也有同一缺失，但那属于需要产品口径的 C1 UI 传播，不在本批。

同时，`hitl-answer` 自持一份预览弹窗关闭循环，只认 `Continue / 我知道了 / Got it`，不认 0.4 中文「继续」；它又只固定等 6 秒就扫会话行，慢页面会把「未就绪」误报成 `not-in-scope`。自动交付侧，`run-e2e --auto-hitl2` 在 `runGates` 返回后不检查结果，`hitl-answer` 的交付闸也只看 readiness/final 绑定，门红仍可自动定稿；而门序列先 node-gate 后 evidence-audit、且不写 audit.md，让干净证据链先假红。完整 node-gate 在 HITL2 前本就有 ②/③/④/A/C 的预期未到段，不能要求此刻全绿。

## Decision

- **C1 watcher：** `checks/lib/shared/run-state.ts` 新增纯判据 `watchWindowOutcomeOf`；顺序保持 HITL → settled → unreadable → running → timeout，其中 RUNNING = `turnOpen || liveSubagents.length > 0` 且 `health.stalled !== true`。`probes/analyze/watch-run.ts` 消费该判据；`runStateOf` 仍是唯一事实源，`runSettled` 已包含活跃子代理。
- **C2 首答：** `hitl-answer` 改用共享 `dismissPreviewNotice`，删除私有弹窗循环；`dismissPreviewNotice` 只在含标题的 dialog/mask 内找关闭钮，不退回页面级同名按钮；`web-ui-nav` 新增 `waitForSessionRow`（行键谓词轮询，不用固定 sleep 猜）与 `anySessionRowVisible`；失败诊断增加 `pageReady`/`not-ready`，区分页面未就绪与会话不在范围。`sidebarMissVerdict` 的闭集加 `not-ready`；`NavLocator` 增 `locator` 以支持 dialog 内按钮，`snapshot-replay` 的 `LocatorLike` 同步。
- **C4 自动交付闸：** `checks/lib/channel/run-e2e.ts` 新增 `runGateSpecsOf`（交付后固定 `evidence-audit --write` → `node-gate` → `silent-zone-audit`）、`preHitl2GateSpecsOf`（拍板前 evidence/silent-zone）、`preHitl2GateBlockers`（node-gate ①/L/F/T/P/R，RED/UNATTESTED 阻断）、`gatesGreenOf`（零门/跳过/无 bundle 不绿）与 `answerDeliveryAfterPreGates`（可注入 answer 回调；红门/跳过/无 bundle 不调用）。`run-e2e` 在自动 HITL2 前只判拍板前可判定门 + `reviewContractIssues`；任一红/未跑、无绑定 bundle 或显式 `--no-gates` 都停为 `needsHuman`，不调用 `hitl-answer`。手动 HITL2 不受影响；`run-accept` 仍是独立的操作侧验收；完整 node-gate 仍在交付后跑。
- 文档：`docs/guides/run-ops.md` 同步 RUNNING 定义、拍板前/拍板后门集、自动 HITL2 前置与 `--no-gates` 的未跑收口；probe 头注/索引同步。

## Alternatives considered

- **新建全量 `RunActivity` 投影**：方向正确，但本批只修 watcher；C1 UI 传播与全量投影需要产品口径，留在研究题 B 组。
- **只补「继续」标签 / 加长固定 sleep**：保留两份弹窗 owner，且慢页面仍假红；否决。
- **只改文档/操作顺序**：不阻止自动路径在门红时继续；本轮真实 run 已证明断层；否决。
- **把 `review_submit_readiness` 的覆盖表校验前移**：需要把纯 parser 从 checks 收进 pack 的 review 领域，属跨层重构；本批不扩权，留给 C4 后续决定。
- **要求完整 node-gate 在 HITL2 前全绿**：门②/③/④/A/C 必然未到段，会让 `--auto-hitl2` 永不工作；本批改为拍板前可判定子集 + 交付后完整门。
- **`--no-gates` 继续允许自动定稿**：与“门红/未跑硬停”冲突；本批明确只供手动代答，且门未跑按未通过收口（exit 1）。

## Consequences

- 正常等 worker 的 run 不再被误唤醒；`run-e2e` 在门红时停在 HITL2，不再自动定稿；`audit.md` 在 node-gate 前生成，门 A 不再因顺序假红。
- 本批**没有**修：C1 UI 侧栏/顶栏的「未完成 · 点此继续」；C4 覆盖表前置拒绝与 delivered/accepted UI 分层；C3 图谱映射；C5 生命周期词表；C6 启动预算。这些仍在 [研究题](../../../_backlog/_archived/research/post-040-live-ui-audit/README.md) 的 B/C 组，未因本批关闭而视为解决。
- 变更面是 tools/probes/checks/docs/tests，未改 pack 产品代码或 vendor；`run-e2e` 自动 HITL2 会更早停（红门时），这是预期安全行为。

## Verification

- **C1 red/green：** `pnpm exec vitest run tests/run/shared/run-state.spec.ts` 在 helper 前 1 failed（`watchWindowOutcomeOf is not a function`），实现后 35/35 passed。真实前缀重放（seq ≤ 204）`STATE: RUNNING`，不再 TIMEOUT。
- **C2：** `web-ui-nav.spec.ts` 13/13、`ask-drive.spec.ts` 66/66（合 79）；四文件合计 127/127。真浏览器探针 `c2-wait-probe.ts` 返回 `notice=absent,row=true`；`preview-scope-probe.ts` 返回 `result=dismissed,pageClicked=false,dialogClicked=true`。
- **C4：** `run-e2e.spec.ts` 13/13 passed；真实交付 bundle 的门顺序日志为 `evidence-audit=0 → node-gate=1 → silent-zone=1`，node-gate 只剩覆盖表红，audit.md 已在场。
- **静态：** `pnpm typecheck` exit 0；`pnpm verify` 全绿；`DR_TEST_WORKERS=4 pnpm test` **384 files / 3581 tests passed**；`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（0 clones）均 exit 0。
- **双轴审查：** Spec 轴首轮抓出 C2 共享关闭器页面级同名按钮误点、诊断只看首行、C4 无 bundle 测试缺口；Standards 轴首轮抓出 `--no-gates` 收口假绿、auto helper 浅包装、门文档不一致、重复谓词/类型签名。均已修复；第二轮仅剩 C4 日志把 UNATTESTED 写成 RED（已改为实际状态）与 Note 测试数字（本节已更新）。

## Related

- 实施卡：[C1 watcher](../../../_backlog/_archived/settled_issues/2027-01-01-c1-native-subagent-liveness.md) · [C2 HITL 首答](../../../_backlog/_archived/settled_issues/2027-01-01-c2-hitl-answer-first-answer.md) · [C4/F14 自动交付闸](../../../_backlog/_archived/settled_issues/2027-01-01-c4-auto-hitl2-gate-hard-stop.md)
- 研究题：[post-040-live-ui-audit](../../../_backlog/_archived/research/post-040-live-ui-audit/README.md)
- 操作合同：[run-ops.md](../../../docs/guides/run-ops.md) · [data-model.md](../../../docs/contracts/data-model.md)
