# Agent Note: TS 对齐 + DSH 0.2.2 后第五轮 UI/UX 探索批（BUG-727…757）

Status: implemented
Archived: 2026-12-27

## Problem

本轮由用户显式授权，在 `ts-01`/`ts-02`/`ts-03` 的 TypeScript 对齐与 DSH 0.2.2 `dsh-v0.2.2-rc.5` 升级之后，用探索性测试（E1–E6）对研究驾驶舱做一次 P0/P1 缺陷普查。真实通道（127.0.0.1:3083）上覆盖 zh/en、亮/暗、1280/1024/768/600/390/350，并配合工件损坏、目录选择挂起、冷启动投影未热、移动抽屉、打印/导出等状态注入。

共立 31 张卡（`BUG-727`–`BUG-757`），聚为六簇：

| 簇 | 卡 | 已证根因 |
|---|---|---|
| 0 TS 对齐后的真浏览器门禁 | 727 / 757 | tsx/esbuild `keepNames` 会给 `page.evaluate`/`addInitScript` 的回调注入 `__name`，页面上下文没有该 helper；`client-load.entry`/`cockpit-locale` 在注入时钟处直接崩；无凭据 home 的“开始使用”mask 未被无条件关闭 |
| 1 状态页首帧与图注意力 | 728 / 729 / 730 / 731 / 732 | `scanSettled` 未参与 brief 首帧；`attentionOf` 不消费已交付事实；DAG 固定像素宽；`reentry` 只看交付锚点；矩阵未排除缺口卡 |
| 2 终稿精读台 | 733 / 734 / 735 / 736 / 737 / 738 | print 无 `@media print` 收口；分屏先 split 再发现 fullscreen 未退；文件树 final 打开未走单例去重；行标题无 title；`startResearch` 复用 method-coach blank；native directory picker 无超时 |
| 3 Hub / 方法库 / 默认 | 739 / 740 / 741 / 742 / 743 / 744 | orphan 折成 archive 文案；clear 回执用 pre-delete revision；Hub 空态无 workspace 作用域；Esc 与脏草稿守卫不一致；researchRun 投影未热即归 other chat；question 缺失时方法库名冒充“查清什么” |
| 4 文本与 a11y | 745 / 746 / 747 / 752 / 753 / 754 | claim 引文与方法预览裸出 `**`；EN tab 标签被关闭钮裁切；活动流裸出 markdown 链接且交付声明无对象；8 个透镜按钮同名；胶囊 hover 文案与点击目标不一致 |
| 5 窄栏与 readiness | 748 / 749 / 750 / 751 / 755 / 756 | 350px Hero 标题被裁；1024 队员计数/矩阵右列不可达；未绑定空态自相矛盾；readiness v1 非法被写成 missing/unreadable；分屏引用再拆 287px |

## Decision

- **727 / 757**：`pinBrowserClock` 改为注入 `pinnedDateProxyScript(offset)` 字符串；`pinBrowserClock` 与新页面统一注入 `globalThis.__name = globalThis.__name || ((fn) => fn)` 垫片；`client-load` 无条件关闭凭据引导；`cockpit-locale` 使用同一垫片。`cockpit-locale` 由 3/8 → 8/8，`__name` 类不再出现在真浏览器入口。
- **728 / 729 / 731 / 732**：`status-state` 增加 `scanStarted`，首帧只在 `scanStarted && !scanSettled && face===null` 时渲染 loading brief；`attentionOf(..., { delivered })` 对已交付 run 返回空；`TrackRail` 回边环要求 `faceVersions >= 2`；`foldEvidenceMatrix` 排除缺口卡并新增 `gapCards`，`useStatusFeed` 证据计数同步排除。
- **733 / 734**：`ResearchFinalTab.module.css` 增加 `@media print`（隐工具栏/横幅/TOC/inspector、展开滚动容器）；`styles.ts` 增加 `installFinalPrintStyles`，隐藏宿主侧栏/对话并把右栏面板展开为全宽；`ResearchFinalTab` 的“分屏看状态”在全屏态先 `toggleFullscreen()` 再 split。
- **736 / 737 / 738**：侧栏行标题补 `title={item.title}`；`shouldForceNewResearchSession` 在活动会话为 `method-coach-*` 时走 `remote.session.create` 新建；`pickDirectoryPath` 加 8s 有界超时，超时按 unavailable 走 browse，无 browse 显式报错（文案经字典）。
- **739 / 740 / 744**：orphan 徽标按 `run.location` 分流为 `hubReadonlyOrphan`；`runWrite` 成功后的回执 revision 取刷新后快照；`ProtocolCard` 的 question 缺失显示 `statusProtocolQuestionMissing`，不再回退方法库名。
- **745 / 746 / 752 / 754**：`text-fold` 新增保留换行的 `stripInlineMarkdown`，claim 引文、方法库预览/summary 与活动行统一走它；`present` 行带可读对象；透镜按钮 `aria-label` 拼入透镜名。
- **747**：EN 主 tab 标题缩短为 `Status`/`Report`（tab 条 100px + 关闭钮宽度），compact 视图的核查清单标签去计数（计数仍在视图内）；`web-ui-nav`/`cdp-probe`/`snapshot-replay` 同步接受短标签。
- **748–756**：本轮只完成发现与分诊，修复留待下一轮（350px Hero、1024 队员计数/矩阵、未绑定空态、胶囊 hover、readiness invalid 明细、分屏引用再拆）。

