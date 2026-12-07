---
status: 已结
opened: 2026-12-07
---

# 推敲：落地 DSH 0.2.2 开发、测试与观测第二轮「六件套」

> 立卡：2026-12-07 ｜ 状态：已结（2026-12-07） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [2026-12-07-dsh-022-dev-tooling-round2.md](../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-round2.md)（业务验收 owner = Repo Owner）
> 审查：机械门禁与全量实跑冒烟全部通过，语义与验收条款逐条核验完毕。

**问题与期望结果：** 在第一轮 DSH 0.2.2「五件套」与 S1–S4 落地后，第三、四轮探索仍暴露出 24 张 P0/P1 逃逸缺陷（`BUG-703..726`）。复盘全仓 714 张历史逃逸缺陷并与 `vendor/dsh`（`dsh-v0.2.2-rc.5` @ `9c2670d3bc`）逐源对账后，定位出第一轮测试中的 3 处「半落地空壳」（孤立的 `assembled-client-boot`、空心 Host/崩溃回放测试 `host-tool-pipeline`/`crash-recovery-replay`、以及 `client-load` 里 `composer.fill()` 与缩水的活 DOM/拖拽/对比度神谕）、28 个此前误判但实测零 Vitest 直通的 `vendor/dsh` 原生模块、以及试扫本仓源码命中的 120+ 真实隐患（10 处纯 HTTP 局域网 `crypto.randomUUID()` 崩溃点、80 处 CSS 设计系统违例、16 处 `research-graph/` 真漏翻译英文 UI 标签）。本卡旨在按 3 批垂直切片落地精简收敛的第二轮「六件套」，把防线直接落进 `packages/deep-research-pack/`、`tests/`、`checks/`、`probes/`，全过程零 Vitest 迁移、零新增慢冒烟文件、零新增 npm 依赖、严格零改动 `vendor/dsh/`。
**当前情况：** 第二轮只读调研与 714 缺陷取证已定性，见 [dsh-022-dev-tooling-round2](../research/dsh-022-dev-tooling-round2/README.md)（主报告 [第二轮补漏与六件套蓝图](../research/dsh-022-dev-tooling-round2/2026-12-07-round2-gap-audit-and-shortlist.md)、取证附卷 [714 缺陷取证分析](../research/dsh-022-dev-tooling-round2/2026-12-07-escaped-bugs-forensics-714.md)）；28 个上游零 Vitest 模块已在当前 `tsx` 测试装载器下实测验证通过；所有设计权衡与技术边界已由 Repo Owner 拍板明确。
**未决问题：** 无（方案、9 项技术取舍与 3 批实施边界已由 Repo Owner 明确拍板）。
**下一步：** 按 Batch 1 → Batch 2 → Batch 3 自主落地（可配合 `/goal` 连续推进），每批驱动红→绿并完成实跑验证，全部交付后更新文档与生成台账、写入 implemented Note 并在同一次提交归档本卡与研究题。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - [docs/testing.md](../../../docs/testing.md)（L0–L4 五面、质量架构 v2、UI/UX 不变量防线 v3、E2E 雷达与 DSH 原生能力账）与 [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md)（驾驶舱双语与槽位契约）：坚持不迁 Vitest、不引 OTel、不涨 `smoke-cost-budget` 慢冒烟数、不增纯文档 L0 门禁、严格不改 `vendor/dsh/`；Browser 不变量必须在 `client-load` 活 DOM 验证而非退回 CSS 字符串正则假守卫；
  - [notes/rejected/](../../../notes/rejected/AGENTS.md)（含 [floor-gates](../../../notes/rejected/process/2026-09-24-floor-gates.md)、[gate-registry](../../../notes/rejected/process/2026-10-23-gate-registry.md)、[channel-restart-selfheal](../../../notes/rejected/process/2026-10-12-channel-restart-selfheal.md)、[workflow-adoption](../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md)、[browser-use-adoption](../../../notes/rejected/feature/2026-09-30-browser-use-adoption.md)）：不引入新门禁注册表、不自动重启运行中通道、不引入外部浏览器代理与 workflow 引擎；
  - 相关活跃 `notes/implemented/testing/`（[第一轮五件套交付 Note](../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md)、[质量架构 v2](../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md)、[UI/UX 不变量防线 v3](../../../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md)）：本轮直接填充第一轮留下的 3 处空壳，并接续 v2/v3 的真实活 DOM 与编译期契约防线。

