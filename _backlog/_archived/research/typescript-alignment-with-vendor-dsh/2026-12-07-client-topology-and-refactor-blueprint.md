---
topic: typescript-alignment-with-vendor-dsh
intent: 定义 ai_dsh_deep_research 的 5 个本地适配槽位、全仓永久/临时例外闭集台账、src/client/ 113 个模块向三层单向域拓扑重构的逐文件映射表、6 处同步改账清单以及三卡 Commit 切片工程纪律
---

# 重构蓝图：5 个本地槽位、例外闭集与 `src/client/` 三层域拓扑映射

> 消费者：[ts-01（已结）](../../../_archived/settled_issues/2026-12-07-ts-01-oxlint-domain-graph-and-stop-bleeding.md) · [ts-02（已结）](../../../_archived/settled_issues/2026-12-07-ts-02-tests-vitest-convergence.md) · [ts-03](../../settled_issues/2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md)。
> 数据依据：对 `HEAD b6314689` 下 `packages/deep-research-pack/src/client/`（`113 .ts/.tsx + 21 .css`）全部相对 `import` 与消费者关系逐文件扫描。

---

## 1. 本仓 5 个本地适配槽位（Local Adaptation Slots）

| 槽位 | 本仓真实定位与边界 | 目标落点（由本仓持有） |
|---|---|---|
| **Slot 1 — 包拓扑与外部入口契约** | 单产品分发包 `packages/deep-research-pack/`（8 个导出子路径：`.`、`./client`、`./fetch-fallback`、`./method-library-tool`、`./content`、`./startup`、`./defaults`、`./guards`，全部已是 TS 源码 + `lib/*.js` + `lib/types/**/*.d.ts`）。受外部 `bin` 契约锁定路径：`packages/deep-research-pack/scripts/doctor.mjs`（`"bin": { "dsh-deep-research-doctor": "./scripts/doctor.mjs" }`）。 | `src/doctor/` 编入 `lib/doctor.js`，`scripts/doctor.mjs` 缩为 2–5 行 ESM 转发壳；`version-range.ts` 迁入 `src/lib/shared/`（可擦除语法供裸 `node` 门禁直引）；下沉 `content/index.ts` 与 `startup/index.ts` 仅剩 2 组多余导出。 |
| **Slot 2 — 构建产物边界与发包验包口径** | `<pack>/lib/**` **早已不在 Git 跟踪内**（`secrets-untracked` 门禁禁止入库）；`pack.e2e.mjs` 已含 `npm pack --dry-run` 闭包、`publint`、`NodeNext` 相对 `.d.ts` 扩展名检查与可复现 sha256 检验。 | 在 `pack.e2e.mjs` 补齐「外部 `NodeNext` 临时项目实际运行 `tsc --noEmit --skipLibCheck false` 消费全部 8 个 `exports.*.types`」校验，并上线 `export-jsdoc`（`restrictedPackages` 口径）门禁。 |
| **Slot 3 — 测试、覆盖率与类型棘轮迁移槽** | 存量测试 `354 .mjs` 跑在 `node:test` + `tsx/esm` + `css-module-helpers.mjs`；两套 `checkJs` 棘轮（`checks/checkjs-baseline.json` `551` + `checks/checkjs-client-baseline.json` `1,565`）；`tests/**/*.ts` 存在 `13` 处 `as unknown`（`dsh-{client,host}-bench-helpers.ts`）；`src-coverage.mjs` 均行 `97.91%`/均分支 `88.84%`。 | 卡 1 冻结 `tests/**/*.ts` 13 处 `as unknown`；卡 2 建根 `vitest.config.ts`（`pool: 'forks'` + `--no-webstorage` + 单实例 React alias），升级 12 处测试基建双认 `.mjs`/`.ts`/`.tsx`，分 4 批（62 → 110 → 112 → 77）迁移并清零 `2,116` `checkJs` 债后退役旧跑器与 `css-module-helpers.mjs`；Tier B 100% 覆盖率留待卡 3 末审计。 |
| **Slot 4 — 存量脚本与「非常特别的原因」例外登记台账** | 仓内 `checks/`（195）+ `tools/`（28）+ `probes/`（22）共 `245` 份 `.mjs`；外加 `5 .sh`、`pre-commit`、`4 .cjs` 预载、`dev-tab-diag/client.js`、`content/waves/lens-fanout.js`。 | 见 §2 完整闭集例外表：卡 1 当天锁死「全仓零新增 `.mjs`」，卡 2 核销临时例外 #1（旧测试），卡 3 核销临时例外 #2（旧脚本），终局仅留永久闭集。 |
| **Slot 5 — 仓级治理流程与垂直切片载体** | 本仓采用 `_backlog/{issues,research,bugs,methods}` + `notes/{proposed,implemented,rejected,archived}` + `docs/{contracts,guides,reference}` + `checks/verify/verify.ts`（L0 门禁）+ `tests/checks/`（测试型门禁）。注意：`notes/rejected/process/2026-10-23-gate-registry.md` 禁止全量重写 L0 registry，`docs/testing.md` §2.6 冻结纯文档 L0 门禁。 | 本批重构全部作为工程与源码质量升级，结构守卫（`client-domain-graph`、`language-discipline`、`export-jsdoc`、`no-unknown-casts`）全部落入 `tests/checks/repo/` 车道，不膨胀纯文档 L0 门禁、不重写 `verify.mjs` 分域架构；3 张卡各按双 Commit（纯搬移/自动格式化 vs 逻辑改造）推进并配合独立上下文语义自审。 |

