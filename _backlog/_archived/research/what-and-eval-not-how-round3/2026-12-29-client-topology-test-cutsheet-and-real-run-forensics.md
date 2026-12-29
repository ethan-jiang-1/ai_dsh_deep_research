---
topic: 客户端拓扑、测试重构全量切割清单、真实 run 分类统计与 Eval/工具链瘦身蓝图
intent: 把 Wave B3/C/D 所需的代码拓扑约束、26+2+6 源码正则测试处置表、4 大叠层测试簇零流失整合案、4 场真实 run Bucket A/B 账本与 48 题 Eval 逐题缺陷固化成零猜测施工图纸
---

# 客户端拓扑、测试切割清单、真实 run 溯源与 Eval/工具链瘦身蓝图

> 取证基线：`HEAD 1bceb60e`。供 Wave B3 / Wave C / Wave D 直接按单施工。

---

## §1 Client Layer-0 Run-Session Store 与 `method-library-reducer` 图纸（Wave B3）

### 1.1 合法导入约束（零违规前提）
- **`client-domain-graph.ts`**：Layer 0（`contract/`、`locales/`、`locales.ts`）可互引及引 `../../lib/**`，**禁引 Layer 1 `<domain>/` 与 Layer 2 `apply.ts`**；Layer 1 禁互引兄弟域；Layer 2（`apply.ts`/`index.ts`）为唯一跨域装配层；`src/client/` 禁符号链接。
- **`faces.json` + `tsconfig.client.json`**：`shared → shared`、`host ↛ client`、`client ↛ host`；`src/lib/` 根禁平铺 `.ts`。
- **配套守卫**：`scoped.effect` 必返 disposer（`client-effect-return`）；`localStorage` 仅限 `apply.ts`；`src/client/**`（除 `locales/`）禁 CJK 字面量；禁绕 `artifact-read.ts` 直调 `view.read()`；`tests/cockpit/shared/` 须保留 `>=2` 份各引 `>=2` 个客户端域的测试（`pack-mirror.test.ts:62`）。

### 1.2 共享 Run-Session Store（收口 5 条 Lead 订阅环 + 删 `ResearchHeaderPill` 110 行重复扫描）
- **落点**：`src/client/contract/run-session-store.ts`（Layer 0）+ `src/client/contract/run-bundle-scan.ts`（从 `research-status/status-scan.ts` 迁入纯扫描与控制文件跟踪）；`apply.ts` 创建实例并经 `scoped.effect(() => () => store.dispose())` 回收；组件保留可选 `runSessionStore?: RunSessionStore`（缺省走共享 `useRunSession` 单例回退，兼容既有单测）。
- **收口对象（5 个并入，1 个保留独立）**：
  - 并入：`useStatusFeed.ts:150`（`scan: 'full'`）、`ResearchStatusTab.tsx:555` `ResearchStatusTitle`（`scan: 'none'`）、`ResearchHeaderPill.tsx:80`（`scan: 'receipt'`，**删除 `L68-188` 约 110 行重复投影与磁盘扫描**）、`ResearchFinalTab.tsx:158`（`scan: 'none'`，支持非挂载会话）、`useGraphFeed.ts:101`（`scan: 'none'` + 3× 2s 退避重试，`plan.md` 轮询留局部）。
  - 保留独立：`useMemberActivity.ts:57`（subagent 地址形制不同、扇出短命流）；`delivery-watch.ts` / `watch-method-mutations.ts`（无单调数组拷贝的活帧触发器）。
- **6 个预解坑位**：① `getSnapshot` 必须返回稳定引用或冻结空态（防 `BUG-1228` 无限渲染）；② 用 `const control = { disposed: false }`（防 `oxlint` 判 `await` 后不可达）；③ `Map<SessionId, Entry>` 按 `journalSubs`/`receiptSubs`/`fullSubs` 引用计数，归零即 abort 清定时器；④ `fullSubs > 0` 时 `receipt` 免费复用扫描结果且Rescan 不闪清旧回执（`BUG-1164`）；⑤ fallback 模式随 `runSource` 引用变化重扫（兼容 `status-feed-behavior.spec.ts:703`）；⑥ 保留 `BUG-045`/`BUG-936` 的 3× 2s 断流重试与手动 `retryJournal`。

