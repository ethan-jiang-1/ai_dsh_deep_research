# Agent Note: UI/UX 变动不变量防线（v3）

Status: implemented

## Problem

在 [质量架构 v2 Note](../../archived/testing/2026-12-05-quality-architecture-v2.md) 落地后，仓内测试/门禁体量已达 `96,245 / 41,163 = 2.34×`，但每次集中 UI/UX 变动（Nov 26 – Dec 5 共四波，从 v2 到 12-05 仍同日集中爆发 `BUG-640..679` 共 **40 个 P0/P1 真实 UI/UX 缺陷**）依然不断漏出同一批根因家族：

1. **未封口的架构旁路**：`rightbar-nav.ts` 与 `research-sidebar-wiring.ts` 虽收口了离场守卫，但 `src/client/index.ts` 与组件直接调用裸 `layout.selectPanel` / `openTab`、`window.setTimeout(fn, 0)`、`t` 进异步 I/O `useEffect` 依赖数组导致切语言断流（`BUG-658`），或把 `action(item)` 直接绑成 `onClick={handler}` 误收 `MouseEvent`（`BUG-675`）。
2. **「源码正则测 CSS」假绿与视觉 E2E 断档**：`styles.ts` 用 `:has(> [data-slot])` 覆盖 DSH 宿主容器，上游多包一层 `.heroWorkspaceRow` 即 0 命中或错层退化（`BUG-642 → 657`），但测试只对 CSS 源码跑 `readFileSync` 正则；且唯一启真 Chromium 的 `client-load.entry.mjs` 仅驻守 `nightly.yml`，未覆跨宿主选择器活 DOM 命中率、通用几何不变量、`350px/390px` 窄屏与暗色 `@media print`。
3. **测试组织与多端状态组合盲区**：按 `BUG-*` 编号持续堆砌补丁回归使比例反弹至 `2.34×`，同时跨 `{web, desktop} × {macos, windows} × {blank, active-lead, panel-open}`、重入 wrapper（`BUG-664`）及并发目录挑选（`BUG-644/665`）缺少固定维度的矩阵与通用状态扰动不变量检查。

## Decision

落地**六位一体的 UI/UX 变动不变量防线（v3）**，用编译器硬卡点、真实浏览器物理几何神谕、永恒 UI 扰动契约与 7 维宿主能力矩阵替代「事后按 BUG 编号补丁式加测试」：

1. **M1 编译器唯一门面（Choke Points）与 3 条语义护栏（[`semantic-guardrails.test.mjs`](../../../tests/checks/repo/semantic-guardrails.test.ts)）**：
   - 将 [`rightbar-nav.ts`](../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts) 补齐 `closePanelUnchecked` / `openHub` / `openConfigTab`，收拢 [`index.ts`](../../../packages/deep-research-pack/src/client/index.ts) 旁路调用，保留各 client 模块 `<= 500` 行上限；
   - 在 [`styles.ts`](../../../packages/deep-research-pack/src/client/contract/styles.ts) 同源导出 `COCKPIT_HOST_OVERRIDE_SELECTORS` 作为跨宿主 CSS 选择器唯一事实源；
   - 基于真实 `ts.TypeChecker` 新增 `uiChokePointBypass`（禁绕过唯一门面直调 `selectPanel` / `openSession` / `archiveSession` / `openDirectoryPicker` / `openTab`）、`localeInIoEffect`（禁将 `t` 放进含异步 I/O 的 `useEffect` 依赖数组）、`unsafeOnClickArg`（禁 `onClick` 直传非 `Event` 形参函数），并配虚拟 `.ts`/`.tsx` 负控。
2. **M2 真实 Chromium 物理几何神谕、活 DOM 选择器命中率门与 PR 条件工作流**：
   - 新增纯函数几何裁决器 [`viewport-geometry.mjs`](../../../checks/lib/harness/viewport-geometry.ts) 及单测 [`viewport-geometry.spec.mjs`](../../../tests/run/harness/viewport-geometry.spec.ts)（涵盖水平溢出/压扁、`elementFromPoint` 遮挡、`selectorHits`、`popoverInViewport` 与 RGB/相对亮度/`@media print` 对比度）；
   - 不新建慢脚本，直接接入 [`client-load.entry.mjs`](../../../checks/smoke/client-load.entry.ts)：审计 `blank-hero`（含 `390×844` 与 `350×844`）与 `method-library` `COCKPIT_HOST_OVERRIDE_SELECTORS` 活 DOM `>= 1` 命中、终稿滚动后 TOC 视口内可达、`defaults-panel` 通用物理几何、`method-library` `{1280×720, 1024×600, 480×800}` 三视口几何及暗色模式 `@media print` 对比度；
   - 新增条件工作流 [`.github/workflows/client-ui.yml`](../../../.github/workflows/client-ui.yml)，仅当 PR 触及 `src/client/**`、`styles`、导出简报或 `client-load.entry.mjs` 时门禁真 Chromium 物理检查。
3. **M3 永恒 UI 扰动契约 + 7 维宿主能力矩阵 + 客户端预提交精准路由**：
   - [`ui-perturbation-contract.spec.mjs`](../../../tests/cockpit/shared/ui-perturbation-contract.spec.ts) 以跨 `src/client` 子域的 **P1–P5 五项永恒不变量**（途中切语言不断流保草稿、布局切换保页码与即时 Toast、非破坏性预填环、异步并发兄弟隔离与切工作区清旧状态、唯一门面全离场通道拦截）验证交互耐受度；
   - [`host-capability-matrix.spec.mjs`](../../../tests/cockpit/client/host-capability-matrix.spec.ts) 基于真 `createDshClientBench` 验证 `{web, desktop} × {macos, windows} × {blank, active-lead, panel-open}`、`session.new` 包装重入隔离（`BUG-664`）、目录能力回退与子会话观察归属/挂载分离；
   - 更新 [`change-scope-route.mjs`](../../../checks/lib/harness/change-scope-route.ts) 令 `src/client/**` 提交前自动路由上述客户端不变量契约。