## Owner 拍板明细（已决取舍）

1. **纯 HTTP 局域网 `crypto.randomUUID()` 崩溃（10 处 client 调用点）**：在 `packages/deep-research-pack/src/lib/shared/uuid.ts` 实现 15 行零依赖 `mintUuid()`（RFC 9562 v4，基于 `crypto.getRandomValues`，与 `vendor/dsh/packages/util/crypto/src/index.ts` 对齐），配套单测 `tests/cockpit/lib/shared/uuid.spec.mjs`，并将 10 处调用全部替换；在 `.oxlintrc.json` 对 `packages/deep-research-pack/src/client/**/*.{ts,tsx}` 启用 `no-restricted-properties` 封杀 `crypto.randomUUID`——零新增 peer 依赖。
2. **`oxlint typeAware`**：不翻转 `.oxlintrc.json` 的 `typeAware: true`（`oxlint-tsgolint` 未在根 `node_modules` 安装，避免引入 root 依赖与历史噪音）；所需 TypeChecker AST 规则统一放入 `tests/checks/repo/semantic-guardrails.test.mjs`。
3. **结构化守卫/工具错误与 `apply_patch` 防御**：`packages/deep-research-pack/src/guards/index.ts` 利用 `vendor/dsh/packages/core/tools/src/contracts.ts` 原生结构化 `ToolGuardDenial`（`{ reason, info: { name: 'DeepResearchGuardError', code } }`，零 `instanceof` / 零新 peer 依赖），保留 `[guard:...]` 模型可见文本，同时将写路径守卫（`write`/`edit`）对称扩展至 `apply_patch`；`packages/deep-research-pack/src/method-library-tool.ts` 补齐一致的 `[ML_*]` 错误码常量（不把 `@deepseek-ai/dsh-util-error` 加为 pack peer 依赖）。
4. **CSS 设计系统（80 处实扫命中）与 i18n AST（31 处命中）**：使用 `src/client/locales/{zh.ts,en.ts}` 将 `src/client/research-graph/{GraphVersionRail.tsx,NodeCard.tsx}` 中 16 处真实漏翻译英文 UI 标签补齐双语（遵循 `changing-ui-copy`）；显式豁免模型面 prompt 模块 `src/client/method-library/operation-prompts.ts` 与技术标识字面量（`drt_`、`/evidence/`、`drt_/`、`researchRef`、`v`）；清理高信号安全 CSS 违例（为 `999px/50%` 补 `corner-shape: round`、对齐 2 处自定义 `:focus` 至 `--dsw-focus-ring-color`、整理 `:hover` 进 `@media (hover: hover)`），其余有意保留的存量规则若需留存则锁入文件级单调棘轮（只准减不准增），收口在 `tests/cockpit/client/design-system-contracts.spec.mjs`（仅用 `fs.readFileSync` 读取以符合 `pack-mirror.test.mjs` 约束）。
5. **`publint` 接入 `checks/smoke/pack.e2e.mjs`**：通过 `createRequire(join(ROOT, 'vendor/dsh/package.json'))('publint')` 复用已安装的 `vendor/dsh/node_modules/publint`，并用 `vendor/dsh/scripts/publint-browser-format.ts` 的 `isBrowserBundleFormatFalsePositive` 过滤，零新增根依赖。
6. **`clearedProxyEnv()` 代理环境变量对账**：`checks/lib/shared/env.mjs` 由纯 Node `verify.mjs` 直接加载，保持纯 `.mjs` 不直接 import `.ts`；改为在 `tests/run/shared/env-credentials.spec.mjs` 引入 `vendor/dsh/packages/util/http-proxy/src/index.ts` 的 `clearedProxyEnv`，交叉断言 `scrubbedEnv` 100% 清洗上游全部代理变量。
7. **零 Vitest `TestClient` + `webApp` 共存与 `layering` / `pack-mirror` 边界**：槽位对等守卫落入 `tests/vendor/slot-parity.vendor.spec.mjs`；升级 `tests/cockpit/client/assembled-client-boot.spec.mjs` 接入真 `createSidebarRightController` + `createSidebarRightStore`（`ui-sidebar-right`）；验证 `TestClient` + `webApp` + `staticAccessPlugin` + `contextMenuHook` 是否保持 `tests/checks/test-infra/layering.test.mjs` 绿灯（如传递 import 触碰 `layering` 规则，则将该宿主共存套落入 `tests/vendor/assembled-host-coexistence.vendor.spec.mjs` 或仅引无污染子模块）。
8. **Nightly 冒烟预算（`smoke-cost-budget`）**：将已提质扩面的 `stream-fault.e2e.mjs`（4 → 8 行为）与 `fetch-fallback.e2e.mjs`（均为 `cost: "fast"`，~0.4s）从 `dev-only` 升格进 `.github/workflows/nightly.yml`（`deploy` job）与 `checks/smoke/registry.json` 的 `nightly` 集合（`nightly`: `11 → 13 / 13`，`slow`: `11 / 11` 零增量）。
9. **硬性克制边界（Non-goals）**：`vendor/dsh/` 绝对只读；不迁 Vitest；不引 OTel 重依赖；不新增任何慢速 smoke 文件；不增纯文档 L0 verify gate；不留本机绝对路径与越界 `notes/archived/` 直链。