---

## 2. 全仓「非常特别的原因」唯一闭集例外台账

卡 1 上线 `language-discipline` 守卫后，**除下表逐项写明的路径外，全仓禁止任何新增 `.mjs` / `.js` / `.cjs` / `.sh`**：

| 偏离项 | 精确路径或清单来源 | 例外类别 | 硬约束证明（为何不能直接用 `.ts`） | 替代护栏 | 退场触发条件 |
|---|---|---|---|---|---|
| **永久 1 · 包内 CLI 转发薄壳** | `packages/deep-research-pack/scripts/doctor.mjs`（缩编至 ≤5 行后） | 永久 · Class A/R1 | `package.json#bin` 对外固定入口路径；安装态位于 `node_modules/` 内且无 `tsx`，被 Node 24 硬件拦截加载 `.ts` | 核心逻辑全迁 `src/doctor/` 编译进 `lib/doctor.js`，薄壳仅作一行 `import '../lib/doctor.js'` | 仅当发大版本废弃旧 `bin` 路径直接指向 `lib/doctor.js` 时 |
| **永久 2 · PTC 沙箱研究波次配方** | `packages/deep-research-pack/content/waves/lens-fanout.js`（165L） | 永久 · Class C | 运行于 DSH `workflow-ptc` 无 `node_modules`/无 `fs`/无构建器沙箱内，仅注入 `args`/`agent`/`pipeline`/`phase`/`log` 五个全局 | `tests/pack/contract/wave-contract.spec` + `wave-recipes.spec` 校验其参数与输出契约 | 除非 DSH `workflow-ptc` 原生支持在沙箱内加载编译后包导出或 TS strip |
| **永久 3 · Dev 黑匣子注入经典脚本** | `tools/channel/dev-tab-diag/client.js`（223L） | 永久 · Class C/B | 属于临时 dev overlay 浏览器经典注入插件（非随包发布物，直接挂载进 dev overlay 的静态脚本） | 仅限于 `tools/channel/dev-tab-diag/` 内，受 `oxlint` 静态基础校验 | 若 `dev-tab-diag` 升格为正式可编译子包或被上游 `inspector` 取代时删除 |
| **永久 4 · `NODE_OPTIONS` / `--import` 预载与 POSIX 脚本** | `checks/lib/harness/replay-network-offline-policy.cjs`、`checks/lib/harness/replay-network-offline.cjs`、`tools/channel/llm-socket-isolation.cjs`、`probes/stream/llm-stream-tee.cjs`、`tools/env.sh`、`tools/hooks/pre-commit` 及其余 4 个 `tools/**/*.sh` | 永久 · Class B | POSIX `source env.sh` / git hook / Node `--require` CJS 预载器受操作系统与 Node `Module._load` 同步 hook 硬锁定为 `.sh` / `.cjs` / bash | `.cjs` 保持零外部依赖与严格单测（`isolation-preload`、`replay-network-offline`）；`*.sh` 受 `repo-conventions` 与 `dev-parity` 把守 | 除非 Node 提供稳定 ESM `--import` 替代所有同步 `http/net` 预载钩子且不再需要 POSIX shell 注入 |
| **临时 1 · 存量 `.mjs` 测试集** | 精确清单锁定在 `checks/language-legacy-tests.json`（或同源扫描 `tests/` 存量 `354` 份基线：只删不增） | 临时 · 存量搬迁 | 存量 `354` 份测试深度绑定 `node:test`、`asset-ledger`、`test-lanes` 与 `checkjs-baseline`，需在卡 2 分 4 批安全迁移 | 零新增 `.mjs` 测试；新测试必须用 Vitest `.ts`/`.tsx`（卡 2）或按零回归诊断写法；存量受 `checkjs-ratchet` + `oxlint` 把守 | **卡 2（`ts-02`）完成全仓 Vitest 4 收敛时清零并核销本行** |
| **临时 2 · 存量 `.mjs` 维护脚本集** | 精确清单锁定在 `checks/language-legacy-scripts.json`（锁定 `checks/` 195 + `tools/` 28 + `probes/` 22 + 迁移前 `scripts/` 暂存项：只删不增） | 临时 · 存量搬迁 | 存量 `245` 份脚本体量大，且绑定 `port-exclusive`、`repo-conventions`、`run-lane`、`registry.json` 与 `.sh` 字面量调用 | 零新增 `.mjs` 脚本；存量分 Phase 3A/3B 迁入严格 `tsconfig.scripts.json` + `tsx`；移出文件却未从基线删除即红 | **卡 3（`ts-03`）完成全仓 `checks/tools/probes` 迁 `.ts` 时清零并核销本行** |