4. **M4 高危接缝登记与收口纪律**：
   - 在 [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md) 建立 `§5.2 高危接缝登记表`，在 [`docs/testing.md`](../../../docs/testing.md)、[`docs/guides/dev-loop.md`](../../../docs/guides/dev-loop.md) 与 [`reviewing-a-delivery`](../../../.agents/skills/reviewing-a-delivery/SKILL.md) 明确**禁止以源码 CSS 正则代替真浏览器布局闭环**、禁止继续按 `BUG-*` 编号堆叠散装回归文件，已有缺陷通过增强正交矩阵/不变量承接。

## Alternatives considered

- **为每次 UI 改动新增独立 Playwright E2E 脚本**：受 `smoke-cost-budget` 与 D60 约束否决，慢脚本膨胀会拖垮提交反馈；复用单一 `client-load.entry.mjs` Chromium 生命周期注入通用几何神谕是零新增启动成本的最优解。
- **在客户端包内用 ESLint/字符串正则静态拦截样式与接口旁路**：正则无法识别别名变量或类型窄化（易误报/漏报）；利用既有 `ts.TypeChecker` 管线新增三条语义护栏零新工具链成本。
- **只写散文 Checklist 要求开发/AI 改 UI 时自查**：v2 已证明在较大改动量下纯散文规则失效；必须靠编译器护栏 + 真 Chromium 几何裁决 + 条件 PR CI 自动卡住。

## Verification

- **M1 语义护栏与负控**：`TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.tsx.json" node --import tsx/esm --test tests/checks/repo/semantic-guardrails.test.ts` → `4/4 PASS`（三条新规则在现行 `src/` 零误报，虚拟 `.ts/.tsx` 负控全部精准命中）。
- **M2 纯几何裁决单测**：`node --test tests/run/harness/viewport-geometry.spec.ts` → `5/5 PASS`。
- **M2/M5 真 Chromium `BUG-657` 先红后绿实证**：
  - **红灯**（临时将 `styles.ts` `HERO_OPTIONS_NARROW_RULES` 首行退化为 `:has(> [data-slot="${RESEARCH_HERO_OPTIONS_SLOT}"])` 后跑 `node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home --port 3109`）：退出码 `1`，捕获 `FAIL 空白首屏 350×844 窄视口 Hero 偏好入口无右裁切且可达（BUG-642/657）（right=327/350 hit=true）`（父容器缺失换行规则致控件行宽度被压扁至 `<= 20px`）；
  - **绿灯**（恢复 `:has(> * > [data-slot="${RESEARCH_HERO_OPTIONS_SLOT}"])` 重跑同命令）：退出码 `0`，输出 `client-load.entry: ALL PASS`，含 `blank-hero 5/5 命中`、`390×844 (right=367/390 hit=true)`、`350×844 (right=327/350 hit=true)`、`defaults-panel 14 controls ok`、`method-library 1/1 命中`、`method-library-1280x720 (9 controls ok)`、`1024x600 (9 controls ok)`、`480x800 (6 controls ok)` 与 `19 samples ok` 打印对比度全部通过。
- **M3 永恒扰动 / 宿主矩阵 / 类型棘轮 / 镜像路由**：`TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.tsx.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/shared/ui-perturbation-contract.spec.ts tests/cockpit/client/host-capability-matrix.spec.ts tests/checks/test-infra/pack-mirror.test.ts tests/checks/harness/change-scope-route.test.ts tests/checks/test-infra/tests-typecheck.test.mjs` → `36/36 PASS`（含 `tsconfig.tests.json` 与 `tsconfig.tests-client.json` 双面零新增 `checkJs` 诊断）。

## Consequences

- `packages/deep-research-pack/src/client/` 任何新引入的门面旁路、异步 `useEffect` 依赖 `t` 导致的切语言断流、或错绑 `MouseEvent` 的 `onClick` 均在 `pre-commit` / `L0` 编译器阶段直接拦截。
- 上游 DSH 宿主若再更改 DOM 包裹层级或破坏响应式/打印布局，`.github/workflows/client-ui.yml` 与 `client-load.entry.mjs` 会在真 Chromium 上直接红灯，不再出现「源码 CSS 正则绿、浏览器实跑废」的假绿逃逸。
- 调研 _backlog/_archived/research/ui-ux-change-bug-prevention/（`_backlog/_archived/research/ui-ux-change-bug-prevention/README.md`） 随本 Note 毕业归档。

## Related

- 前置体系：[质量工程架构升级 v2 Note](../../archived/testing/2026-12-05-quality-architecture-v2.md)
- 触发根因批：[BUG-640..656 批](../../archived/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md) · [BUG-657..679 批](../../archived/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)
- 活文档承接：[testing.md §2.7](../../../docs/testing.md) · [client-ui.md §5](../../../docs/contracts/client-ui.md) · [dev-loop.md](../../../docs/guides/dev-loop.md)
- 毕业调研归档：ui-ux-change-bug-prevention（`_backlog/_archived/research/ui-ux-change-bug-prevention/README.md`）
