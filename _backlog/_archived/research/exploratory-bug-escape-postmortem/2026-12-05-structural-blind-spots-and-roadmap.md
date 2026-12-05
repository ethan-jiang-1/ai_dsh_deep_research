---
topic: 质量防线七大结构性盲区反思与长期高收益改进路线
intent: 基于 205 项逃逸缺陷的实证解剖，定位现有测试/门禁/架构/流程七大盲区，提出不堆官僚税的四柱演进方案与后续 Goal 建议
---

# 为什么强调测试与门禁依然漏出这么多 Bug：七大反思与长期改进方案

> 前置事实底座：[2026-12-05-escape-anatomy-and-data.md](2026-12-05-escape-anatomy-and-data.md)。本文按 `_backlog/research` 完成标准给出：**七大结构性反思 → 备选方案与否决 → 决策表 → 推荐设立的后续 Goal 四柱路线 → Pilot 验证计划 → 什么会改变结论**。

---

## 一、七大深层反思（反思什么，而不是泛泛喊「多写测试」）

表面看，本仓测试建设非常严格（88K 行测试/检查代码、62 道 L0 门禁、492 条守卫台账）；但穿透数字看结构，存在七个相互放大的系统性盲区：

### 反思 1：门禁建设重心严重倒挂——77% 守「元治理外壳」，极少守「产品运行边界」

检查 [`docs/reference/gates-ledger.generated.md`](../../../../docs/reference/gates-ledger.generated.md) 全量 62 道 L0 门禁的真实对象：
- **文档、Note、Backlog、台账与仓规范元治理**：`a-docs`（10）+ `c-notes`（8）+ `d-vendor`（8）+ `f-repo`（14）+ `e-workspace` 部分（~4）+ `b-pack` 文档/文案类（~4）≈ **48 道（77%）**；
- **`tests/checks/` 测门禁与台账自身**：**77 份测试 / 8,773 行**；
- **产品运行时真正脆弱的边界**：`packDepsIssues`（能抓 P0 `BUG-608`）既没进 `pnpm verify`，又漏扫 ESM 静态 `import`（`BUG-610`）；DSH 宿主/客户端服务契约、类型强转扩张、跨面板共享态、交互状态机在 L0 几乎零把守。

**本质教训**：我们掉进了**「可机械化偏置（Mechanizability Bias）」**——文档链接、frontmatter、台账同步、字节预算最容易写成确定性静态门禁，因此不断往外圈加厚；而真正决定用户体验的 `src/client`（占产品代码 61.2%）与 `vendor/dsh` 集成缝隙较难写静态规则，于是长期缺防。

### 反思 2：170 处类型逃逸强转 + 88% 手写 Stub 测试 + 虚高的 `canonical` 账本 = 影子契约制造机

实测数据揭露了一条极其危险的「假绿流水线」：
1. **生产侧编译期失明**：`packages/deep-research-pack/src/` 内实测存在 **170 处** `as unknown as` / `as any` / `as { ... }` 强转，集中分布在最高故障率文件：`final-target.ts`（19）、`health.ts`（13）、`src/index.ts`（12）、`StartCard.tsx`（10）、`client/index.ts`（8）、`guards/index.ts`（7）、`ResearchSidebarBrowser.tsx`（5）、`ResearchHubPanel.tsx`（5）、`research-sidebar-wiring.ts`（4）。大量强转把真实 `vendor/dsh` 服务（`layout` / `sessions` / `workspaces` / `uiWorkspace` / `commandUi` / `session`）强行 cast 成作者脑中想象的 `*Like` 局部接口，等于主动关掉了 `pnpm typecheck`。
2. **测试侧全靠无类型 `.mjs` 手造假对象**：
   - `tests/cockpit/client/` 共 50 份 spec，仅有 **6 份（12%）** import 了真实 `vendor/dsh` 原语，其余 **44 份（88%）** 纯靠手写字面量对象模拟 DSH 服务；
   - 即便旗舰装配测试 [`browser-plugin.spec.mjs`](../../../../tests/cockpit/client/browser-plugin.spec.mjs)（L130–210），也只挂了 `SlotRegistry` / `LocaleRuntime` / `SidebarRightTabRegistry` 三个真类，其余 10+ 宿主服务（`layout` / `uiWorkspace` / `workspaces` / `sessions` / `uiConversation` / `commandUi` / `remote`）仍是手写字面量 stub；
   - D62（[`2026-11-30-dsh-test-strategy-gap-closure.md`](../../../../notes/implemented/testing/2026-11-30-dsh-test-strategy-gap-closure.md)）明确把 `tests/cockpit/` 排除在 `checkJs` 棘轮之外（1,153 条平面错配噪声留待另轮），导致客户端测试长期无任何类型校验。