## 方案与取舍

采用三批渐进式垂直切片，直接覆盖 R3/R4 逃逸聚类（C1–C6）及第一轮三处半落地空壳：

- **Batch 1（件 ② 静态哨兵与急症止血 + 件 ③ 浏览器神谕修复与扩面）**：
  - **件 ②A（局域网纯 HTTP `crypto.randomUUID()` 清零）**：新增 `packages/deep-research-pack/src/lib/shared/uuid.ts`（`mintUuid()`）与 `tests/cockpit/lib/shared/uuid.spec.mjs`；替换 `src/client/` 全部 10 处调用（`lead-prompt.ts:16`、`coach-sessions.ts:152`、`MethodLibraryView.tsx:237`、`useOperationQueue.ts:282,361,362`、`useDraftState.ts:174,196,241,258`）；在 `.oxlintrc.json` 对 `src/client/**/*.{ts,tsx}` 禁 `crypto.randomUUID` 并先红后绿验证。
  - **件 ②B（CSS 设计系统守卫 + UI 文案 AST + 修真漏翻）**：在 `src/client/locales/{zh.ts,en.ts}` 为 `GraphVersionRail.tsx` 与 `NodeCard.tsx` 补齐 16 处真实漏翻译 UI 标签；清理 `src/client/**/*.css` 高信号设计系统违例并给剩余存量建只降不升棘轮；新增 `tests/cockpit/client/design-system-contracts.spec.mjs` 复用 `vendor/dsh/packages/client/ui-theme/tests/stylesheet-scan.ts` + `vendor/dsh/scripts/verify-client-ui-i18n.ts`（含合成违例负控，显式豁免 `operation-prompts.ts` 与技术标识）。
  - **件 ②C（4 条语义护栏增量）**：在 `tests/checks/repo/semantic-guardrails.test.mjs` 新增（全部带虚拟程序负控）：① `src/client/**` 禁根绝对 `/api/` 字面量；② 禁顶层值 import 37 个 `optional: true` peers（显式运行态白名单除外）；③ `inputActions.insertText` 咽喉点守卫（仅 `prefill.ts` 可调，防 `BUG-712`）；④ `openFinal`/`openEvidence` 禁直接传裸 `props.sessionId`（防 `BUG-726`）。
  - **件 ③（修复并扩面 Chromium 活 DOM 神谕，零新增慢 smoke 文件）**：升级 `checks/smoke/client-load-resilience.support.mjs`——`auditWindowDragRegions` 改为 5 点采样 + `elementFromPoint` + `containersWithDragRows`（对齐 `apps/web/tests/support.ts:43-75`）；`verifyDropAndRecover` 改用 `writeComposerDraft`（真实键入替换 `fill()`）、追踪 `open` `streamId -> endpoint` 的 `session/follow` `snapshot` `sessionBaselines`、连丢 2 次 `1012` 验证 `readyFrames` + `sessionBaselines` 恢复 + `root.isConnected` + 零导航 + 草稿不丢；导出 `waitAnimationsSettled`。升级 `checks/smoke/client-load-audit.support.mjs` 与 `client-load.entry.mjs`（保持 ≤550 行）——覆盖 `390×844` 移动端侧栏抽屉 `[data-testid="research-sidebar-shell"]` 几何校验（`BUG-720`）、`[data-final-layout]` 与 `[data-sidebar-right-tab]` 命中尺寸（`BUG-723`）、活 DOM `auditLiveDomContrast`（`BUG-724`）、`auditFocusRingReachability`、Research Hub 与 Final 全屏拖拽区（`BUG-725` 类）、冷启动 `/api/*` RPC 数量预算、并以状态/动画等待替代固定 `wait(1_500)`。