---

## 3. `packages/deep-research-pack/src/client/` 三层域拓扑逐文件映射表

### 3.1 分层宪章（对齐 `vendor/dsh/scripts/verify-client-domain-graph.ts`）

```text
Layer 0  contract/ + locales/ + locales.ts     共享契约（类型、Slot/Tab Keys、DSH Seam、跨面板状态、静态双语字典、通用 Hook/样式工具、共享基础设施服务）
   ↑
Layer 1  <domain>/ (9 个正交业务域)            只允许 import 同域文件、Layer 0 (contract/ 与 locales/)、及 ../lib/*；严禁跨兄弟域互调！
   ↑
Layer 2  apply.ts + index.ts                   唯一装配点：负责跨业务域组合与 slots.inject / sidebarRightTabs.register 注册
```

**对 `verify-client-domain-graph` 的精准对齐与唯一定制点**：
- `CONTRACT_DIRS = new Set(['contract', 'locales'])`：经实测验证 `locales/` 9 个文件与 `locales.ts` 对外域 **0 import**。将其并入 `CONTRACT_DIRS` 既能 100% 守住「字典层不能反导业务域」不变量，又无需改动 `package.json#files`、`tests/fixtures/shipped/type-closure.json`、`asset-ledger.mjs:34` 及 40+ 份双语测试里的稳定导入路径。
- `ASSEMBLY_FILES = new Set(['apply.ts', 'index.ts', 'index.tsx'])`：只有这组顶层装配文件可跨 `<domain>/` 导入。
- 同时 **消除全部历史非装配顶层散落文件**（原 `53` 个顶层 `.ts`/`.tsx` 中除 `index.ts`、`apply.ts`、`locales.ts`、`keys.ts` 外，全部归入 `contract/` 或各自所属的 `<domain>/`！说明：`keys.ts` 是保留在 `src/client/keys.ts` 以兼容 `b-pack.mjs:232` `client-keys` 与 `docs-reference.mjs:80`，还是迁入 `src/client/contract/keys.ts` 并同步这两处，两者在域图中均合法——**推荐同步迁入 `contract/keys.ts` 并更新 `b-pack.mjs`/`docs-reference.mjs` 令顶层仅剩 `{ index.ts, apply.ts, locales.ts }` 极简三文件**，下文按此彻底形态映射）。

### 3.2 4 处跨兄弟域耦合的手术级解耦方案