### 1.3 `method-library-reducer.ts`（消灭 3 向循环 ref 与 2 处 `exhaustive-deps` 抑制）
- **病灶**：`MethodLibraryView.tsx` + `useDraftState.ts` + `useOperationQueue.ts` 散落 30+ `useState`、26 `useRef`（19 个跨 hook 镜像/回填循环 ref），迫使 `MethodLibraryView.tsx:266`（22 个不稳定 setter）与 `L389`（101 行 `watchCoach`）挂两条 `react-hooks/exhaustive-deps` 抑制。
- **解法**：单纯 reducer `src/client/method-library/method-library-reducer.ts`（判别联合 `OperationPhase = idle | queued | preparing | in-flight | unknown`，`sending`/`operationUnknown` 改为派生值，永不失步）+ 薄 effect runner（仅留 1 个 `stateRef` 供同步 `leaveStatus()` 与 3 个资源 ref 管定时器/AbortController）。因 React `dispatch` 恒稳，**两条抑制 100% 清除**。保留 4 项不变量：同步 `window.confirm` 在 dispatch 前、preflight `token`+`draftKey`（`BUG-930`）、`savedDraft` 引用比较（`BUG-931`）、`settlingKind` 防 `turn-end` 覆盖 `tool-result`（`BUG-595`/`596`）。

---

## §2 26 份脆 `readFileSync(pack/src)` + 2 混杂 + 6 全树静态守卫逐文件切割表

*(保留不动：14 份纯 AST/图/词典/编译守卫，如 `client-domain-graph`、`client-effect-return`、`semantic-guardrails`、`src-lib-faces` 等。)*

### 2.1 26 份脆源码正则/子串测试