- **Batch 2（件 ① 真宿主整壳装配与槽位对等 + 件 ④ 现场诊断四连击）**：
  - **件 ①A（槽位对等自动守卫）**：新增 `tests/vendor/slot-parity.vendor.spec.mjs`，导入 `vendor/dsh/packages/extensions/cordis-client-runner/src/client/slot-catalog.ts` 的 `CLIENT_SLOT_API`，对账 `src/client/keys.ts` 与 `research-sidebar-wiring.ts` 声明的被取代侧栏/品牌槽位及其全部子槽位清单（防 `BUG-721` 类静默漂移），含反证。
  - **件 ①B（填充 `assembled-client-boot` 真宿主共存与真实右栏引擎）**：保留既有 `lib/client.js` 经典脚本与 `node:fs` 负控，接入 `vendor/dsh/packages/client/ui-sidebar-right/src/client/{service,stores}.ts` 的真实 `createSidebarRightController` + `createSidebarRightStore`（验证 `preferNewPane` `split()` `BUG-715` 与 `isFloating` 全屏保护 `BUG-716`），并接入零 Vitest `TestClient` + `webApp`（74 行）+ `remoteDefaultResponses` + `staticAccessPlugin`（`BUG-721`）+ `contextMenuHook`（`BUG-706/718`）。
  - **件 ④（实时诊断四连击）**：
    1. `checks/lib/analyze/live-incident-core.mjs` + `probes/analyze/live-incident.mjs`：控制面端口活跃时探询 `pluginInventory/list` 并摘要 `inactiveEntries`/`brokenPresets`（离线降级 `source: 'unavailable'`，配套 `tests/run/analyze/live-incident-core.spec.mjs` 正反例）；
    2. `checks/smoke/{preset.e2e,lifecycle.entry,cold-start.entry}.mjs`：启动失败时输出结构化 `startup-*.log` 尾部诊断；`preset.e2e.mjs` 在 `DSH_SMOKE_REAL=1` 下增加 `pluginInventory/list` 零 pending/broken 断言与 `dsh --profile web --patch <overlay> --dump-config-schema` 检查；
    3. `probes/analyze/scene-capture.mjs`：支持 `--export-zip` 调用 `GET /api/session.export?sessionId=<id>&includeDescendants=true` 落入抓包目录；
    4. `packages/deep-research-pack/src/guards/index.ts`：当 `--inspector` 激活时可选通过 `ctx.get('inspector')?.publish('deep-research:guard', ...)` 发布守卫命中遥测（日常零开销）。