3. **台账指标失真制造安全幻觉**：[`checks/lib/test-infra/asset-ledger.mjs`](../../../../checks/lib/test-infra/asset-ledger.mjs)（L149–159） 中有一条宽松规则——**只要 `prodImports.length >= 2`，就自动把测试标为 `oracleType: 'canonical'`**！结果 `guard-ledger` 显示 351/492（71.3%）都是 `canonical`，连基于虚构字段 `layout.activePanelId` 的 `BUG-532/533` 测试也被标成 `canonical`，彻底掩盖了「代码与测试共用同一份错误假设」的真相（`BUG-613`、`BUG-599`、`BUG-631`）。

### 反思 3：替换 DSH 原生插件缺乏「行为对等清单（Parity Contract）」与「共享客户端状态层」

- 在 `ec8e8462` 中，我们禁用原生 `ui-sidebar` 并用 `priority: -1` 接管 `sidebar.workspaces`，等于接手了原生 `ui-sidebar` + `WorkspaceBrowser` 背后十几项隐式契约（归档撤销 Toast / 已归档恢复 / 运行中停止确认 / `clearMain` 回落 / `panellist.actions` / 响应式快捷键 / A11y 树与焦点 / IME / `agentPreset` 隔离）。
- 现有 `## 判据形状` 制度主要面向**盘上数据契约与纯函数分类器**（如 `sidebar-partition.ts`），对**「替换/覆写原生交互表面」**没有等价的准入清单。
- 同时，客户端未建立统一的**跨面板共享状态层**（工作区选择、已归档过滤、Hub 离页守卫、交付回执真源），而是任由 `ResearchSidebarBrowser`、`StartCard`、`ResearchHubPanel`、`ResearchHeaderPill`、`useStatusFeed` 各自持有局部 `useState`/`useRef` 或各自重算，直接造成 4 波反复撕裂。

### 反思 4：「类级守卫」停留在单模块纵向，缺「全仓横向传播（Sibling Sweep）」与「共享原语强制收口」

本仓已有很先进的「类级守卫三判据」（[`docs/testing.md`](../../../../docs/testing.md) §2.1），但实操中被窄化成了**单文件内的输入变异矩阵**：
- 修 `method-library-write.ts` 的 BOM 后，只给 `method-library-write.spec.mjs` 加了 BOM 用例，没扫全仓其他 `JSON.parse(readFileSync(...))` / `readArtifact`（48 小时后 `BUG-605` 爆发）；
- 修 `guards/policy.ts` 的 `.MD` 大小写后，没扫全仓其他 `.endsWith('.md')` 影子正则（连续引发 `BUG-586` → `BUG-606` → `BUG-611`）；
- 修 `checks/lib/harness/run-lock.mjs` 的 TOCTOU 接管竞态后，没扫 `packages/` 内第二套文件锁 `withWorkspaceFileLock`（48 小时后 `BUG-617` 原样重演）。

对比之下，[`tests/checks/repo/semantic-guardrails.test.mjs`](../../../../tests/checks/repo/semantic-guardrails.test.mjs) 用真 `ts.TypeChecker` 强制所有 `RunView` 读取收敛到唯一 `readArtifact` 后，整类逃逸直接清零——**证明「唯一共享原语 + 编译器级禁绕过」的复发阻断力远高于在单个 spec 里补 10 条样例**。

### 反思 5：CI / pre-commit / 真浏览器防线存在四处执行断档

1. **`pack.e2e` 不在 Push CI，也不在 L0**：依赖闭包（`package.json` peers + `dsh.client.inject`）检查本质上是毫秒级静态分析，却被绑在 `nightly.yml` 的 tarball 烟测里，直接放行 P0 `BUG-608` 合并并横跨 4 个提交；
2. **`pre-commit` 路由存在静默漏扫**：[`checks/lib/harness/change-scope-route.mjs`](../../../../checks/lib/harness/change-scope-route.mjs)（L234–238） 改动 `src/client/` 时只路由 `tests/cockpit/client/*.spec.mjs`（单星 `*`），完全跳过 `research-final/`、`research-status/`、`research-graph/`、`research-config/`、`method-library/`、`defaults/`、`locales/` 七个嵌套子目录的 spec；
3. **本地真浏览器冒烟因健康阈值过严沦为「永久 NOT-RUN」**：[`host-health.mjs`](../../../../checks/lib/harness/host-health.mjs)（L16–19） 将 `maxLoadPerCpu` 设死为 `1.5` 且在 `client-load.entry.mjs:115` **启动前即拦截退出**；多核 macOS 开发机跑着 IDE + 浏览器 + Agent 时 `load/cpu` 常态在 `2.0–3.5`，导致 B2/B4 两轮大改收尾均无法获得本地真浏览器证据；
4. **`dev-only` 冒烟无人跑就必然腐烂**：`product-boot.entry.mjs`、`cockpit-locale.entry.mjs`、`channel-start.e2e.mjs` 长期只在手工档存在，UI/通道改版后自动变红却无人知晓（`BUG-536/537/609`）。