## Alternatives considered

- **用 `TSX_DISABLE_KEEP_NAMES` 全局关掉 keepNames**：tsx 未暴露该开关（硬编码 `keepNames: true`）；页面垫片对现有与未来的回调都安全，且不需要把所有 `page.evaluate` 改写为字符串。
- **只缩短 EN tab 标题，不改 harness 选择器**：`cockpit-locale`/`cdp-probe`/`web-ui-nav` 都按标题定位；同步接受短标签才能让门禁继续咬人，否则只是把红藏起来。
- **把“分屏看状态”改成禁用**：全屏 studio 下分屏仍是合理入口；先退 fullscreen 再 split 让布局与工具栏语义一致，且不丢状态页签。
- **把 readiness v1 直接迁移成 v2**：旧 run 的 readiness 是历史声明，自动改写等于伪造审查结论；本轮保留 fail-closed，只把“非法”与“缺失/不可读”分流的文案修复列为下一轮。

## Consequences

- 合同承接：[client-ui.md](../../../docs/contracts/client-ui.md)（驾驶舱面）与 [testing.md](../../../docs/testing.md)（L0–L4 证据路由）；本批守卫落 `tests/` 与 `checks/smoke/`，索引由 `tests/INDEX.generated.md` 生成。

- 新增/更新永久守卫：`tests/run/harness/browser-tripwire.spec.ts`、`tests/cockpit/lib/run/{brief-fold,evidence-matrix}.spec.ts`、`tests/cockpit/client/research-status/protocol-radar.spec.ts`、`tests/cockpit/client/{product-startup,workspace-boot,research-hub-panel}.spec.ts`、`tests/cockpit/client/defaults/defaults-store.spec.ts`、`tests/cockpit/lib/plan/plan-graph.spec.ts`、`tests/cockpit/lib/shared/text-fold.spec.ts`、`tests/run/shared/activity-fold.spec.ts`；同批更新 `tests/fixtures/guard-ledger/ledger.json` 与 `tests/INDEX.generated.md`。
- 20 张已修卡归档至 `_backlog/_archived/fixed_bugs/`（修复判据/证据见卡内 `json fix-evidence`）；11 张仍活跃（735/741/742/743/748/749/750/751/753/755/756）。
- 验证：`pnpm verify` 全绿；`pnpm test` 2308 + 375 全绿；`pnpm typecheck` 全绿；`pnpm lint:type-aware` 全绿；`cockpit-locale.entry` 8/8 PASS；终稿打印 PDF 由 1 页应用 chrome 变为 2 页纯正文（`runtime/exploratory/shots/print-fix.pdf`）；状态首帧 200ms 采样为 loading 而非“尚未确认”；侧栏截断标题 title 可读。
- **明写的验证边界**：`client-load.entry` 在本机高负载（load 1.8–4.6）下仍有布局/时序波动（移动抽屉边界行、凭据 onboarding mask 时序），未作为本轮绿的判据；`735` 重复终稿页签依赖宿主文件预览路径的 contentId 去重，未在本轮改 vendor 面；`742` 的 Esc 丢弃草稿路径与 BUG-481 的“输入焦点忽略”契约冲突，需下一轮按焦点/portal 边界重新分诊。