1. **原 `research-final/prefill.ts` → 迁至 `contract/prefill.ts`**：它提供的是 `useOptionalDraft` 与 `insertDraftText`（向主对话 Composer 插入预填草稿的公共能力，被 `research-final`、`ResearchEvidenceTab`、`ResearchGraphTab`、`ResearchStatusTab`、`StartCard` 共同消费），本就属于跨视图共享契约，不应寄居在 `research-final/`。
2. **原 `defaults/{labels,store}.ts` 被 `research-status/` 直接导入 → 抽出 `contract/defaults-contract.ts`**：`research-status/{InheritedBaselineCard,ProtocolCard,types}` 只需读取 `ProjectDefaults` / `DefaultsSnapshot` 类型、只读标签映射或只读摘要函数；把纯类型与共享标签/默认值常量下沉至 `contract/defaults-contract.ts`（`defaults/` 自身保留 `DefaultsStore` 写操作实现与 UI 组件），彻底切断 `research-status/` 对 `defaults/` 的域间依赖。
3. **原 `research-status/types.ts` 被 `rightbar-nav.ts` / `session-follow.ts` / `session-stream-store.ts` 导入 → 迁入 `contract/status-types.ts`**：将跨宿主通信所需的共享类型（`FollowTarget`、`JournalFrame`、`RequestedStatusViewStore`、`StatusViewRequest`、`ResearchStatusTabProps`、`ResearchStatusTitleInjected`）放入 `contract/status-types.ts`，`research-status/` 内不再承载跨模块基础设施类型。
4. **两条顶层组件嵌套耦合 → 通过 `apply.ts` 注入 Render Slot**：
   - `ResearchStatusTab.tsx` 内嵌 `<ResearchGraphTab ... />`（见 `packages/deep-research-pack/src/client/ResearchStatusTab.tsx:261`）：在 `ResearchStatusTabProps` 增加 `renderGraphTab?: (props: ResearchStatusTabGraphSlotProps) => ReactElement | null`，由 `apply.ts` 传入 `ResearchGraphTab`；
   - `ResearchHubPanel.tsx` 内嵌 `<MethodLibraryView ... />` 与 `<DefaultsPanel ... />`：在 `ResearchHubPanelProps` 增加 `renderMethodLibrary` 与 `renderDefaultsPanel` 渲染槽，由 `apply.ts` 统一装配。

### 3.3 逐文件目录迁移对照表（覆盖全部 113 `.ts`/`.tsx` + 21 `.css`）

#### Layer 0 · `src/client/contract/` & `src/client/locales/`（共享契约层）

