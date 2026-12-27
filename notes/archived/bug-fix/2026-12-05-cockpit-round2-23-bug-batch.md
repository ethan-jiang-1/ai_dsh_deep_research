# Agent Note: 驾驶舱第二轮 UI/UX、Hub 守卫、分屏 TOC 打印与跨会话闭环批（BUG-657…679）

Status: implemented
Archived: 2026-12-27

## Problem

第二轮 UI/UX 审查与实操排查新增的 23 张缺陷卡（`BUG-657`–`BUG-679`）在 `packages/deep-research-pack/src/client` 与 `packages/deep-research-pack/src/lib/run/deck-html.ts` / `packages/deep-research-pack/src/lib/run/run-version.ts` 上聚为六个根因簇：

| 簇 | 卡 | 已证根因 |
|---|---|---|
| 0 启动重入崩栈 | 664 | `startResearch`（`undefined` 工作区分支）直接调用被 `installSessionNewOwnership` 劫持的 `uiWorkspace.startSession`，引发无限递归 `Maximum call stack size exceeded` 并吞掉预设 prompt |
| 1 首屏 / 目录 / 默认配置 | 657 / 665 / 666 / 667 | ① `styles.ts` `:has(> [data-slot])` 未命中 `ConversationRoot` 的中间包裹层 `.heroWorkspaceRow`（须 `> * > [data-slot]`）且写死 `margin-left: 0` 破坏桌面右对齐；② `DirectoryBrowseDialog` 缺 `crumbs` 面包屑无法脱离 `$HOME` 且首载报错无「不可用 / 重试」；③ `DefaultsPanel` 把 `state.pending` 计入整组 `controlsDisabled`，受众 `onBlur` 写盘期间吞掉信源 Pill 点击且 Clear 不清本地受众；④ `defaults.module.css` `.rowFlex` 不换行将 `300px` 右栏目标读者输入框压扁 |
| 2 侧栏守卫 / 折叠反馈 / `/` 命令搜索 | 660 / 676 / 677 / 678 / 679 | ① 侧栏行归档与整理 stale 对话绕过 `canLeaveActivePanel` / `guardLeave`，拒离时仍调 `archiveSession` 并弹假 Toast；② `workspace.add` 快捷键与「添加研究目录…」缺 Hub 离场守卫；③ 工作区切换单次点击双调 `guardLeave` 且外部删目录被动 `useEffect` 误弹确认并留死路径；④ `!wide` 折叠态把反馈写进仅宽屏挂载的 `noticeBar`，既丢失当刻反馈又在展开后回放；⑤ `/research-defaults` 先按内部英文名走 `baseFn` 过滤再映射本地化标题 |
| 3 Hub / 方法库 / Runs / Coach | 658 / 659 / 661 / 662 / 663 | ① `coach.tsx` 与 `MethodLibraryView` 将随语言重分配的 `t` / `onCoach` / `onError` 放进流/会话 `useEffect` 依赖，切换语言隐藏正在访谈的 Coach 宿主并重启流；② `operationUnknown` 被 `leaveStatusRef` 误判为 `blocked-saving` 且缺显式解锁按钮，永久锁死 Hub 离场；③ `RunsView` 按同 slug 匹配活会话投影覆写 `archive/` 与 `_abandoned/` 历史卡；④ `workbenchMain` `overflow: hidden` 且访谈态网格锁高在窄/矮视口压扁 `.coachHost`；⑤ `ResearchHubPanel` 切工作区不清旧列表且无 `mainMountedSessionId` 时打开孤立终稿跳过 `openSession` |
| 4 终稿工具栏 / 预填 / TOC / HTML 打印 | 668 / 669 / 670 / 671 | ① `FinalToolbar`「分屏看状态 / 过程」直调 `tab.actions.openTab` 绕过跨窗格去重；② `prefillActionOf` 将 `copyText === prefilledCopy` 排在 `current === ''` 前且 `EMPTY_DRAFT_HOOK` 返空串、`skip` 前调 `toggleFullscreen`，发送/清空后永久失效；③ 非全屏 `<FinalToc>` 放在 `.body` 顶部，向下滚动后在视口外展开；④ `deck-html.ts` `@media print` 未重置深色 `:root` 颜色变量，深色模式打出白底浅字 |
| 5 队员跳转 / HITL 防遮挡 / v2 Rerun / 里程碑重入 | 672 / 673 / 674 / 675 | ① 队员子会话内 `openFinal` / `openEvidence` 把 `leadSessionId` 当成 `expectedSessionId` 等待挂载导致 600ms 超时，且 `ResearchFinalTab` 只读 `props.sessionId`；② 全屏或 `<768px` 窄视口下 HITL `revealStatusTab` 把 `100vw` 右栏盖在 `QuestionComposer` 上；③ `useStatusFeed` 只在 `'rerun-in-progress'` 掩盖旧交付（漏 `'pending-hitl2'`），且 `ResearchHeaderPill` 根本不读 `question.md` rerun 声明；④ `research-turn` 按 `(kind, path)` 去重未排除 `failedCallIds`，同回合写入 `protocol.json` / `review.md` 失败后重试被吞 |

