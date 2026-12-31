# Agent Note: 开题默认弹窗与方法库局部 UX/UI 精细化调优

Status: implemented

## Problem

「本项目开题默认」（`DefaultsModal` / `DefaultsPanel` / `DefaultsButton`）与「方法库」（`ResearchHubPanel` / `MethodLibraryView` / 8 视角弹窗）的信息架构与交互轮廓已经成熟，但首次用户理解和无障碍选择层面仍存在高频微摩擦：

1. **开题默认弹窗**：DSH 原生 `Modal` 默认 `380px` 宽且无纵向滚屏兜底，在窄屏或打开告警横幅时拥挤；「由 Lead 判断」「字段省略」「研究方法按每次问题从统一方法库自动推荐 Top-3」与底部重复脚注混杂工程术语；`深度` 藏在下拉菜单里不可一瞥对比；`来源` 浅灰无边框胶囊与「本地」一词含义模糊；绿底 `已保存 · v0` 条带来版面跳动且误清空后无后悔药；表单标签未绑定 `htmlFor` / `aria-describedby`。
2. **方法库与 8 视角弹窗**：副顶栏「保存交方法编辑」、按钮「在工作台继续」、旧条目「路由头召回」及表单「HITL1」透出内部机制黑话；点击编辑先拦在空白「访谈」页签（需多点一步才能直接改字段）；左侧无数量提示、切「内置参考」时顶部搜索栏消失导致列表整体上跳 31px、且不支持 `↑/↓` 键盘漫游；宽屏正文无行宽上限，长分号清单糊成整段文字；缺少从详情页直接用该方法起题的快捷入口；8 视角参考弹窗同样被默认 `380px` 锁成狭长单列。

## Decision

在**零改动盘上 Schema（`research-defaults.json` / `method-library.md`）、零改动 `vendor/dsh/`、保留既有布局轮廓与 `源自 drt_*` 磁盘溯源**前提下，落地红蓝对抗收敛的 **17 项局部调优（V2-1–V2-10 + S1–S7）**（预研与原型见归档研究题 `_backlog/_archived/research/defaults-and-methods-ux-polish/` 与归档卡 [2026-12-31-defaults-and-methods-ux-polish](../../../_backlog/_archived/settled_issues/2026-12-31-defaults-and-methods-ux-polish.md)）：

1. **开题默认（[DefaultsModal.tsx](../../../packages/deep-research-pack/src/client/defaults/internal/DefaultsModal.tsx) · [DefaultsPanel.tsx](../../../packages/deep-research-pack/src/client/defaults/internal/DefaultsPanel.tsx) · [SelectMenu.tsx](../../../packages/deep-research-pack/src/client/defaults/internal/SelectMenu.tsx) · [DefaultsButton.tsx](../../../packages/deep-research-pack/src/client/defaults/internal/DefaultsButton.tsx) · [defaults.module.css](../../../packages/deep-research-pack/src/client/defaults/defaults.module.css)）**：
   - `DefaultsModal` 以双类名高优先级（`.modalDialog.modalDialog` / `.modalContent.modalContent`）放宽至 `min(440px, 100%)` 并补 `max-height: 100%; overflow-y: auto`；
   - 去黑话与去重复脚注，建立对称分工句（`管深浅、形态与信源` ↔ 方法库 `管怎么查和写`），顶部方法条展示 `BUILTIN_PREFERENCES.length + custom` 真实总数并经 `displayNameOf` 国际化；
   - `深度` 升级为 DSH 原生 4 档 `<SegmentedControl>`（`box-sizing: border-box; display: grid` 规避上游 `content-box + 4px padding` 造成的 +8px 横向溢出），支持鼠标/键盘悬停预读与 1 行动态说明；
   - `输出形态` + `目标读者` 对齐双列；`目标读者` 非空提供内联 `×` 一键清空（并在 `pending` 期间跳过陈旧快照短路，避免 blur 与清空并发丢写）；
   - `来源类型` 以 `0.5px` 极淡分隔线区隔，统一原生 `<Pill>` + 轻描边（`自动` 中性激活、6 项多选品牌淡底 + `✓`），`本地` 消歧为 `本地文件`，滑过/聚焦 1 行回显各来源说明；保留 `BUG-476` 语义（点 `来源 › 自动` 仅清 `families`，保留权威/时效）；
   - 非自动控件轻着业务蓝微边；底部固定单行状态槽展示人话回读（复用导出函数 `defaultsSummaryItemsOf`）+ 清除成功后 6 秒可「撤销」（先 `await store.clear` 核验挂载态/会话一致/成功清零后再启撤销，失败时回滚读者输入并维持独立告警横幅 `data-testid="defaults-receipt"`）；补齐 `<label htmlFor>` / `aria-describedby` 与控件禁用清零预览；
   - `DefaultsButton` Tooltip 补入当前默认方法（保留 `BUG-462` 不挂原生 `title`），`max-width: 220px → 260px`。