### 反思 6：交付节奏「大爆炸合入 + 事后集中探索」，把探索当成救火而不是准入

- `2f11b1eb`（+2,944 行）和 `ec8e8462`（+6,308 行）两天合计一次性合入 **+9,252 行**，只跑了作者自己写的新功能 happy-path 单测，**未在合入前做一轮独立上下文的对抗性探索**；
- 独立上下文探索（SBTM / 实机点击 / 对照 `vendor/dsh` 源码查接缝）被证明是本仓**单位时间检出率最高的武器**（3 天抓出 205 个真实 P0/P1/P2），但它目前只作为「事后周期性扫雷」触发，没有嵌入高风险改动（新 UI 表面 / 替换原生插件 / 新 Host 生命周期接线）的交付前门关。

### 反思 7：防范「越出 Bug 越堆官僚规则」的反向陷阱

如果我们把这 205 个 bug 简单归咎于「门禁还不够多」，进而再去加 15 道文档/台账/审批门禁或再堆 10 支慢速 Playwright E2E，就会制造灾难性的维护税——**88K 行测试/检查对 40K 行产品代码（2.19×）已经接近维护效率拐点**。长期收益最高的方向不是「加量」，而是**「换质 + 移重心 + 做减法」**：
- 停建低收益元数据门禁，继续按 D61 R4 清理冗余；
- 把单位验证投入集中到**真类型契约、真 DSH 原语夹具、全仓唯一原语 + TypeChecker 禁绕过、Push 级依赖闭包、可稳定运行的薄浏览器冒烟、以及高风险大改前置探索**六个高杠杆支点上。

---

## 二、备选方案与否决对照

| 方案 | 做法 | 评估与结论 |
|---|---|---|
| **备选 A：继续按 BUG 补单测 + 新增多支 Playwright E2E** | 沿现有惯性逐卡写 `.mjs` mock 单测，并为侧栏/Hub/终稿新增数支慢速浏览器 E2E | **否决**。违背 D60（E2E 是雷达不是回归终点）；无类型 mock 继续制造 `BUG-613` 式共享幻觉；慢 E2E 很快掉回 `dev-only` 腐烂（`BUG-536/537` 已证明）。 |
| **备选 B：把全部 Nightly 冒烟塞进 `pre-commit` / Push CI** | 每次 commit/push 强制跑 `cold-start` / `client-load` / `gates.e2e` / `snapshot-replay` | **否决**。把日常提交拖慢到 5–10 分钟，必然诱发 `--no-verify` 规避，破坏 D61 R0 `<15s` 本地闭环收益。 |
| **备选 C：重写 L0 门禁引擎 / 引入外部前端测试框架** | 自研统一 gate registry 或引入 Cypress/Storybook 等重型框架 | **否决**。重踩 [gate-registry 否决](../../../../notes/rejected/process/2026-10-23-gate-registry.md) 与 D10/D60「DSH 原生优先、零重型外部依赖」红线。 |
| **推荐方案 D：「真契约 · 单原语 · 补断档 · 前置探索」四柱演进** | 不增整体测试税，用 4 个可独立验证的工程柱替换现有伪绿点与断档点 | **推荐**。每一柱都直接对应实测逃逸链，且大部分复用仓内已有基础设施（`semantic-guardrails`、`pack-deps`、`vendor/dsh` 生产原语、`checkjs-ratchet`）。 |

---

## 三、决策表：四柱演进架构（建议立为下一阶段 Quality Engineering Goal）

> 建议按 **Phase 1（P0 止血，1–2 天）→ Phase 2（P1 契约治本，3–5 天）→ Phase 3（P2 流程与减法制度化，2–3 天）** 拆为可独立验收的 Goal 里程碑。