## Decision

- **664 拆开包装器与直接调用通道**：`packages/deep-research-pack/src/client/contract/session-start-ownership.ts` 用 `WeakMap` 记住每个 `uiWorkspace` 的原始 `startSession` 并提供 `startSessionUnwrapped` 与可重入守卫 `inBareStart`，`packages/deep-research-pack/src/client/index.ts` 中 `startResearch` 一律走原始句柄；原生空白菜单仍走拦截逻辑，二者再不自环。
- **657 精确匹配两层包裹边界 + 保留桌面右对齐**：`packages/deep-research-pack/src/client/contract/styles.ts` 按真实 DOM 结构改为 `:has(> * > [data-slot="..."])` 让 `.heroWorkspaceRow` 换行，选项外层 `:has(> [data-slot="..."])` 只放开收缩而不清零 `margin-left: auto`。
- **665 / 666 / 667**：`packages/deep-research-pack/src/client/contract/directory-browse.ts` 与 `packages/deep-research-pack/src/client/start-and-chrome/DirectoryBrowseDialog.tsx` 消费 DSH `crumbs` 渲染可点击路径链与 `..` 回退并暴露不可用/重试态；`packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx` 仅因 `loadBlocked || unknownKeysPresent` 整体禁用，写盘期间由 store FIFO 串行排队并从当前 input 值组装命令、Clear 同步清空受众草稿；`packages/deep-research-pack/src/client/defaults/defaults.module.css` 让 `.rowFlex` 换行并用 `.audienceGroup` 保持受众标签与输入框成组。
- **660 / 676 / 677 / 678 / 679 收口共享边界**：`packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts` 与 `packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx` 让行归档、批量清理 stale、加工作区快捷键及按钮全部先过 `canLeave`；工作区点选统一单一守卫调用，并拆出不经 `guardLeave` 的被动和解回调 `onReconcileWorkspacePath`；`Toast` 移出 `!wide` 分支消除陈旧反馈延迟回放；`packages/deep-research-pack/src/client/start-and-chrome/research-commands.ts` 非空查询先向 `baseFn` 取未过滤条目（剥开空查询组头、本地化后）再走上游 `rankByName` 匹配中英与别名。
- **658 / 659 / 661 / 662 / 663**：`packages/deep-research-pack/src/client/method-library/coach.tsx` 与 `packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx` 用 `ref` 持稳回调与 `t`，不再因语言切换重连或隐藏宿主；`leaveStatusRef` 把 `operationUnknown` 归入 `confirm-discard` 并新增显式「忽略并解锁」按钮；`packages/deep-research-pack/src/client/research-hub/RunsView.tsx` 仅 `run.location === 'active'` 允许活会话 HITL 覆写与主按钮升格；`packages/deep-research-pack/src/client/method-library/library.module.css` 开放 `.workbenchMain` 纵滚与 `.coachHost` 最小高度；`packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx` 切工作区即刻清目录进入 loading 并按 `hasMainViewInfo` 正确识别无主归档先调 `openSession`。
- **668 / 669 / 670 / 671**：`packages/deep-research-pack/src/client/contract/rightbar-nav.ts` 与 `packages/deep-research-pack/src/client/contract/startup.ts` 支持 `revealStatusTab(expectedSessionId, { preferNewPane, avoidFullscreenOcclusion })` 并注入给 `ResearchFinalTab`；`packages/deep-research-pack/src/client/contract/prefill.ts` 将空草稿判定前置、将 `EMPTY_DRAFT_HOOK` 改为返回 `null`、`skip` 抢先于退全屏且在草稿变空时归零 `prefilledCopy`；`packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx` 把非全屏 `<FinalToc>` 固定在 `FinalToolbar` 与 `.body` 之间（限制清单最大高并支持内部滚动）；`packages/deep-research-pack/src/lib/run/deck-html.ts` 在 `@media print` 下显式重覆白底深字变量。
- **672 / 673 / 674 / 675**：`openFinal` / `openEvidence` 分离资源归属 `sessionId` 与可选挂载断言 `expectedSessionId`（同跨会话切换仍严等目标挂载），`ResearchFinalTab` 优先读 URI 解析出的 `file.sessionId`；HITL 显性化在桌面显式全屏自动退出全屏至分栏态、在 `<768px` 已收起态不强行盖住问卡，并在全屏状态页 HITL 横幅提供「前往对话作答」；`packages/deep-research-pack/src/lib/run/run-version.ts` 暴露 `isRerunPendingDelivery` 供 `useStatusFeed` 与 `ResearchHeaderPill` 共用，覆盖运行期与 HITL2 待审期；`packages/deep-research-pack/src/client/research-status/research-turn.ts` 在 `(kind, path)` 去重时忽略 `failedCallIds` 已记录的失败调用。