## 续批（2026-12-09 第二轮）

- 新发现并修复：`BUG-758` 终稿工具栏 EN 1024 分屏裁字、`BUG-759` EN 状态视图切换裁掉 Reasoning、`BUG-760` 移动抽屉末行被 footer 盖住、`BUG-761` Hub「复制路径」390 裁成「复制路」、`BUG-762` 窄分屏状态根横向滚动无 affordance；并把上一轮残留的 `BUG-741`/`749`/`750`/`751`/`753`/`755` 收口归档。
- `BUG-748`（350px Hero 标题）复核为 **P2 挂起**：正常 `session-*` 空白首屏品牌标题 y=24 可见；y=-35 只出现在 `method-coach-*` 内部会话的 hero，原始 `initial-350` 顶部被裁行更像 topbar tooltip。证据见卡内「复现复核」。
- 当前计数：41 张卡；40 张 P0/P1 已修归档；1 张 P2（`BUG-748`）证据不足挂起。
- 验证：`pnpm test` 2324 + 375 全绿；`verify` 全绿；`typecheck`/`lint:type-aware` 全绿；`cockpit-locale` 8/8 仍绿。

## 续批二（2026-12-09 第三轮）

- 收口最后 4 张 P1：`BUG-735` 文件树 final.md 重复终稿页签（新增 `final-tab-dedupe` 按 session+run 归并，openTabs 订阅去重）、`BUG-742` 方法编辑脏草稿的 Escape 守卫（capture 阶段先过 leaveStatus）、`BUG-743` 无 researchRun 投影的 lead 会话进入「研究档案识别中」pending 区而非其他对话、`BUG-756` 分屏引用 `preferNewPane:isFullscreen` 不再二次拆分报告列。
- 当前：44 张卡；40 张 P0/P1 + 3 张 P2（768/769/770）已修归档；1 张 P2（`BUG-748`）证据不足挂起。
- 验证：`pnpm test`、`verify`、`typecheck`、`lint:type-aware` 全绿；live 文件树点 final.md 两次只剩一个终稿页签（`files3` afterFinal2 单 tab）。

## 收口（2026-12-09 第四轮）

- 补齐最后 5 张 P1：`BUG-763` 核查清单筛选跨视图保持、`BUG-764` delivered.json 非法/空/读失败三态明细、`BUG-765` plan invalid/empty notice 明细、`BUG-766` plan 非法时移除矛盾「计划版本未知」、`BUG-767` 390 分屏 EN 原生 Status 页签短标题。
- 计数：`BUG-727`–`BUG-770` 共 **44 张**；**40 张 P0/P1 + 3 张 P2 修复归档**；1 张 P2（`BUG-748`）证据不足挂起。P1 活跃 = 0。
- 验证：`pnpm test` / `verify` / `typecheck` / `lint:type-aware` 全绿；`cockpit-locale` 8/8；live 终稿工具栏 1024 短标签、文件树终稿单 tab、390 抽屉 padding 72px / 复制路径 84px 均有实测证据。

## P2 追加（2026-12-09）

- `BUG-768` 内置方法「以此为基础开始」从两次点击收为一次（直接 `startBuiltinSource` 进访谈预填）；`BUG-769` 证据路径/TOC L3 11px 小字由 tertiary 改 secondary；`BUG-770` 项目默认 select 150→190px，选中值完整可读。
- `BUG-748` 仍为 P2 挂起：正常 `session-*` 空白 350 首屏品牌标题实测 y=24 可见，原证据与 method-coach/tooltip 混淆，属证据不足而非已确认缺陷。
- 未立卡的 P2 笔记：claim“查看依据”滚动位置、export icon-only 触屏 tooltip、Hub 重开固定 Runs tab；均记录在 `runtime/exploratory/findings/`，未纳入本轮修复承诺。
