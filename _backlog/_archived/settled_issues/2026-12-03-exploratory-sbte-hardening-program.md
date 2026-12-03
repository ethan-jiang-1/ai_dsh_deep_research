---
status: 已结
opened: 2026-12-03
---

# 推敲：并行 SBTM 探索性测试（EXP-001..074）全量修复与类级加固总卡

> 立卡：2026-12-03 ｜ 状态：已结（2026-12-03） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [批 Note](../../../notes/implemented/bug-fix/2026-12-03-exploratory-sbte-class-hardening.md)
> 口径：依据 [_backlog/README](../../README.md)（「当场修掉的不建单张 bug 卡」）与 [bug-to-fix](../../methods/bug-to-fix.md) §2 批处理模式，以一张程序总卡登记 2 轮 × 7 条 SBTM charter（`C-A` 至 `C-G`）检出并当场修复的 74 项缺陷（43 P1 + 31 P2，`EXP-001..074`）全量台账、Wave 分簇与回归测试路由，不额外制造 74 张模板薄卡；ID 沿用测试标题里的 `EXP-001..074`，避免污染既有的 `BUG-nnn` 守卫台账编号闭集。

**问题与期望结果：** 围绕高改动率子系统与 [tests/INDEX.generated.md](../../../tests/INDEX.generated.md) 覆盖薄弱面开展无 LLM Key 的并行探索测试后，共捕获并动态复现 74 项此前未建档缺陷。根因高度集中在八类共性结构缝隙：CLI 参数解析分叉、`null`/空输入零值假健康、`existsSync`/词法路径绕过符号链接与大小写边界、ad-hoc Markdown 围栏/注释开关与正则截断、BOM/零宽控制字符导致的等价书写分判、门禁空前提/回退免审假绿、通道/进程/锁资源生命周期泄漏与状态覆盖、以及跨面模板/preset/前端控件协议漂移。期望结果：按根因聚为五波修复、补齐最低可观层守卫测试并重录衍生快照/账本，全部门禁与真入口复验全绿后双边留痕归档。

**结论：** Wave 1–5 共 74 项已全部落码修复并经定向先红后绿回归、`pnpm verify`、`pnpm test`（1979 spec + 340 checks）、`pnpm typecheck`、`pnpm lint`、`pnpm test:vendor`、`gates.e2e`、`cold-start.entry`、`preset.e2e`（`DSH_SMOKE_REAL=1`）及 `snapshot-replay.entry`（A/B 两层）全绿收口；跨面决定理由与替代方案进 [批 Note](../../../notes/implemented/bug-fix/2026-12-03-exploratory-sbte-class-hardening.md)。

**下一步：** 无（卡已结）。

---

## 一、五波根因修复总览

| Wave | 覆盖范围 | 共享根因与结构性收敛点 | 对应编号 |
|---|---|---|---|
| **Wave 1** | CLI 参数正本 + `null`/空值校验 + 退出路径资源回收 | `cli-entry.mjs` 补 `--flag=value`/空值/缺值 fail-loud，`cliArgsOf` 下沉消费；`host-health` 禁 `Number(null)=0`；`run-lock` 单 `rmdirSync` 原子接管；`web-harness`/`cdp-driver`/`cold-start`/`release.entry` 收紧异常退出进程组与临时锁清理 | EXP-007/011/015/016/055/056/057/058/059/060/061/064/065/066/067 |
| **Wave 2** | 路径边界与符号链接防逃逸 | `policy.ts` / `defaults/context.ts` / `startup/settings.ts` / `clean-room-policy.mjs` / `replay-{scene,workspace}` / `artifact-freshness` / `path-hygiene` / `artifact-content` / `evidence-card` 统一 `realpathSync` + `lstatSync` + `path` 分段边界；macOS 大小写与 `write-boundary`（`-c core.quotepath=false` + `git mv` 双向）收口 | EXP-001/002/008/018/019/021/026/027/035/054/062/068/069/070 |
| **Wave 3** | Markdown 围栏/注释/编码等价与正则精准化 | 统一接入 [markdown-mask.ts](../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts) 与 `linesOf`/`stripBom`/`frontmatter.mjs`；修 BOM/引号 `#` 截断/`U+2060` 零宽字符/多反引号 span/`\|` 转义管道/子串误掩 | EXP-004/005/020/024/025/032/033/034/043/044/045/046/048/049/050/051/052/072/073 |
| **Wave 4** | 门禁 fail-closed + 通道状态机与回放屏蔽 | `deliveryGate` / `review-contract` / `findings-core` / `verdict-audit-core` / `schema-scan-core` / `strategy-core` / `replay-network-offline` / `test-placement` / `change-scope-route` / `silent-zone-core` / `resume-kickoff` / `hitl-card-driver` 补强反证与空前提红灯 | EXP-003/006/009/010/012/013/014/017/040/041/042/047/053/063 |
| **Wave 5** | 驾驶舱异步竞态 / UI / cross-surface 契约对齐 | `useConfigFeed`/`useStatusFeed`/`useGraphFeed`/`useOperationQueue`/`session-stream-store`/`ResearchFinalTab`/`StudioInspectorPane`/`useEvidencePreview`/`FinalToolbar`/`ClaimsAuditView`/`FinalFollowupFooter`/`health.ts`/`protocol-fold.ts` 与 `critic.patch.yml`（v2 `counts`）对齐 | EXP-022/023/028/029/030/031/036/037/038/039/071/074 |