| # | 文件与读取行 | 处置 | 落地动作 |
|---:|---|---|---|
| 1 | `tests/contracts/product-invariants.spec.ts:31-39` | 删 | 已被 `startup-effect` + `workspace-boot` + `assembled-client-boot` 行为覆盖 |
| 2 | `tests/contracts/rerun-triage-contract.spec.ts:74-85` | 重写 | 渲染 `ResearchFinalTab`/`ResearchStatusTab` + 断言 `rerunTriageRowsOf` 返回值 |
| 3 | `tests/pack/fetch-fallback/fetch-fallback-credentials.spec.ts:29-33` | 重写 | 直接 import `Config` schema 检 `Config.dict` |
| 4 | `tests/pack/contract/content-injection.spec.ts:31-36` | 删 | 已被 `content-effect.spec.ts:43-58` 真 Cordis `Context` 覆盖 |
| 5 | `tests/pack/contract/cross-surface-matrices.spec.ts:49-51,142-156` | 重写 | `guards-effect` 实跑写工具；bench 挂载断言 6 tool key 与 `MethodLibraryToolCard` zh/en 渲染 |
| 6 | `tests/pack/contract/export-shape.spec.ts:44-64` | 重写 | 真动态 `import` 全部 9 插件半边（含 `client/index.ts`），断具名 `apply`/`inject` 与零 `default` |
| 7 | `tests/pack/guards/guards-effect.spec.ts:2579-2581` | 重写 | 在 harness 注册并实跑 `str_replace_editor`/`multiedit` 写畸形证据卡 |
| 8 | `tests/cockpit/shared/v55-studio-contracts.spec.ts:377-386` | 删 | 已被 `browser-plugin`、`defaults-panel-confirm:581`、`status-feed-behavior:1377` 覆盖（补 portal 断言） |
| 9 | `tests/cockpit/lib/method-library/library-fold.spec.ts:273-279` | 重写 | 直接 import `zh` 词典对象 |
| 10 | `tests/cockpit/lib/method-library/run-source-picker.spec.ts:36-41` | 重写 | 实调 `useRunSourcePicker` 注入 `listDir` 返 `null` 与 `type:'directory'` |
| 11 | `tests/cockpit/lib/workspace/start-card.spec.ts:9-14` | 重写 | 迁入 `client/start-card.spec.ts`，spy `listDir` 断 `'.'` 非 `''` |
| 12 | `tests/cockpit/lib/run/health.spec.ts:88-93` | 重写 | 迁入 `status-feed-behavior.spec.ts` 用 `vi.useFakeTimers()` 推 30s 验 `stalled` 翻转 |
| 13 | `tests/cockpit/lib/run/rerun-triage.spec.ts:35-41` | 删 | `.ts` 纯拷贝模块，L13-34 已验数据结构 |
| 14 | `tests/cockpit/client/browser-plugin.spec.ts:743-759,788-799` | 拆 | CSS token 检查移至 `design-system-contracts.spec.ts`；其余改 runtime 导出 + DOM `<style>` + slot 断言 |
| 15 | `tests/cockpit/client/final-tab-patterns.spec.ts:63-68` | 重写 | `browser-plugin` bench 查 `sidebarRightTabs.get(...)?.patterns` |
| 16 | `tests/cockpit/client/research-commands-shortcuts.spec.ts:861-863` | 重写 | bench 实触发快捷键两次验 `layout.panelInfo` 切换 |
| 17 | `tests/cockpit/client/research-hub-panel.spec.ts:273-288,339-351` | 重写/删 | 实调 `inject().startResearch` 与查 `inject` 数组；L339-351 已被 `product-startup` 与紧邻行为测试覆盖 |
| 18 | `tests/cockpit/client/research-sidebar.spec.ts:1585-1590,1706-1710` | 重写/删 | L1585 实触发 `'sidebar'` vs `'dialog'` modal；L1706 删除（L1711-1759 已派发真实 `WheelEvent`） |
| 19 | `tests/cockpit/client/research-turn.spec.ts:419-420` | 重写 | bench 实传假 `MouseEvent` 调 `openStatus` 验不被当作 `expectedSessionId` |
| 20 | `tests/cockpit/client/v61-final-html.spec.ts:131-133` | 删 | 紧邻 L105-130 已 spy `window.open` 与 `<a download>` click |
| 21 | `tests/cockpit/client/research-final/html-views.spec.ts:11-12` | 重写 | 实调 `htmlViewNamesOf(['报告-v1.html','Report.HTML','notes.md'])` |
| 22 | `tests/cockpit/client/locales/client-locale.spec.ts:19,44-54,75-76` | 重写/删 | bench 切 `zh→en` 与 400px 断标题变化；L52-53 已被 `status-feed-behavior:380-393` 覆盖 |
| 23 | `tests/cockpit/client/research-status/status-feed-behavior.spec.ts:360-365` | 重写 | `browser-plugin` bench 断言 `RESEARCH_TITLE_SLOT` 的 `locale` 与无静态 `labels` |
| 24 | `tests/cockpit/client/method-library/method-library-queue.spec.ts:1084-1110` | 重写 | 行为直测 `BUG-1165`（失效 promise 不覆盖）、`BUG-742`（真 `Escape` keydown）、`BUG-768`（点内置模板） |
| 25 | `tests/cockpit/client/research-graph/state-note.spec.ts:31-38` | 重写 | `graph-feed-behavior.spec.ts` 注入 `fileFaults: { unreadable }` 断 `planState === 'error'` |
| 26 | `tests/run/channel/hitl-signature-contract.spec.ts:9-15` | 重写 | import `askKindOf` 实喂 `lead.patch.yml` 选项串（零读 `pack/src`） |

### 2.2 2 份混杂文件 + 6 份全树静态守卫
- **M1 `cjk-source.test.ts:104-135`**：保留 L1-102 AST；删/重写 L104-135（已被 `locales.spec.ts` 与 `hooks.spec.ts` 覆盖；补 1 条 locale 切换重命名行为测试）。
- **M2 `bundle-composition.vendor.spec.ts:202-203`**：改调 `installContextMeterHideStyles()` 断言 `<style>` textContent。
- **6 份全树守卫**：`artifact-read.spec.ts:94-111` **删**（已被 `semantic-guardrails:441-448` TS TypeChecker 取代）；`credentials-status.spec.ts:139` / `approval-ux.spec.ts` / `data-plane-invariants.spec.ts` / `final-version.spec.ts` **升级为真实 TS AST**；`method-library-selection.spec.ts:15-31` **并入 `design-system-contracts.spec.ts`**；顺带删 `semantic-guardrails.test.ts:1212-1217` 已由行为测试覆盖的 4 条子串匹配。

---

## §3 4 大叠层测试簇零流失整合目标（Wave C 真 Replace-Don't-Layer）