| 现行路径（`src/client/...`） | 目标路径（`src/client/...`） | 迁移性质与理由 |
|---|---|---|
| `keys.ts` | `contract/keys.ts`（注：同步更新 `b-pack.mjs:232` & `docs-reference.mjs:80`） | 全驾驶舱槽位/命令/wire 工具名唯一正本 |
| `css-modules.d.ts` | `contract/css-modules.d.ts` | `.module.css` 类型声明（更新 `tsconfig.client.json` / 确认 glob 覆盖） |
| `dsh-seam.ts` | `contract/dsh-seam.ts` | 唯一受审 DSH 客户端防腐缝（同步更新 `type-escape-baseline.json` `seamCaps` 键名） |
| `cross-panel-state.ts` | `contract/cross-panel-state.ts` | `selectedWorkspacePath` / `archivedSessionIds` / `deliveredPath` 跨面板单一状态派生 |
| `session-observation.ts` | `contract/session-observation.ts` | 跨标签会话观测契约（注意去除其中对顶层 `ResearchGraphTab` 的注释耦合或保持纯观测语义） |
| `builtin-display.ts` | `contract/builtin-display.ts` | 内置打法与领域示范双语投影（被 `MethodLibraryView`、`defaults/`、`research-commands`、`research-status/` 共用） |
| `useContainerWidth.ts` | `contract/useContainerWidth.ts` | 通用 `ResizeObserver` Hook（被 `MethodLibraryView`、`ResearchFinalTab`、`ResearchGraphTab` 共用） |
| `research-final/prefill.ts` | `contract/prefill.ts` | **解耦核心**：共享 Composer 预填咽喉（同步更新 `semantic-guardrails.test.mjs` Rule 17 路径白名单） |
| *(新建，从 `defaults/{labels,store}.ts` 抽纯)* | `contract/defaults-contract.ts` | **解耦核心**：`ProjectDefaults` / `DefaultsSnapshot` / 只读共享标签（切断 `research-status/` → `defaults/`） |
| `research-status/types.ts` | `contract/status-types.ts` | **解耦核心**：`FollowTarget` / `JournalFrame` / `StatusViewRequest` / `ResearchStatusTabProps` |
| `styles.ts` | `contract/styles.ts` | 页面级宿主覆盖样式注入与 `COCKPIT_HOST_OVERRIDE_SELECTORS` |
| `BrandMark.tsx` + `BrandMark.module.css` | `contract/BrandMark.tsx` + `contract/BrandMark.module.css` | 跨侧栏与空首屏共享的品牌组件（被 `ResearchHubPanel` 与 `apply.ts` 共用） |
| `rightbar-nav.ts` | `contract/rightbar-nav.ts` | 右栏统一导航与离场协调器（同步更新 `semantic-guardrails.test.mjs` Rule 10 门面路径白名单） |
| `startup.ts` | `contract/startup.ts` | 客户端工作区恢复与启动导航契约（同步更新 `semantic-guardrails.test.mjs` Rule 10 白名单） |
| `workspace-boot.ts` | `contract/workspace-boot.ts` | 工作区切换与首次启动同步（同步更新 `semantic-guardrails.test.mjs` Rule 10 白名单） |
| `workspace-files.ts` | `contract/workspace-files.ts` | 工作区文件读写与刷新工具 |
| `directory-browse.ts` | `contract/directory-browse.ts` | 跨组件目录选择基础设施（被 `DirectoryBrowseDialog`、`dsh-seam`、`workspace-boot`、`apply` 共用） |
| `session-follow.ts` | `contract/session-follow.ts` | 会话事件实时订阅流 |
| `session-stream-store.ts` | `contract/session-stream-store.ts` | 按 `sessionId` 复用的流状态 Store |
| `run-source-browser.ts` | `contract/run-source-browser.ts` | `workspaceFiles` → `RunSource` 适配器 |
| `delivery-watch.ts` | `contract/delivery-watch.ts` | 交付状态跨面板监听与诊断日志（同步更新 `cjk-source.test.mjs` `ALLOWED`） |
| `coach-sessions.ts` | `contract/coach-sessions.ts` | 方法教练会话状态识别 |
| `session-start-ownership.ts` | `contract/session-start-ownership.ts` | 新建研究会话所有权绑定 |
| `lead-prompt.ts` | `contract/lead-prompt.ts` | Lead 会话入队/发送助手 |
| `locales.ts` + `locales/*`（9 `.ts`） | **原位保留**（`locales.ts` + `locales/*.ts`） | 纳入 `CONTRACT_DIRS = new Set(['contract', 'locales'])`；零向外域依赖 |

#### Layer 1 · `src/client/<domain>/`（9 个正交业务域，零横向互调）