---

## 二、74 项探索缺陷全量台账（EXP-001..074）

| ID | 级别 | 症状与根因 | 主要修复文件 | 回归守卫 / 证据位置 | 状态 |
|---|---|---|---|---|---|
| EXP-001 | P1 | `git diff --cached` 缺 `-c core.quotepath=false`，非 ASCII 路径逃逸写边界与配对门 | `tools/hooks/write-boundary-check.mjs`, `checks/verify/gates/f-repo.mjs` | `tools/test/pre-commit-scope.mjs`, `checks/verify/gates/f-repo.mjs` | 已修 |
| EXP-002 | P1 | `write-boundary` 只查新路径，允许 `git mv` 将冻结 Note 移出 `notes/archived/` | `checks/lib/harness/write-boundary.mjs` | [write-boundary.test.mjs](../../../tests/checks/harness/write-boundary.test.mjs) | 已修 |
| EXP-003 | P1 | `change-scope-route` 漏 `note-owner`/`note-seal` 与 `tests/pack/scripts/*.spec.mjs` 路由 | `checks/lib/harness/change-scope-route.mjs` | [change-scope-route.test.mjs](../../../tests/checks/harness/change-scope-route.test.mjs) | 已修 |
| EXP-004 | P1 | `doc-surface` / `a-docs` / `c-notes` 用 `startsWith('\`\`\`')` 开关导致整篇误掩或漏 `~~~` | `checks/lib/repo/doc-surface.mjs`, `checks/verify/gates/{a-docs,c-notes}.mjs` | [doc-surface-shapes.test.mjs](../../../tests/checks/shared/doc-surface-shapes.test.mjs) | 已修 |
| EXP-005 | P1 | `note-owner` 解析围栏内示例链接且未查目标存在性 | `checks/verify/gates/c-notes.mjs` | `checks/smoke/gates.e2e.mjs` (`--gate=note-owner`) | 已修 |
| EXP-006 | P1 | `replay-network-offline.cjs` 被字符串端口 `'80'` 或 `{ path: '' }` 绕过 | `checks/lib/harness/replay-network-offline.cjs` | [replay-network-offline.spec.mjs](../../../tests/run/harness/replay-network-offline.spec.mjs) | 已修 |
| EXP-007 | P1 | `cliArgsOf` 静默丢弃 `--flag=value` 且 `error: null` | `checks/lib/shared/cli-entry.mjs` | [gate-cli-args.spec.mjs](../../../tests/run/gates/gate-cli-args.spec.mjs) | 已修 |
| EXP-008 | P2 | `replay-{scene,workspace}` 接受符号链接 `workspace.expected/` 并把坏链静默折成 `null` | `checks/lib/harness/{replay-scene,replay-workspace}.mjs` | [replay-scene.spec.mjs](../../../tests/run/harness/replay-scene.spec.mjs) | 已修 |
| EXP-009 | P2 | `test-placement` 放行未知 `tests/<domain>/` 下的 `-helpers.<ext>` 支撑文件 | `checks/lib/repo/test-placement.mjs` | [test-placement.test.mjs](../../../tests/checks/repo/test-placement.test.mjs) | 已修 |
| EXP-010 | P1 | `hitl-answer --custom` 在单选卡上触发 `intentReconcile` 假红且 provenance 丢文本 | `tools/channel/hitl-answer.mjs`, `checks/lib/channel/ask-drive.mjs`, `checks/lib/shared/hitl-provenance.mjs` | [ask-drive.spec.mjs](../../../tests/run/channel/ask-drive.spec.mjs), [hitl-provenance.spec.mjs](../../../tests/run/channel/hitl-provenance.spec.mjs) | 已修 |
| EXP-011 | P1 | 空/裸 `--custom` 与 `--pick --dry-run` 绕过 `deliveryAnswerGuard`；裸 `--session` 崩溃 | `tools/channel/hitl-answer.mjs`, `checks/lib/channel/ask-drive.mjs` | [ask-drive.spec.mjs](../../../tests/run/channel/ask-drive.spec.mjs), [hitl-provenance.spec.mjs](../../../tests/run/channel/hitl-provenance.spec.mjs) | 已修 |
| EXP-012 | P1 | `resume-kickoff` 把提过「定稿」的 HITL1 计划卡误认成 HITL2 伪造批准记录 | `checks/lib/channel/{resume-kickoff,ask-drive}.mjs` | [resume-kickoff.spec.mjs](../../../tests/run/channel/resume-kickoff.spec.mjs), [ask-drive.spec.mjs](../../../tests/run/channel/ask-drive.spec.mjs) | 已修 |
| EXP-013 | P1 | `hitl-card-driver` 阻断无 radiogroup 纯文本卡的 `click-advance` 与 `click-submit` | `checks/lib/channel/hitl-card-driver.mjs` | [ask-drive.spec.mjs](../../../tests/run/channel/ask-drive.spec.mjs) | 已修 |
| EXP-014 | P2 | `scanWitnessLogs` 同目录同时存在 `session.v4.jsonl` 与 `session.v3.jsonl` 时重复计数 | `checks/lib/shared/node-gate-session-gates.mjs`, `checks/lib/gates/silent-zone-core.mjs` | [node-gate-witness.spec.mjs](../../../tests/run/gates/node-gate-witness.spec.mjs) | 已修 |
| EXP-015 | P1 | `run-driver` 忽略 `--profile=`/`--port=`，且异常 URL 抛 `ERR_INVALID_URL`；`auditSilentZone` 默认读日志缺 `.jsonl` | `tools/channel/run-driver.mjs`, `checks/lib/gates/silent-zone-core.mjs` | [silent-zone-core.spec.mjs](../../../tests/run/gates/silent-zone-core.spec.mjs), `tools/channel/run-driver.mjs` | 已修 |
| EXP-016 | P2 | `run-e2e` 对 `--port abc` / `--instance` / `--prompt=x` 缺校验 | `tools/channel/run-e2e.mjs`, `checks/lib/channel/run-e2e.mjs` | [run-e2e.spec.mjs](../../../tests/run/channel/run-e2e.spec.mjs) | 已修 |
| EXP-017 | P2 | `resumeKickoff` 在尾行截断的 `.jsonl` 上假绿放行；`shouldProvisionCredentials` 误放行空 `refs: {}` | `checks/lib/channel/{resume-kickoff,run-e2e}.mjs` | [resume-kickoff.spec.mjs](../../../tests/run/channel/resume-kickoff.spec.mjs), [run-e2e.spec.mjs](../../../tests/run/channel/run-e2e.spec.mjs) | 已修 |
| EXP-018 | P1 | 工作区内 symlink 目标或父路径绕过 `critic-readonly` 与 `method-editor-readonly` | `packages/deep-research-pack/src/guards/policy.ts` | [guards-effect.spec.mjs](../../../tests/pack/guards/guards-effect.spec.mjs) | 已修 |
| EXP-019 | P1 | macOS 大小写路径变体（`DRT_DEMO/EVIDENCE/`）绕过只读与交付前守卫 | `packages/deep-research-pack/src/guards/policy.ts`, `src/lib/run/final-target.ts` | [guards-effect.spec.mjs](../../../tests/pack/guards/guards-effect.spec.mjs) | 已修 |
| EXP-020 | P1 | `runTypeFromQuestionText` 漏加粗标签 `- **研究类型**: comparison` 且全文扫 `quick_factual` 豁免 | `packages/deep-research-pack/src/lib/review/review-readiness.ts` | [guards-effect.spec.mjs](../../../tests/pack/guards/guards-effect.spec.mjs) | 已修 |
| EXP-021 | P2 | 工作区路径含 `content/templates/` 祖先时误免除 `drt_*` 写守卫 | `packages/deep-research-pack/src/guards/policy.ts` | [guards-effect.spec.mjs](../../../tests/pack/guards/guards-effect.spec.mjs) | 已修 |
| EXP-022 | P1 | `runHealthOf` 在已恢复 `llm/retry` 的正常完成回合仍报 `stalled: true` | `packages/deep-research-pack/src/lib/run/health.ts` | [health.spec.mjs](../../../tests/cockpit/lib/run/health.spec.mjs) | 已修 |
| EXP-023 | P1 | `runHealthOf` 持久化与实时快照悬空判据分叉，且 `tool/result` 漏读 `data.error` | `packages/deep-research-pack/src/lib/run/health.ts` | [health.spec.mjs](../../../tests/cockpit/lib/run/health.spec.mjs) | 已修 |
| EXP-024 | P1 | `method-library.md` 含 UTF-8 BOM 时写入定位失败导致重复条目写坏文件 | `packages/deep-research-pack/src/lib/method-library/method-library-write.ts` | [method-library-write.spec.mjs](../../../tests/cockpit/lib/method-library/method-library-write.spec.mjs) | 已修 |
| EXP-025 | P2 | `method_library_upsert` 对连续空格字段先写盘再因折叠差异报回读校验失败 | `packages/deep-research-pack/src/method-library-tool.ts` | [method-library-tool-defaults.spec.mjs](../../../tests/pack/contract/method-library-tool-defaults.spec.mjs) | 已修 |
| EXP-026 | P2 | `defaults/context.ts` 读取指向工作区外的软链 `research-defaults.json` 进系统提示 | `packages/deep-research-pack/src/defaults/context.ts` | [defaults-effect.spec.mjs](../../../tests/pack/defaults/defaults-effect.spec.mjs) | 已修 |
| EXP-027 | P2 | `workspaceProblem` 仅词法比对 `dshHome`/`home`/`packRoot`，可被软链穿透 | `packages/deep-research-pack/src/startup/settings.ts` | [startup.spec.mjs](../../../tests/pack/startup/startup.spec.mjs) | 已修 |
| EXP-028 | P1 | `useConfigFeed` 旧中止 `send()` 的 `finally` 覆盖同会话新 `send()` 的 `sending` | `packages/deep-research-pack/src/client/research-config/useConfigFeed.ts` | [config-feed-poll.spec.mjs](../../../tests/cockpit/client/research-config/config-feed-poll.spec.mjs) | 已修 |
| EXP-029 | P1 | `useStatusFeed` 切会话未重置 `wasObservingRef`，对未观察会话误弹状态页 | `packages/deep-research-pack/src/client/research-status/useStatusFeed.ts` | [status-feed-behavior.spec.mjs](../../../tests/cockpit/client/research-status/status-feed-behavior.spec.mjs) | 已修 |
| EXP-030 | P2 | 三大 Feed Hook 切会话首帧拿新 `sid` 打开旧 `slug` | `useStatusFeed.ts`, `useGraphFeed.ts`, `useConfigFeed.ts` | [status-feed-behavior.spec.mjs](../../../tests/cockpit/client/research-status/status-feed-behavior.spec.mjs), [graph-feed-behavior.spec.mjs](../../../tests/cockpit/client/research-graph/graph-feed-behavior.spec.mjs), [config-feed-poll.spec.mjs](../../../tests/cockpit/client/research-config/config-feed-poll.spec.mjs) | 已修 |
| EXP-031 | P1 | Studio 检查器与证据预览拒绝裸 `e1.md` 证据引用 | `ResearchFinalTab.tsx`, `StudioInspectorPane.tsx`, `useEvidencePreview.ts` | [final-studio-sub.spec.mjs](../../../tests/cockpit/client/research-final/final-studio-sub.spec.mjs) | 已修 |
| EXP-032 | P1 | `evidence-matrix` 忽略 `*`/`+` 列表、大写 `Lenses:` 与 HTML 注释 | `packages/deep-research-pack/src/lib/run/evidence-matrix.ts` | [evidence-matrix.spec.mjs](../../../tests/cockpit/lib/run/evidence-matrix.spec.mjs) | 已修 |
| EXP-033 | P1 | `stripInlineComment` 截断引号 URL 内 `#` 且缺 frontmatter 卡计为 `validCards` | `packages/deep-research-pack/src/lib/run/evidence-matrix.ts` | [evidence-matrix.spec.mjs](../../../tests/cockpit/lib/run/evidence-matrix.spec.mjs) | 已修 |
| EXP-034 | P2 | `citation-linkify` 被多反引号含单反引号跨度及外链括号破坏产生嵌套链接 | `packages/deep-research-pack/src/lib/run/citation-linkify.ts` | [citation-linkify.spec.mjs](../../../tests/cockpit/lib/run/citation-linkify.spec.mjs) | 已修 |
| EXP-035 | P2 | `parseEvidenceAddress` 误拒 `foo..bar.md` 而 `isEvidenceCardName` 放行 `../x.md` | `packages/deep-research-pack/src/lib/run/{evidence-card,artifact-content}.ts` | [evidence-card.spec.mjs](../../../tests/cockpit/lib/run/evidence-card.spec.mjs), [artifact-content.spec.mjs](../../../tests/cockpit/lib/run/artifact-content.spec.mjs) | 已修 |
| EXP-036 | P1 | `session-stream-store` 上游报错丢未读队列帧，仅 event 帧无法唤醒后加入订阅者 | `packages/deep-research-pack/src/client/session-stream-store.ts` | [session-stream-store.spec.mjs](../../../tests/cockpit/client/session-stream-store.spec.mjs) | 已修 |
| EXP-037 | P2 | `FinalToolbar` 在 `view='draft'` 时 `SegmentedControl` 全项失焦失选 | `packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx` | [final-studio-sub.spec.mjs](../../../tests/cockpit/client/research-final/final-studio-sub.spec.mjs) | 已修 |
| EXP-038 | P2 | `decodeProtocol` 对对象形态 `deviations` 与 `method.adjustments` 丢弃成 `[]` | `packages/deep-research-pack/src/lib/run/protocol-fold.ts` | [protocol-fold.spec.mjs](../../../tests/cockpit/lib/run/protocol-fold.spec.mjs) | 已修 |
| EXP-039 | P2 | `ClaimsAuditView` 与 `FinalFollowupFooter` 在重复 ID/引用/优先项时触发 React key 冲突 | `ClaimsAuditView.tsx`, `FinalFollowupFooter.tsx` | [final-studio-sub.spec.mjs](../../../tests/cockpit/client/research-final/final-studio-sub.spec.mjs) | 已修 |
| EXP-040 | P1 | `deliveryGate` 见 `review.md` 含「升级/未决项」即豁免 `readiness: FAIL` 或坏 JSON | `checks/lib/gates/node-gate-delivery-gate.mjs` | [node-gate-delivery.spec.mjs](../../../tests/run/gates/node-gate-delivery.spec.mjs) | 已修 |
| EXP-041 | P1 | `coverageIssues` 在缺必需 lens 列或零 lens 列时静默放行 | `checks/lib/gates/review-contract.mjs` | [review-contract.spec.mjs](../../../tests/run/gates/review-contract.spec.mjs) | 已修 |
| EXP-042 | P1 | `topicsGate` 放行非法 `scope_role` 与无法解析的 `lenses` 声明 | `checks/lib/gates/findings-core.mjs` | [topics-contract.spec.mjs](../../../tests/run/gates/topics-contract.spec.mjs) | 已修 |
| EXP-043 | P1 | `verdict-audit-core` `stripZws` 漏 `U+2060` 导致真实 `drt_*` 束 `not-verbatim` 假红 | `checks/lib/gates/verdict-audit-core.mjs` | [verdict-audit.spec.mjs](../../../tests/run/gates/verdict-audit.spec.mjs) | 已修 |
| EXP-044 | P1 | `evidence-audit-core` 死代码分支、spaced JSONL 失配、漏 `[来源：]` 与 sha256 大小写分判 | `checks/lib/gates/evidence-audit-core.mjs` | [evidence-audit.spec.mjs](../../../tests/run/gates/evidence-audit.spec.mjs) | 已修 |
| EXP-045 | P2 | `extractCoverageTable` 误扫注释/围栏假表，且损毁 `\|` 转义管道与装饰列头 | `checks/lib/gates/review-contract.mjs` | [review-contract.spec.mjs](../../../tests/run/gates/review-contract.spec.mjs) | 已修 |
| EXP-046 | P2 | `plan-gate` 误扫注释/围栏 `## 剩余工作` 且放行多余数据列 | `checks/lib/gates/plan-gate.mjs` | [plan-gate.spec.mjs](../../../tests/run/gates/plan-gate.spec.mjs) | 已修 |
| EXP-047 | P2 | `verdict-audit-core` 对空 `final/v1.md` 只发 WARN 不判 `claim-not-in-final` 红 | `checks/lib/gates/verdict-audit-core.mjs` | [verdict-audit.spec.mjs](../../../tests/run/gates/verdict-audit.spec.mjs) | 已修 |
| EXP-048 | P2 | `findings-core` 对反引号/加粗 lens id 与 `topics.md` 分裂分歧 | `checks/lib/gates/findings-core.mjs` | [findings-contract.spec.mjs](../../../tests/run/gates/findings-contract.spec.mjs) | 已修 |
| EXP-049 | P2 | `protocol-audit` 未对 `protocol.json` / `claims.json` 剥 BOM 导致阈值降级 WARN | `checks/run-gates/protocol-audit.mjs` | [protocol-core.spec.mjs](../../../tests/run/gates/protocol-core.spec.mjs) | 已修 |
| EXP-050 | P2 | `first-attempt` guard 归因跨会话串扰且 basename 子串误伤 | `checks/lib/analyze/first-attempt.mjs` | [first-attempt.spec.mjs](../../../tests/run/analyze/first-attempt.spec.mjs) | 已修 |
| EXP-051 | P2 | `run-trajectory-core` `batchLike` 将描述含 `claim` 的并行 Wave 误报漂移 | `checks/lib/analyze/run-trajectory-core.mjs` | [run-trajectory.spec.mjs](../../../tests/run/analyze/run-trajectory.spec.mjs) | 已修 |
| EXP-052 | P2 | `unconsumedEvidence` 子串匹配使 `t1-a.md` 掩盖未消费的 `a.md` | `checks/lib/analyze/unconsumed-evidence.mjs` | [unconsumed-evidence.spec.mjs](../../../tests/run/analyze/unconsumed-evidence.spec.mjs) | 已修 |
| EXP-053 | P2 | `schema-scan-core` 放行空 `final.md` 与 `PASS \| FAIL` 模板；`strategy-core` 漏大写 `Team` | `checks/lib/gates/{schema-scan-core,strategy-core}.mjs` | [schema-scan.spec.mjs](../../../tests/run/gates/schema-scan.spec.mjs), [strategy-core.spec.mjs](../../../tests/run/gates/strategy-core.spec.mjs) | 已修 |
| EXP-054 | P1 | `portableBundlePath` 在 `drt_<slug>/` 前缀下放行 `..` 目录穿越 | `checks/lib/shared/path-hygiene.mjs` | [path-hygiene.spec.mjs](../../../tests/run/gates/path-hygiene.spec.mjs) | 已修 |
| EXP-055 | P1 | `acquireRunLock` 陈旧接管 `rmSync` + `renameSync` 存在 TOCTOU 双写竞态 | `checks/lib/harness/run-lock.mjs` | [run-lock.spec.mjs](../../../tests/run/harness/run-lock.spec.mjs) | 已修 |
| EXP-056 | P1 | `bootWeb` / `waitForWebBanner` 超时泄漏脱离进程且未捕获子进程 `error` | `checks/lib/shared/{web-harness,web-banner}.mjs` | [boot-timer.test.mjs](../../../tests/checks/shared/boot-timer.test.mjs) | 已修 |
| EXP-057 | P1 | `launchCdpBrowser` 失败泄漏 Chrome/临时目录，将空 `DevToolsActivePort` 当 `0` 且忽略预算 | `checks/lib/shared/cdp-driver.mjs` | [port-reclaim.spec.mjs](../../../tests/run/harness/port-reclaim.spec.mjs), [boot-timer.test.mjs](../../../tests/checks/shared/boot-timer.test.mjs) | 已修 |
| EXP-058 | P1 | `reclaimPort` / `listenersOn` 将非法端口（`0`/`NaN`/`-1`）误报自由/已释放；`release.entry` `try` 内退出泄锁 | `checks/lib/harness/port-reclaim.mjs`, `checks/smoke/release.entry.mjs` | [port-reclaim.spec.mjs](../../../tests/run/harness/port-reclaim.spec.mjs) | 已修 |
| EXP-059 | P1 | `classifyHostHealth` 将 `null` / 空指标 coerce 为 `0` 误判健康（`Number(null)=0`） | `checks/lib/harness/host-health.mjs` | [host-health.spec.mjs](../../../tests/run/harness/host-health.spec.mjs) | 已修 |
| EXP-060 | P1 | `release.entry` tarball 缺失/竞争路径与 `run-lock` 未接统一互斥造成锁泄漏 | `checks/smoke/release.entry.mjs` | [port-reclaim.spec.mjs](../../../tests/run/harness/port-reclaim.spec.mjs) | 已修 |
| EXP-061 | P1 | `cold-start.entry` `fail()` 在 `try` 内调 `process.exit(1)` 跳过 `finally` 清理 | `checks/smoke/cold-start.entry.mjs` | [port-reclaim.spec.mjs](../../../tests/run/harness/port-reclaim.spec.mjs) | 已修 |
| EXP-062 | P1 | `runtime-clean` 对 `--older-than=""` 折成 `0` 天立即误删；CDP 端口与启动超时边界收口 | `tools/clean/runtime-clean.mjs`, `checks/lib/shared/cdp-driver.mjs` | [port-reclaim.spec.mjs](../../../tests/run/harness/port-reclaim.spec.mjs) | 已修 |
| EXP-063 | P1 | `artifact-freshness` 用 `statSync` 跟随软链并在 `ELOOP` 中断源码遍历 | `checks/lib/shared/artifact-freshness.mjs` | [artifact-freshness.test.mjs](../../../tests/checks/shared/artifact-freshness.test.mjs) | 已修 |
| EXP-064 | P1 | `secret-scan` 遇 `evidence/` 子目录 `EISDIR` 崩溃且漏 `sk-proj-`/`sk-ant-` | `checks/lib/shared/secret-scan.mjs` | [secret-scan.spec.mjs](../../../tests/run/shared/secret-scan.spec.mjs) | 已修 |
| EXP-065 | P2 | `doctor` / `credentials-status` 将 `#` 行内注释充当有效密钥，并放行空 `workspace` 与 `../` 崩溃 | `packages/deep-research-pack/scripts/{doctor.mjs,lib/credentials-status.mjs,lib/doctor-core.mjs}` | [credentials-status.spec.mjs](../../../tests/pack/scripts/credentials-status.spec.mjs), [doctor-core.spec.mjs](../../../tests/pack/scripts/doctor-core.spec.mjs) | 已修 |
| EXP-066 | P2 | `workspaceRoot` 对缺失/空 `--workspace=` 回退 `cwd` 且伪造 `source: 'flag'` | `checks/lib/shared/workspace-root.mjs` | [workspace-root.spec.mjs](../../../tests/run/shared/workspace-root.spec.mjs) | 已修 |
| EXP-067 | P2 | `export-handoff` / `market` 未优先拦截 `--help` 与未知选项直接写盘打包 | `tools/release/{export-handoff,market}.mjs` | [port-reclaim.spec.mjs](../../../tests/run/harness/port-reclaim.spec.mjs) | 已修 |
| EXP-068 | P2 | `repoLeaksOf` 在 `root` 经符号链接访问时漏检仓内依赖泄漏 | `checks/lib/harness/clean-room-policy.mjs` | [clean-room-policy.test.mjs](../../../tests/checks/harness/clean-room-policy.test.mjs) | 已修 |
| EXP-069 | P2 | `findHomePaths` 漏扫反引号、`file:///` URI 与 `KEY=/home/...` 赋值中的宿主路径 | `checks/lib/shared/path-hygiene.mjs` | [path-hygiene.spec.mjs](../../../tests/run/gates/path-hygiene.spec.mjs) | 已修 |
| EXP-070 | P2 | `loadChromium` / `sortVersionsDesc` 对 Playwright/Chromium 版本号按字典序反转（`1.9.0 > 1.63.0`） | `checks/lib/harness/{playwright,browser-cache}.mjs` | [browser-cache.spec.mjs](../../../tests/run/harness/browser-cache.spec.mjs), [port-reclaim.spec.mjs](../../../tests/run/harness/port-reclaim.spec.mjs) | 已修 |
| EXP-071 | P1 | `critic.patch.yml` 仍指导生成 `readiness.json` `version=1`，与校验门 `version=2` + `counts` 冲突（已重录 `research-face/critic` 快照） | `packages/deep-research-pack/presets/critic.patch.yml`, `snapshots/replay/research-face/` | [readiness-declaration.spec.mjs](../../../tests/run/gates/readiness-declaration.spec.mjs) | 已修 |
| EXP-072 | P1 | 证据卡 YAML frontmatter 行内 `#` 注释被 `evidence-matrix` 接受却在 `frontmatter.mjs` 破坏三门解析 | `checks/lib/shared/frontmatter.mjs`, `packages/deep-research-pack/src/lib/run/evidence-matrix.ts` | [evidence-audit.spec.mjs](../../../tests/run/gates/evidence-audit.spec.mjs) | 已修 |
| EXP-073 | P1 | `review-contract` 拒收不带前导 `—` 的内联 `gap：<reason>`，与手册/技能口径冲突 | `checks/lib/gates/review-contract.mjs` | [review-contract.spec.mjs](../../../tests/run/gates/review-contract.spec.mjs) | 已修 |
| EXP-074 | P1 | `useOperationQueue` 在异步预检窗口缺前锁，双击保存取消在途任务并锁死队列，取消误发陈旧写 | `packages/deep-research-pack/src/client/method-library/useOperationQueue.ts` | [method-library-queue.spec.mjs](../../../tests/cockpit/client/method-library/method-library-queue.spec.mjs) | 已修 |