1. **Final Tab 客户端簇**（12 份叠层文件 `4,619 L` → **4 份 `~2,070 L`，`-55%`**）：`final-lifecycle.spec.ts`（~750 L，收 `bundle-state` + `loading-state-machine` + `v60` + `v61` + `html-views` + `tab-patterns`）· `final-studio-views.spec.ts`（~850 L，收 `final-studio-r2` + `sub` + `brief-view` + `toc/citation`）· `final-prefill.spec.ts`（~190 L）· `research-evidence.spec.ts`（~280 L）；2 条错放 `ResearchToolCard` 迁回 `research-status/`，`v55-studio-contracts.spec.ts` 瘦身至 ~620 L（保留跨域契约满足 `pack-mirror`）。
2. **Method Library 簇**（28 文件 / `6,322 L`）：`hooks.spec.ts` 与 `queue.spec.ts` 随 `method-library-reducer` 收敛去重 19×45–70 L 渲染样板；保留高价值 fast-check `method-library-state-machine.spec.ts` 并切到纯 reducer；合并 3 份重复 heading/fold 小文件（`660 L`）与零散小件。
3. **`guards-effect.spec.ts`**（`2,918 L` 代码 → **4 文件 `~2,150 L`，`-26%`**）：拆出共享 harness，按职责分 `guards-access-and-paths` / `guards-delivery-and-hitl` / `guards-post-execute` / `guards-concurrency-and-lifecycle`（零 `stubAs`，零 `readFileSync`）。
4. **`research-sidebar.spec.ts`**（`2,301 L` 代码 → **2 文件 `~1,440 L`，`-31%`**）：顶部 `afterEach(cleanup)` 消掉 30 处 `try/finally` + 25 处 `loadRtl()`，复用 `client-fixture-helpers.ts` 拆出 `sidebar/sidebar-shell-and-wiring.spec.ts`（~620 L）与 `sidebar/sidebar-browser.spec.ts`（~820 L）；错放的 `BUG-772` 迁 `tests/cockpit/shared/`、`BUG-646/664` 迁 `product-startup.spec.ts`。

*(每次增删/改名后跑 `pnpm docs:gen` 同步 `tests/INDEX.generated.md`，核对 `pack-mirror.test.ts` 与 `test-surface.test.ts`。)*

---

## §4 4 场真实 run Critic 发现的 Bucket A/B 账本与 11 工件承重裁决

盘点 `drt_thermo-fisher`、`drt_sh-biopharma-aiagents`、`drt_cn-us-table-tennis`、`drt_industrial-automation-landscape`（外加 `quick_factual` 对照 `drt_dsh-0.3.0-projection-api`）：

| 统计段 | Bucket A（机械记账/跨文件同步） | Bucket B（真实认知/分析/读者失真） | 洞察 |
|---|---:|---:|---|
| Review R1 C+M（30） | `11`（`37%`） | `19`（`63%`） | 机械杂音吃掉逾 1/3 审稿预算 |
| **Review R2 C+M（9，强迫 R3）** | **`4`（`44%`）** | **`5`（`56%`，其中 `4/5` 为 Lead 半成品修复！）** | 根治 Bucket A + pre-R2 `grep` 自检即可消灭多数 R3 循环 |
| Claim-Verdict R1（20/46 `partially_supported`） | `1`（`5%`） | **`19`（`95%`）** | **Claim 独立复核是全产品最高信噪比机制，必须加强** |
| `delivered.json` / `journal.md`（5/5） | **`100%`** | `0%` | 全部 5 场均有伪造 `callId`/schema/倒序时间戳 |

**11 工件承重分层**：
- **核心承重（留并机器强检）**：`question.md`、`topics.md`、`protocol.json`（自动算偏离与字数）、`evidence/*.md`（加 URL 去重防单源伪双源）、`claims.json`+`verdicts-rN.json`、`review.md`+`readiness.json`（剔除 Bucket A 审查项）、`final.md`+`final/vN.md`+`final/readable-vN.md`（加确定性**数字超集守卫**拦截 `table-tennis m12` 式读者版编数字）、**机器专用 `delivered.json`**（改模板并只由工具/ops 落盘）。
- **过程 HOW 负担（降级为可选草稿，踢出 Critic 必审红线）**：`plan.md`（仅 UI DAG 用）、`leads.md`（仅 step-rail 亮灯用）、综合后的 `findings.md`、`run.md` 的 `phase`/`next`、`journal.md`（**0 程序消费者！**）；HTML 报告延后至 `review PASS` 之后生成（消除 `sh-biopharma m6/m9`）。

---

## §5 48 题 Eval 逐题缺陷审计、探针 `10 → 5` 整合与工具链减负