## Alternatives considered

- **664 直接禁止 hook `uiWorkspace.startSession`**：原生点击左侧「+ 新会话」仍需落入研究开跑与工作区检查，去掉 hook 会破坏 `BUG-646` 语义；用 `WeakMap` 保存原始句柄是最窄方案。
- **666 允许输入框在 pending 期间并发发两条修改而不排队**：`DefaultsStore` 已有基于 `expectedRevision` 的 FIFO 串行写队列，放开兄弟控件完全无需重写锁模型。
- **670 打开目录时强行把 `.body` 滚回 `scrollTop = 0`**：会打断长报告读者的当前阅读锚点，放在工具栏与 `.body` 之间作为受限高度抽屉可原地开合跳节。
- **673 在 `<768px` 收到 HITL 时直接强制关掉用户正在读的右栏**：若用户本来就在 `<768px` 查看状态/终稿，直接强关略突兀；故区分「已收起 → 不主动展开遮挡」+「已打开全屏态 → 横幅提供明确退出直达问卡」。

## Consequences

- 新增共享类级永久守卫 `tests/cockpit/shared/research-bugs-657-679.spec.ts`（覆盖全部 23 卡正反控，23 条 `--test-name-pattern "BUG-NNN"` 单卡可重放），并在 `tests/cockpit/client/research-bugs-640-656.spec.ts` 同步更新 `BUG-657` 对应的 `.heroWorkspaceRow` 选择器期望。
- 同批更新 `tests/fixtures/guard-ledger/ledger.json`、`tests/fixtures/asset-ledger/ledger.json`、`tests/INDEX.generated.md`、`docs/reference/cockpit-registry.generated.md`、`docs/reference/package-catalog.generated.md` 与 `docs/contracts/client-ui.md`。
- 全量包构建、`pnpm typecheck`、`pnpm lint`、全量 `pnpm test`（2517 pass / 0 fail）、`tests-typecheck`（新测试零 checkJs 诊断）、真浏览器冒烟（`client-load.entry.mjs` / `cockpit-locale.entry.mjs` / `product-boot.entry.mjs`）及 Playwright Chromium 实测几何（`BUG-657` / `BUG-662` / `BUG-667` / `BUG-670` / `BUG-671`）全部通过。
- **明写的验证边界**：`BUG-673` `<768px` 与全屏 HITL 防遮挡链路经 `createRightbarNav` + `ResearchStatusTab` 组件与 vendor `SidebarRight` 契约验证，未另起 live LLM 在浏览器里走完一轮真 HITL 阻塞场景；23 张缺陷卡均已 `已修` 归档至 `_backlog/_archived/fixed_bugs/`。