| 域目录 | 归入的现行顶层文件（全部迁入该域） | 已有域内保留文件 | 跨域依赖消解方式 |
|---|---|---|---|
| `method-library/` | `MethodLibraryView.tsx` · `MethodLibraryToolCard.tsx` · `MethodLibraryToolCard.module.css` | 既有 12 个文件（`views.tsx`、`coach.tsx`、`model.ts`、`use*.ts` 等） | 消费 `contract/{keys,builtin-display,useContainerWidth}` 与 `locales` |
| `research-final/` | `ResearchFinalTab.tsx` · `ResearchFinalTab.module.css` | 既有 12 个文件（除 `prefill.ts` 升入 `contract/` 外全留） | 全部组件通过 `../contract/prefill.ts`、`../contract/useContainerWidth.ts`、`../contract/rightbar-nav.ts` 与 `locales` 解耦 |
| `research-graph/` | `ResearchGraphTab.tsx` | 既有 12 个文件（`DagMap.tsx`、`NodeCard.tsx`、`graph.module.css` 等） | 消费 `../contract/prefill.ts`、`../contract/useContainerWidth.ts`、`../contract/rightbar-nav.ts`；由 `apply.ts` 注入 `ResearchStatusTab` |
| `research-status/` | `ResearchStatusTab.tsx` · `ResearchStatusTab.module.css` *(如有)* · `ResearchHeaderPill.tsx` · `ResearchHeaderPill.module.css` · `ResearchMilestoneCard.tsx` · `ResearchMilestoneCard.module.css` · `ResearchTurn`=`research-turn.ts` · `ResearchToolCard.tsx` · `ResearchToolCard.module.css` · `ResearchGuideTab.tsx` · `ResearchGuideTab.module.css` | 既有 10 个文件（除 `types.ts` 升入 `contract/status-types.ts` 外全留，含 `status.module.css`） | 通过 `contract/defaults-contract.ts` 读取基线标签，通过 `contract/status-types.ts` 共享请求类型，通过 `renderGraphTab` 槽嵌入图谱 |
| `research-evidence/` | `ResearchEvidenceTab.tsx` · `ResearchEvidenceTab.module.css` | *(新建域目录收口证据阅读页签)* | 消费 `../contract/prefill.ts`、`../contract/rightbar-nav.ts` 与 `locales` |
| `research-hub/` | `ResearchHubPanel.tsx` | 既有 3 个文件（`LensesView.tsx`、`RunsView.tsx`、`hub.module.css`） | 通过 `renderMethodLibrary` 与 `renderDefaultsPanel` 槽组合方法库与项目默认，消费 `contract/BrandMark` 与 `contract/cross-panel-state` |
| `defaults/` | *(无新增顶层组件)* | 既有 6 个文件（`DefaultsButton.tsx`、`DefaultsPanel.tsx`、`SelectMenu.tsx`、`store.ts`、`labels.ts`、`defaults.module.css`） | 对外共享模型与标签收敛至 `contract/defaults-contract.ts`，自身继续拥有写操作与组件 |
| `sidebar/` | `ResearchSidebarShell.tsx` · `ResearchSidebarShell.module.css` · `ResearchSidebarBrowser.tsx` · `ResearchSidebarBrowser.module.css` · `SidebarBrowserSections.tsx` · `SidebarRowMenu.tsx` · `ResearchSessionRow.tsx` · `ResearchSessionRow.module.css` · `ResearchTabMenuItem.tsx` · `useSidebarSessionActions.ts` · `research-sidebar-wiring.ts` · `sidebar-scroll-handoff.ts` | *(新建域目录收敛全部左侧栏组件与 wiring)* | 仅消费 `contract/{keys,cross-panel-state,dsh-seam,rightbar-nav}` 与 `locales`；同步更新 `semantic-guardrails.test.mjs` Rule 10 中 `research-sidebar-wiring.ts` 路径 |
| `start-and-chrome/` | `StartCard.tsx` · `StartCard.module.css` · `HeroResearchOptions.tsx` · `HeroResearchOptions.module.css` · `NonLeadHeaderBadge.tsx` · `NonLeadHeaderBadge.module.css` · `DirectoryBrowseDialog.tsx` · `DirectoryBrowseDialog.module.css` · `directory-browse-wiring.ts` · `preset-surface.ts` · `research-commands.ts` · `research-triggers.tsx` · `research-shortcuts.ts` | *(新建域目录收敛起题首屏、预设设置遮蔽、`/` commands、`@` triggers 与目录弹框)* | 仅消费 `contract/{keys,dsh-seam,prefill,defaults-contract,directory-browse,builtin-display,cross-panel-state}` 与 `locales` |

#### Layer 2 · `src/client/{apply.ts,index.ts}`（唯一装配与出口层）

- `src/client/apply.ts`：承接原 `index.ts` 中约 470 行的 `applyClient(ctx)` 装配体，成为**唯一**跨 9 个 `<domain>/` 导入并向 `ResearchStatusTab` / `ResearchHubPanel` 传递子视图渲染槽的装配模块；**同步更新 `b-pack.mjs` `client-effect-wrap` 与 `client-effect-return.test.mjs` 扫描 `src/client/apply.ts`**（或保留 `scoped.effect` 包裹的薄装配规范并在两处测试中验证）。
- `src/client/index.ts`：瘦身为 `< 30L` 极简插件入口，仅保留 `LocaleNamespaceMap` 声明合并、导出 `inject` 与调用 `applyClient(ctx)` 的 `export function apply(ctx: ClientContext): void`，守住 `verify-plugin-entry-exports` 铁律与 `500L` 废除后的可读性。

---

## 4. 6 处硬同步改账清单（移动 `src/client/` 文件时必须同 diff 更新）

凡执行 §3.3 的文件搬移，以下 6 处机械门禁/基线引用必须同步更新，缺一即红：