| 柱 / 举措 | 专杀哪类逃逸（样本锚点） | 复用既有底座（零造轮子） | 验收判据（先红后绿） | 成本 / 维护税 |
|---|---|---|---|---|
| **P1-1：依赖闭包升格到 L0 + 修 `pre-commit` 嵌套 glob** | `BUG-608`（P0）、`BUG-610`、客户端子目录漏跑 | `checks/lib/repo/pack-deps.mjs` + `b-pack.mjs` + `change-scope-route.mjs` | ① 删 `package.json` 任一 `src/` 已引 `@deepseek-ai/*` 包 → `pnpm verify` 秒红；② 改 `src/client/research-final/*` → `pre-commit` 必跑 `tests/cockpit/client/**/*.spec.mjs` | 极低（`<200ms` 增量） |
| **P1-2：`host-health` 策略重校 + 真浏览器薄壳收口** | `client-load` 本地连续 `NOT-RUN`、`BUG-536/537` | `checks/lib/harness/host-health.mjs`、`client-load.entry.mjs` | ① 启动前高负载只告警不早退，**仅当断言失败且伴随连接死亡/超时时**按不健康归因 `NOT-RUN`（或提供显式阈值校准）；② `product-boot` 关键首屏与 `cockpit-locale` 窄屏几何并入可定时跑通的薄浏览器路径，消灭无人维护的 `dev-only` 孤岛 | 低 |
| **P1-3：校准 `asset-ledger` 虚高 `canonical` 判据** | 假绿账本掩盖 88% 手写 mock 现状（`BUG-613/599/631`） | `checks/lib/test-infra/asset-ledger.mjs` | 取消「`prodImports.length >= 2` 即 `canonical`」规则；只有真正直引 `vendor/dsh` 原语/规范语料/真实盘面契约才计 `canonical`，手写 DSH 服务 stub 显式拆出 `stubbed` / `structured` 桶，让覆盖短板肉眼可见 | 极低（纯测量校准） |
| **P2-1：DSH 边界类型逃逸棘轮（消灭 170 处 `as unknown as` 扩张）** | `BUG-613`（虚构 `layout.activePanelId`）、`BUG-599`、`BUG-631` | `tests/checks/repo/semantic-guardrails.test.mjs`（真 `ts.TypeChecker`，已接 `pre-commit`） | 冻结全仓 170 处 `as unknown as`/`as any`/`as { ... }` 基线（**新增 0 容忍**）；首批把热点前 5 文件（`research-sidebar-wiring` / `health.ts` / `src/index.ts` / `StartCard` / `client/index.ts`）迁回真 `vendor/dsh` 导出类型或唯一受审 `src/dsh-seam.ts` 窄适配层 | 低（复用已有 `semantic-guardrails` 进程） |
| **P2-2：DSH 生产原语共享测试夹具库 + `tests/cockpit` 类型检查入面** | `BUG-613/599/631/633/634`、D62 遗留的 `tests/cockpit` 1,153 条未入面债 | `vendor/dsh` `LayoutController` / `SessionStore` / `SessionTitleService` / `SlotRegistry` / `session-format-v0-to-v1` + `checkjs-ratchet.mjs` | ① 在 `tests/cockpit/` 与 `tests/pack/` 提供基于真 DSH 类与规范事件构造器的共享 harness，取代零散手写 stub；② 为 `tests/cockpit/` 建 client-plane `tsconfig` 棘轮（新客户端测试 0 类型错，存量只降不升） | 中（一次性投入，长期降测试编写成本） |
| **P2-3：高频跨面原语单一正本 + `semantic-guardrails` 禁绕过** | BOM（`EXP-024/049→BUG-605`）、`.MD`（`EXP-019→586→606→611`）、TOCTOU 锁（`EXP-055→617`）、跨面板状态撕裂（`531→544→575→614→616`） | `semantic-guardrails.test.mjs` + `src/lib/` 共享原语 + 客户端单一共享 Store | ① BOM 剥离 JSON/文本读、大小写无关 `.md` / 证据卡判定、原子文件锁收口到唯一正本，并用 `semantic-guardrails` 拦截新绕过（如裸 `.endsWith('.md')`、裸 `JSON.parse(readFileSync(...))`）；② 侧栏/StartCard/Hub/Header 的工作区选择、归档过滤、离页守卫、交付回执态收敛至单一共享 Store/Selector，组件零私有复制 | 中 |
| **P3-1：原生表面替换 Parity 准入门 + 合并前轻量探索门 + 兄弟扫描** | `ec8e8462` 接管 `ui-sidebar` 漏 12+ 宿主契约（`BUG-515` 等）、大爆炸合入后 5 波扫雷 | `docs/guides/dev-loop.md`、`bug-to-fix.md`、`exploratory-verification`、`reviewing-a-delivery` | ① 凡 `disabled: true` 或 `priority: -1` 替换原生 DSH 表面，实施卡必附「上游行为对等清单（保留/承接/舍弃）」；② 新增/重构 UI 表面或 Host 接线超过阈值（如 >500 行或触及原生槽位替换）须按薄片合入并在**合并前**由独立上下文跑 1 轮定向探索；③ 凡修编码/路径/大小写/锁/状态退化类 bug，同卡必做「全仓兄弟调用点 grep 清零」 | 低（纪律调整，不增机械门禁数） |
| **P3-2：元治理减法代谢（保持总验证税不升反降）** | 88K vs 40K 测试/产品比继续恶化、低信号门禁维护税 | D61 R4 代谢机制 + `escape-rate-ledger.md` | 冻结新增纯文档/元数据 L0 门禁；清点 62 道门禁与 77 份 `tests/checks/` 中低历史命中率的冗余检查做合并；每次大特性合入后按**「合入后 7 天逃逸率（按变更千行 KLOC 归一）」**而非裸 BUG 数度量改造成效 | 负成本（净减负） |