1. **`tests/fixtures/critic-calibration/cases.json`（24/24 全部泄题！）**：**0 / 24** 为真实网页原文，**24 / 24** 的 `fetched_source_text` 是预消化裁决总结（`cal-06`/`cal-20` 直提 `claim`、`cal-22`/`cal-24` 预算出数学答案），且 `judge-calibration.ts:520,536` 明文告诉 Critic `后者可为概括`。→ 全部重写为 500–2000 字真实脱敏网页/表格原文并给 `fetched_source_text` 加反泄题守卫。
2. **`tests/fixtures/producer-fidelity/cases.json`（22/24 打分器有缺陷，14 题 HIGH/CRITICAL）**：
   - `producer-fidelity.ts:287,292` 对 `mustContainGroups` 内元素用 `/i` **OR** 而非 AND（致 `ev-03` `["0.2","0.05"]`、`syn-03` `["12%","出口"]` 半对即过，更致 `sc-01` `["已排除|C|D|待验证"]` 遇任何字母 `c/d` **100% 假过**）；
   - `mustNotMatch` 无否定感知，导致 **9 题**（`ev-04`/`syn-01`/`syn-03`/`syn-04`/`syn-05`/`rd-01..04`）遇到合法中文否定句（如「不可以写进对外 SLA」「不建议立即迁移」）**假红**；
   - `syn-04` 靠必选标题 `## 目前不能判断` 自证通过；`me-01` 把 `XCORP/老王/周四` 写进方法库照样 PASS；叠加 `eval-ai.ts:249-251` `seamScope` 泄漏答案。
3. **行为探针 `10 → 5`（`3,257 L → 1,984 L`，`-39%`）**：保留 5 支正交脚本（`eval-ai`、`critic-calibration-probe`、`wave-execution-probe`、`mcp-sdk-e2e-probe`、`entry-chain-probe`）；删 `producer-fidelity-probe.ts`（30 L 纯壳）与重复 `renderBlindSpotcheckPacket`；把 `defaults-probe`、`method-library-probe`、`rerun-triage-probe`、`discipline-probe` 吸收进 `eval-ai` 的 `hitl1`/`triage` 场景。去重 `evaluatePerCaseRegression` vs `computeConditionalNfr`。
4. **`checks/lib/`、`checks/smoke/client-load*` 与 `tools/` 真减负**：
   - **删 450 L 死运行时代码**：`checks/lib/harness/exploratory-session.ts`（298 L）+ `exploratory-overlay.ts`（152 L，零非测试运行时调用方，仅 `client-load.entry.ts:38` 一个无用类型断言）+ 290 L 死测试。
   - **删 `checks/lib/shared/zstd-read.ts`**（9 L subprocess `zstd`），5 调用方切回原生 Node 24 `session-log.ts#readSessionText`。
   - **合并 13 个 `<=25 L` 单调用微文件**（`pre-commit-paths` 5L、`startup-hint` 10L、`sandbox-capability` 12L、`port` 14L、`turn-shape` 14L、`browser-cache` 15L、`source-identity` 16L、`settings-leak` 17L、`role-picker` 18L、`cli-exit` 19L、`replay-network-offline-policy` 19L、`client-load-select` 20L、`run-accept-fixture` 21L、`agent-preset` 23L；保留高复用 `roles.ts` 20L 与带独立守卫的 `local-date.ts` 6L）。
   - **去重工具**：`demo-showcase.ts`（347 L → ~130 L，复用 `workspace-root` + `client-load-seed` + `web-harness`）；收敛 `rpcFailureTextOf`（8 副本）、`asRecord`/`objectOf`（9 副本）、`sessionIdOfCreated`（5 副本）、`settings-leak`（2 副本）。
   - **瘦身 `client-load.entry.ts` & `client-load-audit.support.ts`**：剪掉 ~150–240 L 与 `tests/cockpit/client/` 重复的纯 DOM 文本断言，保留真 bundle 加载、Blink 几何/`elementFromPoint`/`@media print`/`color-mix` 对比度、拖区 5 点、`remote.mux` WS 1012 断连恢复。
   - 核查零调用脚本 `tools/record/{measure-seam-ratio,harvest-eval-case,migrate-replay-fixtures}.ts` 与 `tools/channel/run-e2e.ts` 去留（`measure-seam-ratio.ts` 由 Wave A 重写为诚实口径，`harvest-eval-case.ts` 按需接入 Eval v3 策展）。