1. **`tests/checks/repo/semantic-guardrails.test.mjs`**：
   - `LEGACY_PLUGIN_ENTRY_EXPORTS` / `PLUGIN_ENTRY_FILES`；
   - Rule 10 门面路径白名单（`rightbar-nav.ts`、`research-sidebar-wiring.ts`、`dsh-seam.ts`、`workspace-boot.ts`、`startup.ts`、`ResearchFinalTab.tsx`、`apply.ts`/`index.ts`）；
   - Rule 17 `prefill.ts` 白名单（`src/client/contract/prefill.ts`）。
2. **`checks/type-escape-baseline.json`**：`seamCaps` 与 `files` 表中搬家后的相对路径同步更新（**保持每个文件逃逸数只降不升**）。
3. **`tests/checks/repo/cjk-source.test.mjs` & `tests/checks/test-infra/client-surface.test.mjs`**：更新 `ALLOWED` 中的 `client/delivery-watch.ts` → `client/contract/delivery-watch.ts` 与 `CLIENT_SMOKE_ONLY` 搬家键名（纳入 `apply` 如有必要或补齐直测）。
4. **`tests/cockpit/**/*.spec.mjs` & `checks/verify/gates/b-pack.ts` & `checks/lib/repo/docs-reference.ts`**：更新测试文件对搬家组件的相对 `import`；同步 `b-pack.mjs:232,301`、`docs-reference.mjs:80`、`client-effect-return.test.mjs` 对 `keys.ts` 与 `apply.ts` 的路径引用。
5. **生成基线与文档同步**：执行 `node tools/record/record-type-closure.ts`（如 `type-closure.json` 受影响）、`node tools/record/record-asset-ledger.ts`（更新 `asset-ledger/ledger.json`）、`pnpm docs:gen`（刷新 `cockpit-registry.generated.md` 与 `package-catalog.generated.md`），并核对 `docs/contracts/client-ui.md` §1/§2 文字。
6. **旧路径重定向登记**：若任何历史 `notes/` 或测试锚引用了旧的路径（经 `md-links` / `doc-paths` / `note-paths` 检查），同步在活文档原地更新或在 `checks/test-path-redirects.json` 登记搬家记录；对搬迁 `tests/` 路径的卡 2 / 卡 3，**必须**同步校验 `tests/fixtures/guard-ledger/ledger.json` 与已归档 bug 的 `guard.path` 100% 经重定向账本可解析。

---

## 5. 三卡推进总图与 Commit 切片纪律

```text
[ts-01 · 卡 1 · Phase 0+1 · 2.5–4d] ──(独立可交付)──▶ [ts-02 · 卡 2 · Phase 2 · 5–8d] ──▶ [ts-03 · 卡 3 · Phase 3 · 5–7d]
  · 补 oxlint-tsgolint/sonarjs/@stylistic/jscpd        · 需开工前用户确认取代「零 Vitest」Note     · 升级 tsconfig.scripts.json 为严格 TS
  · 双速 oxlint + pre-commit + CI 双 job              · 根 vitest.config.ts + 单 React alias      · 改造 6 处 .mjs 仓规/驱动耦合点
  · 清零 pack/src 1,232 告警 & 15 克隆                · 升级 12 处测试基建双认 .ts/.tsx/.mjs     · checks/(195) + tools/(28) + probes/(22) 迁 .ts
  · client/ 113 文件三层域拓扑 + 废 500L 悬崖         · 分 4 批迁 354 测试(保留 node:assert)      · 清 39 处脚本克隆 + 废 550L 悬崖
  · doctor TS 化 + 入口 2 导出归零 + 零新增 .mjs      · 拔 CSS hook + 清 2,116 checkJs + 核销临时1  · 核销临时2 + 输出 Tier B 精确缺口审计报告
```

- **Commit 切片铁律（防审查污染 git blame）**：
  1. 凡触发 `oxlint --fix` 的大批量纯格式化（748 条 `@stylistic`），**必须单独落一条 `style:` Commit 并把该 SHA 记入仓根 `.git-blame-ignore-revs`**，禁止与逻辑重构混提；
  2. 大规模文件搬移（`src/client/` 整理入 `contract/`/`<domain>/`，以及卡 2/卡 3 的 `.mjs → .ts` 改名），尽量拆分「纯 `git mv` + import 路径调整 Commit」与「解耦/类型修复 Commit」，确保 `git log --follow` 与 `diff` 清晰可审。