> 注：探索清单初稿中 `EXP-058..066` 个别子序号在并波落测时重排对齐，上表以 `tests/` 实际落盘守卫名称与编号为唯一准绳。

---

## 三、验收标准与未证边界

### 验收标准

1. `EXP-001..074` 对应类级根因已在源模块收口，所有新增/加宽守卫在最低可观层先红后绿并并入 `pnpm test` 与 `pnpm verify`。
2. `critic.patch.yml` 修订后已执行 `pnpm build`、重录导出 `snapshots/replay/research-face/critic/system-prompt.expected.txt` 与 `_dist/`，并通过 keyless A/B 回放、孤立真安装 `preset.e2e` 与 `cold-start.entry`。
3. 所有非代码/文档类留痕满足 `note-tree`、`note-format`、`note-owner`、`note-graduation-rewrite`、`backlog-liveness`、`doc-paths`、`md-links`、`host-paths`。

### 未证边界（NOT-RUN ≠ pass）

- `snapshot-replay.entry` layer C（真模型 live 录制回放）与全量真模型长跑研究 run 归 **L4 实流面**，不在本批 keyless 闭合范围内。
- `client-load.entry` 全量浏览器负载压测与离线/升级全矩阵未在本轮单独触发。
- `pnpm release:check` 因仓库既有 tag 停在 `0.3.9`（指向基准提交，落后于当前工作区修复集合）按预期失败——留待正式发版递增版本号打 tag 时再验。

---

## 关闭条件

五波修复全数绿灯验收 + 本总卡归档登记 + [批 Note](../../../notes/implemented/bug-fix/2026-12-03-exploratory-sbte-class-hardening.md) 同变更落地且经 `pnpm verify && pnpm test` 验证通过。