---

## 四、Pilot 验证计划（证明有效，不凭感觉）

在把四柱全面铺开之前，选一个**最小闭环 Pilot** 做实证检验（预计 1 个短会话即可跑出读数）：

1. **Pilot 对象**：选本次返修次数最高的前两个模块——`research-sidebar-wiring.ts`（12 次返修）与 `health.ts`（4 次返修）。
2. **Pilot 动作**：
   - 将两模块内全部 `as unknown as` / `as { ... }` 替换或收口至真 `vendor/dsh` 导出类型（`ILayout`、`SessionEvent` 等）；
   - 将 `research-sidebar.spec.mjs` 接入真 `LayoutController`，将 `health.spec.mjs` 接入 `vendor/dsh` `session-format-v0-to-v1` 规范事件校验器；
   - 在 `semantic-guardrails.test.mjs` 加上一条最小反证守卫（禁新增 `as unknown as` / 禁裸 `.endsWith('.md')`）；
   - 把 `packDepsIssues` 接入 `pnpm verify` 并验证 `BUG-608` 注入能在 2 秒内报红。
3. **成功判据（3 条全满足才进入全量 Goal 推进）**：
   - 用 git 临时回放 `BUG-613`、`BUG-599`、`BUG-608`、`BUG-606` 四类真实历史回归，**全部在毫秒~秒级 L0（`pnpm verify` + `pnpm test` + `pnpm typecheck`）自动变红**（不再依赖人肉/SBTM 探索才发现）；
   - `pre-commit` 本地耗时继续稳守 `<15s`；
   - 不新增任何慢速 E2E 或外部测试框架依赖，不修改 `vendor/dsh/` 一行代码。

---

## 五、什么会改变本调研的结论

保持可证伪性——出现以下任一反证时，应重估或修正上述路线：

1. **若 `vendor/dsh` 在高频换 pin 期间频繁改动内部非导出类型**：过度直引 `vendor/dsh` 内部源码路径可能抬高换 pin 适配税 → 应对策：只绑定 `vendor/dsh` 公开导出的服务接口与 `packages/session/session-format-*` 协议契约，所有内部适配收口在单一 `src/dsh-seam.ts` 文件中集中受控，而非散落 170 处匿名强转。
2. **若客户端类型检查棘轮（`tests/cockpit`）的平面错配成本实测过高（如单文件改造 > 1 小时仍无法消除 JSX/Cordis 增强噪声）**：不强推全量 `checkJs` 到历史 `.mjs`，改为仅对**新增客户端测试支持 `.ts`/typed harness**，同时用真实 DSH 类夹具从运行时层面锁死接口形状。
3. **若下一次大 UI 特性按「Parity 清单 + 共享 Store + 合并前定向探索」落地后，合入后 7 天内每千行新代码逃逸的 P0/P1 仍未显著下降（如仍 > 3 个/KLOC）**：说明主要瓶颈已不在契约与测试结构，而在需求/交互原型颗粒度本身（需回溯 `prototype` 与真实 DOM/键盘/状态机设计前置）。
4. **若 `pack-deps` 进 L0 后因未先 `pnpm build` 导致 fresh clone 误红**：`pack-deps` 进 L0 时须对 `lib/` 缺席采用清晰的分层（源码静态 import 扫描可在 fresh clone 直接跑；产物 `lib/` 闭包扫描在 `lib/` 存在时必跑，且 Push CI `typecheck` job 在 `pnpm build` 后强制全跑）。