- **Batch 3（件 ⑤ 实心 Host/崩溃/多代理核心 + 件 ⑥ 发包/配置对等/Nightly 升格 + 归档收口）**：
  - **件 ⑤A（结构化 `ToolGuardDenial.info` + `apply_patch` 守卫 + 方法库错误码）**：`src/guards/index.ts` 返回 `{ reason, info: { name: 'DeepResearchGuardError', code } }` 并覆盖 `apply_patch` 目标路径解析与阻断；`src/method-library-tool.ts` 规范化 `[ML_*]` 错误码。
  - **件 ⑤B（填平两处 Host/崩溃空壳 + 无 Key Team 编排 + 大规模实产对读）**：
    - 升级 `tests/pack/contract/host-tool-pipeline.spec.mjs`：Test ③ 挂载本包真实 Host 插件（`content` / `defaults` / `guards` / `method-library-tool` / `session-title-fallback`）跑 `expectPrefixExtension` + `deepFreeze` + 注册序置换稳定性 + V4 `tool/result` `error.info.code` 持久化 + `apply_patch` Critic 只读拦截 + `fetch-fallback` 契约；
    - 升级 `tests/run/harness/crash-recovery-replay.spec.mjs`：接入真实 `researchRun` 投影 + `run-state.mjs` + `silent-zone-core.mjs`，并新增 220+ 行多轮现实产大包（`verdicts-r1/r2`、`claims.json`、`protocol.json`、`findings.md`、`final/v2.md`）生产→消费跨面联动（`node-gate-core` / `verdict-audit-core` / `protocol-audit-core` 与 cockpit 折层同包互验，`BUG-385/436/437/463 [P0]` 类）；
    - 新增 `tests/pack/contract/subagent-team-orchestration.spec.mjs`：复用 `mountScriptedProvider` + `MockAdapter` 覆盖 Lead→Scout/Analyst/Critic 路由、深度上限、`mode: 'external'`、中途取消、子代理守卫拦截与 `redactSessionSnapshotIds` 脱敏验证；
    - 升级 `checks/smoke/snapshot-replay.entry.mjs` 对使用 `installLlmReplay` 句柄的场景强制断言 `assertConsumed()`。
  - **件 ⑥（发包、`release`、配置平面隔离、代理对齐、`stream-fault` 扩容与 Nightly 升格）**：
    - `checks/smoke/pack.e2e.mjs`：通过 `vendor/dsh` 的 `publint` + `isBrowserBundleFormatFalsePositive` 校验打包产物，并校验 `lib/types/**/*.d.ts` `NodeNext` 显式扩展名导入；
    - `checks/smoke/release.entry.mjs`：校验安装后 profile `node_modules` 零指向仓根的越界 symlink；
    - `tests/vendor/bundle-composition.vendor.spec.mjs`：增补 `!!js` 标签 `vm.Script` 语法校验与 host-vs-preset `row.id` 平面隔离检查；
    - `tests/run/shared/env-credentials.spec.mjs`：引入 `clearedProxyEnv` 与 `scrubbedEnv` 100% 对齐校验；
    - `checks/smoke/stream-fault.e2e.mjs`：从 4 种扩展到 8 种故障行为（补 `partial_disconnect`、`stream_eof`、`context_overflow`、`max_tokens`）；
    - `.github/workflows/nightly.yml` + `checks/smoke/registry.json`：将 `stream-fault.e2e.mjs` 与 `fetch-fallback.e2e.mjs`（均为 `fast`）升格入 Nightly。
  - **收口与同变更归档**：更新 `docs/testing.md`、`docs/guides/probe-playbook.md`、`checks/README.md`，刷新 `render-test-index.mjs`、`record-asset-ledger.mjs`、`pnpm docs:gen`（及按需 `record-type-closure.mjs`），写就 `notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-round2.md` 并于同一次提交归档本卡与研究题。

## 切片台账