2. **方法库与 8 视角（[ResearchHubPanel.tsx](../../../packages/deep-research-pack/src/client/research-hub/internal/ResearchHubPanel.tsx) · [MethodLibraryView.tsx](../../../packages/deep-research-pack/src/client/method-library/internal/MethodLibraryView.tsx) · [views.tsx](../../../packages/deep-research-pack/src/client/method-library/internal/views.tsx) · [store.ts](../../../packages/deep-research-pack/src/client/method-library/store.ts) · [apply.ts](../../../packages/deep-research-pack/src/client/apply.ts) · [text-fold.ts](../../../packages/deep-research-pack/src/lib/shared/text-fold.ts) · [library.module.css](../../../packages/deep-research-pack/src/client/method-library/library.module.css) · [hub.module.css](../../../packages/deep-research-pack/src/client/research-hub/hub.module.css)）**：
   - 全链去黑话并 day-one 同步 [zh.ts](../../../packages/deep-research-pack/src/client/locales/zh.ts) / [en.ts](../../../packages/deep-research-pack/src/client/locales/en.ts) / [zh-v55.ts](../../../packages/deep-research-pack/src/client/locales/zh-v55.ts) / [en-v55.ts](../../../packages/deep-research-pack/src/client/locales/en-v55.ts)（零 `client-vocab.ts` 禁词、零英文 CJK 泄漏）；
   - 左栏换用 DSH 原生 `<SegmentedControl>`（带数量标、`min-width: 0` 窄栏防裁切）、固定 31px 顶部槽（我的库搜索+内联 `×` / 内置参考轻导语，切换 0px 跳动）、阅读态 `↑/↓` 键盘漫游（带修饰键、编辑态与窄屏焦点守卫）、列表微标（`★ 默认` 与缺摘要 `缺摘要`）；
   - `store.beginEdit(entry, { stage?, focusField? })` 默认直入 `'form-check'`（`MethodCoachPanel` 保持后台挂载、顶部「访谈」页签随时可切）；旧条目全缺或半缺摘要（`summary` / `whenToUse` 任缺其一）统一展示友好引导条与 **`补填摘要 →`** 并自动聚焦实际缺失栏；
   - 详情页新增共享 `StartWithMethodButton`（**`用此方法起题`**），经 `ResearchHubPanel` 复用 `startResearch(buildMethodDraftInstruction(name, t), activeWorkspaceCwd)` 仅预填新研究草稿、绝不自动发送（严守 D18，英文界面亦透传 canonical 中文方法名）；
   - 正文限宽 `760px` 极简编辑风纵向分区（仅 `不承诺` 轻边界区）；在 [text-fold.ts](../../../packages/deep-research-pack/src/lib/shared/text-fold.ts) 新增纯只读、括号感知的 `splitDisplayClauses(text)`（按顶层中/英文分号折为要点列表，跳过 `（）()`/`「」`/`《》`/`【】[]` 内分号，零改动原文与盘上存储）；
   - `SourceSelectionView` 保持三段同时可见且首帧只读预展首条内置模板（零 `draftDirty`，直接取消零 `window.confirm`）；
   - 8 种内置分析视角参考弹窗放宽至 `min(760px, 100%)` 恢复双列网格并补充定位副标题 `hubLensesModalSubtitle`。
3. **CSS 棘轮同步收紧**：两份改动样式表（`defaults.module.css`、`library.module.css`）的全部 `:hover` 规则统一迁入 `@media (hover: hover)`，并在 [design-system-contracts.spec.ts](../../../tests/cockpit/client/design-system-contracts.spec.ts) 将两文件的 `unguardedHover` 棘轮清零（`3→0`、`1→0`），同步压降 `library.module.css` 的 `border1px`（`10→8`）与 `badRadius`（`2→1`）。

## Alternatives considered

红蓝对抗审查实证排雷并明确否决以下 4 项加噪/踩雷方案（同时记录 `LensesView` 的克制留白）：