| 批次 | 内容 | 状态 | 证据 / 锚点 |
|---|---|---|---|
| Batch 0 | 立卡显性化 + 研究题定性（`已定性`） | 已落 | `930afc30`（本卡 + `_backlog/research/dsh-022-dev-tooling-round2/README.md`） |
| Batch 1 | 件 ②（`mintUuid` 除 LAN 雷 + CSS/i18n AST + 4 条语义哨兵）+ 件 ③（修并扩 Chromium 活 DOM / 拖拽 / 断连 / RPC 预算神谕） | 已落 | `b517d381`（`mintUuid` 消零 10 处 LAN 雷 oxlint 10→0；`research-graph` 16 处双语化；13 处 `round`+2 处 `focus-visible` 修复 + `design-system-contracts.spec`；`semantic-guardrails` +4 条 AST；真 Chromium `client-load --seed` 当场抓出并修复 `<Tag tone="success\|warning">` 活 DOM 对比度缺陷 `2.28 -> >=3.0` 并全绿） |
| Batch 2 | 件 ①（`slot-parity` + 真 `TestClient`/`webApp`/真右栏共存）+ 件 ④（`pluginInventory/list` / `--export-zip` / `startup-*.log` 尾部 / `--dump-config-schema` / guard inspector） | 已落 | `slot-parity.vendor.spec`（`CLIENT_SLOT_API` + `ui-sidebar` 8 子槽位与 `sidebar.panel.icon` 工厂 100% 对等）；`assembled-client-boot.spec` 接入真 `createSidebarRightController`/`createSidebarRightStore`（`BUG-715`/`716`）与全量 49 插件 `TestClient`+`webApp` 共存/`reload`/`staticAccessPlugin`/`contextMenuHook`；`live-incident` `pluginInventory/list`、`readLatestStartupLogTail`、`scene-capture --export-zip`、`guards` `ctx.inspector` 遥测，以及真跑 `DSH_SMOKE_REAL=1 preset.e2e`（含 `pluginInventory/list` 与 `--dump-config-schema`）全部全绿 |
| Batch 3 | 件 ⑤（结构化 `ToolGuardDenial.info` / 填平 Host & Crash 空壳 / 无 Key Team 编排 / 220+ 行大包同产同读）+ 件 ⑥（`publint` / `assertInstalledTree` / `!!js` & 平面隔离 / 代理对齐 / 8 种 `stream-fault` + Nightly 升格）+ 文档 / Note / 归档收口 | 已落 | `9fc387cf`（`guards/` 结构化 `DeepResearchGuardError` 与 `apply_patch` 防御 + `method-library-tool` `[ML_*]`；`host-tool-pipeline` 真实插件装配与 `fetchWithFallback`、`subagent-team-orchestration` 无 Key 多代理调度与 `redactSessionSnapshotIds`、`bundle-scale-cross-check` 220+ 行多轮双面核验与静默区红例；`snapshot-replay` `--layers a` `A·settlements`；`pack.e2e` `publint` + `NodeNext` `.d.ts`、`release.entry` `assertInstalledTree`、`bundle-composition` `!!js` 与平面隔离、`env-credentials` `clearedProxyEnv`、`stream-fault` 8/8 + `fetch-fallback` 4/4 入 Nightly；`build` / `typecheck` / `lint` / `typecheck:tests` / `test:vendor` / `verify` / `docs:check` / `test`（`spec` 2294 + `checks` 361）与 `pack` / `stream-fault` / `fetch-fallback` / `release`（含安装域 `preset.e2e`）/ `snapshot-replay`（`a,b`）/ `client-load --seed` 实跑全绿） |

## 判据形状

- 权威事实：`vendor/dsh` 编译期与源码正本（`CLIENT_SLOT_API`、`stylesheet-scan.ts`、`verify-client-ui-i18n.ts`、`ui-sidebar-right` 引擎、`TestClient`+`webApp`、`tools/contracts.ts` `ToolGuardDenial`、`mountScriptedProvider`+`MockAdapter`、`clearedProxyEnv`、`publint`、`pluginInventory/list`、`--dump-config-schema`）+ Chromium 活 DOM 实测与 WebSocket 帧日志。
- 读取方：`pnpm test`（`tests/run|cockpit|pack|contracts/`）、`pnpm test:vendor`、`pnpm lint`、`checks/smoke/{client-load,preset,pack,release,stream-fault,snapshot-replay}.*`、`probes/analyze/{live-incident,scene-capture}.mjs`。
- 坏输入：客户端出现 `crypto.randomUUID` / 根绝对 `/api/` / 未豁免硬编码 UI 文案 / 裸 `insertText` / 裸 `props.sessionId` / 可选 peer 顶层值 `import` / CSS 设计系统新增违例 / 上游槽位缺失 / 多栏去重失效 / WS 连断丢草稿 / 活 DOM 低对比或小触控热区 / 孤儿插件与未消费 replay 脚本 / `publint` 错包 → **一律报红**。
- 旧形态：删除 `tests/cockpit/client/assembled-client-boot.spec.mjs` 中的假 `sidebarRight` stub、清理 `tests/pack/contract/host-tool-pipeline.spec.mjs` Test ③ 仅跑玩具工具的空壳与 `checks/smoke/client-load-resilience.support.mjs` 里对 Lexical 失效的 `composer.fill()`，不保留新旧双轨。
- 反证：每条新增测试、AST 守卫、linter 规则与浏览器神谕在合入前执行真实或合成回归注入看红→还原看绿，并记录进对应测试注释与毕业 Note。

## 验收标准

1. **Batch 1**：
   - `packages/deep-research-pack/src/client/` 的 `crypto.randomUUID()` 为 0，`.oxlintrc.json` 对 client 禁 `crypto.randomUUID` 实证红→绿，`tests/cockpit/lib/shared/uuid.spec.mjs` 验证安全上下文无关 v4 UUID 生成；
   - `GraphVersionRail.tsx` 与 `NodeCard.tsx` 的 16 处真实漏翻译 UI 标签完成 `zh`/`en` 双语化；`tests/cockpit/client/design-system-contracts.spec.mjs` 驱动 CSS 设计系统契约与 UI 文案 AST 守卫全绿且含负控；
   - `tests/checks/repo/semantic-guardrails.test.mjs` 4 条新 AST 守卫全绿且每条带虚拟程序负控；
   - `checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home` 实跑 Chromium 全绿（含 `390×844` 抽屉、5 点拖拽区、活 DOM 对比度、焦点环可达、`writeComposerDraft` + 2 次 WS `1012` + `sessionBaselines`、冷启动 RPC 预算）。
2. **Batch 2**：
   - `tests/vendor/slot-parity.vendor.spec.mjs` 验证本包全部槽位与 `ui-sidebar` 被取代子槽位 100% 对齐上游 `CLIENT_SLOT_API`；
   - `tests/cockpit/client/assembled-client-boot.spec.mjs`（及必要时的 `tests/vendor/assembled-host-coexistence.vendor.spec.mjs`）以真实 `ui-sidebar-right` + `TestClient` + `webApp`（74 行）+ `staticAccessPlugin` 验证真宿主共存零冲突；
   - `live-incident` `pluginInventory/list` 探询、`scene-capture --export-zip`、`preset.e2e`（`DSH_SMOKE_REAL=1`）`pluginInventory` + `--dump-config-schema`、`guard` 可选 inspector 遥测全部有单元测试或真跑证据。
3. **Batch 3**：
   - `src/guards/index.ts` 输出结构化 `ToolGuardDenial.info` 并覆盖 `apply_patch`；`src/method-library-tool.ts` 错误具备一致 `[ML_*]` 错误码；
   - `host-tool-pipeline.spec.mjs`（挂载真实包插件 + `fetch-fallback`）、`crash-recovery-replay.spec.mjs`（真 `researchRun` + `run-state` + 220+ 行现实大包同产同读）、`subagent-team-orchestration.spec.mjs`（无 Key 多代理调度与脱敏）、`snapshot-replay.entry.mjs` `assertConsumed()` 全绿；
   - `pack.e2e.mjs`（`publint` + `.d.ts` `NodeNext`）、`release.entry.mjs`（`assertInstalledTree`）、`bundle-composition.vendor.spec.mjs`（`!!js` + 平面隔离）、`env-credentials.spec.mjs`（`clearedProxyEnv`）、`stream-fault.e2e.mjs`（8 行为）、Nightly 升格（`smoke-cost-budget` / `smoke-registry` / `ci-jobs` / `ci-workflow-oracle`）全绿；
   - 门禁基线 `pnpm build && pnpm typecheck && pnpm lint && pnpm test && pnpm test:vendor && pnpm verify && pnpm typecheck:tests` 零错零警告，且真实 Chromium / `pack` / `stream-fault` / `fetch-fallback` / `preset` 冒烟实跑全绿。

## 关闭条件

全部 3 批验收标准与真跑冒烟全部通过，关联文档（`docs/testing.md` / `docs/guides/probe-playbook.md` / `checks/README.md`）与全部生成台账/索引刷新完毕，写入并挂链 `notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-round2.md`（届时转 live link），并在同一次变更中用 `git mv` 将本卡迁入 `_backlog/_archived/settled_issues/`、将研究目录迁入 `_backlog/_archived/research/`、更新四处索引且保留 `vendor/dsh/` 绝对零改动。