- **在 `SelectMenu` 的 `MenuItem.label` 中渲染双行 `ReactNode`**：实查 `vendor/dsh` `Menu.module.css` 对 `.itemLabel` 强制 `white-space: nowrap; overflow: hidden; text-overflow: ellipsis`，塞双行节点会直接被截断破版；改为单行精炼菜单项 + 控件下方 1 行动态说明。
- **在目标读者下方堆 3 枚示例胶囊 & 用灰底卡片包住来源区块**：实测显著拉高弹窗并制造「卡片套卡片」视觉噪音；改用原生 placeholder + 非空内联 `×` 清空，以及 `0.5px` 极淡分隔线区隔来源组。
- **将方法库四字段改为 2×2 网格卡片并加 `01–04` 编号 / 列表底提示**：方法正文（如 `投研尽调-示范`）各字段长度极不均匀，2×2 格会造成大片留白与折行碎裂，编号与底部提示纯属冗余；改用 `760px` 限宽编辑风纵向分区与纯只读括号感知分号折条。
- **修改 `LensesView.tsx` 隐藏 `lens.id` 标签**：8 视角参考页本身已清晰呈现视角定位，`LensesView.tsx` 保持不动，仅由外层 `ResearchHubPanel.tsx` / `hub.module.css` 放宽弹窗至 `760px` 并补充定位副标题。

## Verification

- **双轴隔离审查（Fresh-Context Spec + Standards）**：发现 `1 Blocker / 2+4 Major / 5+7 Minor` 全部闭环修复——包括 `docs:gen` 同步 `cockpit-registry.generated.md`、补全半缺摘要一致入口与 `methodsClearDefaultTitle`、修复 `pending` 期间读者内联清空竞态、将 `store.clear` 撤销槽收口为 `await` 成功后开启并失败回滚读者草稿、收紧键盘漫游与窄屏焦点守卫、消除 `defaults-panel-confirm.spec.ts` 新增 `as` 断言与补充 5 组边界/负控单测。
- **L0 静态 / 测试 / 门禁**：`pnpm docs:gen && pnpm docs:check`、`pnpm build`、`node tools/release/export-dist.ts`、`pnpm verify`（39/39 全绿）、`pnpm test`（383/383 文件、3,563/3,563 用例全绿，含 `pnpm test:vendor` 14/14 文件 41/41 用例与收紧后的 `design-system-contracts.spec.ts`）、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（0 clones，552 文件）、`pnpm release:check` 全绿。
- **L1/L2 真浏览器与装配冒烟**：更新 [client-load-audit.support.ts](../../../checks/smoke/client-load-audit.support.ts) 适配原生 `<SegmentedControl>` 选择器后，`checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home` ALL PASS（在 1280×720 / 1024×600 / 480×800 / 390×844 / 350×844 实证零溢出、零裁切、零错误，`defaults-panel` 17 controls ok、`method-library` 12/12/9 controls ok、真实 `/research-defaults` 写盘与 `unset` 恢复全过）；`checks/smoke/preset.e2e.ts` PASS。

## Consequences

- **所得**：首次用户打开「本项目开题默认」即可 3 秒看懂定位与每档深度/来源含义，无惧点错（6 秒一键撤销）且无需在 380px 窄框内挤看；进入「方法库」零内部黑话、编辑一步直达表单、老条目一键补填摘要、看中方法直接预填起题、8 视角双列全景可读，且 `defaults.module.css` 与 `library.module.css` 实现无保护 `:hover` 归零。
- **代价与后续**：`snapshot-replay.entry.ts` 因本机活跃 dev 通道持有 `runtime/harness-home/channel-start.lock`（PID 66723）未强制清锁重跑，但本次零改动任何角色 prompt/preset/worker/Host 工具面；业务体感验收留待用户在桌面端实操抽查。

## Related

- 现行合同：[client-ui.md](../../../docs/contracts/client-ui.md)
- 承接：[project-research-defaults](./2026-11-12-project-research-defaults.md) · [v7-final-ux-architecture-closure](./2026-12-15-v7-final-ux-architecture-closure.md) · [non-dsh-ux-polish-wave1](./2026-12-31-non-dsh-ux-polish-wave1.md)
- 归档卡与研究题：[2026-12-31-defaults-and-methods-ux-polish](../../../_backlog/_archived/settled_issues/2026-12-31-defaults-and-methods-ux-polish.md) · `_backlog/_archived/research/defaults-and-methods-ux-polish/`
