---
topic: 研究驾驶舱全界面 UI/UX 扫描发现清单（Round 1 + Round 2 全量定性）
intent: 完整显性化两轮实机扫描证实的 53 项发现（31 UI Bug + 19 UX Bug + 3 探针/上游观察），补齐源码级根因与修复归属，供 promote 后的修复 issue 逐波执行
---

# 全界面 UI/UX 扫描发现清单

> 上级题名页：[cockpit-ui-ux-full-audit](README.md) · 方法与覆盖：[2026-12-30-methodology-and-surface-map.md](2026-12-30-methodology-and-surface-map.md) · 产出修复卡：[2026-12-30-cockpit-ui-ux-remediation.md](../../settled_issues/2026-12-30-cockpit-ui-ux-remediation.md)
> 阶段纪律：**本调研目录只留证与定性，不动产品代码**。原始截图位于 gitignored 目录 `runtime/ui-ux-full-audit/shots/` 与 `runtime/ui-ux-full-audit/shots-r2/`。

## A. 严重度总览表

共显性化 **53 项发现**（**31 项 UI Bug** `UI-01`..`UI-31` [其中 `UI-11 #4` 已核清为非 Bug] + **19 项 UX Bug** `UX-01`..`UX-19` + **3 项探针/上游观察** `OBS-01`..`OBS-03`）。

修复归属口径：`pack-local`（本包 `packages/deep-research-pack/` 内直修，零改 vendor）· `DSH-public-slot`（走上游公开 Slot API，零 CSS hack）· `upstream-boundary`（`vendor/dsh/` 只读边界，仅登记/收口配置或等上游）。

| ID | 类型 | 严重度 | 所属面 | 一句话现象 | 归属倾向 | 关键证据 |
|---|---|---|---|---|---|---|
| `UI-01` | UI Bug | P1 | S01 / DefaultsModal | 弹窗双标题重复渲染，且「输出」下拉框错位为半宽 | pack 可直修 | `05a-defaults-modal.png` |
| `UI-02` | UI Bug | P1 | S05 / FinalTab | `FinalToc` 展开后滚动裁切正文并与正文发生 9 处 hit-test 冲突 | pack 可直修 | `15-tt-status-details.png`、`23b-final-tt-followup.png`、`report.json` |
| `UI-03` | UI Bug | P1 | S05 / FinalToolbar | 工具栏在 HTML 视图及 1180px / 900px 分屏下断行破版 | pack 可直修 | `22-final-tt-html.png`、`41b-vp1180-final.png`、`42a-vp900-final.png` |
| `UI-04` | UI Bug | P1 | S05 / HTML 视图 | 沙箱静默杀死 `deck.html` 翻页 JS 且 6 份 HTML 无切换器 | pack 可直修 | `22-final-tt-html.png`、`report.json` |
| `UI-05` | UI Bug | P1 | S08 / MethodLibraryView | 方法详情正文裸露未渲染的 Markdown `**粗体**` 标记 | pack 可直修 | `33a-hub-methods-builtin.png` |
| `UI-06` | UI Bug | P1 | S02 / Settings | 「通用设置」底部遗留空分组「版本与更新」+ 合同外「远程连接」页签泄漏 | 上游接缝 + pack 收口 | `11a-settings-general.png`、`11b-settings-general-scrolled.png`、`12-settings-models.png` |
| `UI-07` | UI Bug | P1 | S10 / Mobile 390px | 移动端首屏严重纵向溢出裁切；终稿工具栏仍显示桌面 `Esc` 键帽 | pack 可直修 | `43a-mobile390-landing-true.png`、`43c-mobile390-final.png` |
| `UI-08` | 数据契约漂移 / UI | P1 | S05 / FinalTab & S08 / RunsView | 历史已交付报告大面积误报「审查未定」与「读取失败 / `delivered.json invalid`」 | 契约兼容 + 展示层 | `13/21/25a/27/28`、`32a-hub-runs.png` |
| `UI-09` | UI Bug | P2 | S05 / ClaimsAuditView | v2 报告仍硬编码「发起 v2 补查」；无 `claims.json` 极简报告错显「核查清单 / 审计版 · v1」 | pack 可直修 | `25a-final-tt-claims-risk.png`、`28b-final-minimal-claims.png` |
| `UI-10` | UI Bug | P2 | S08 / LensesModal & S09 / Composer | 搜索 placeholder、`/` 长命令、`@` 引用项截断且多处按钮热区仅 16px | pack 可直修 | `34-hub-lenses-modal.png`、`37-composer-slash.png`、`38-composer-at.png`、`report.json` |
| `UI-11` | UI Bug | P2 | S02 / S07 / S10 | 图标语义错配、浅色快捷键不可见、深色链接对比度偏暗、行菜单滞留待复核 | pack 可直修 | `30b-rightbar-tab-menu.png`、`02` vs `39`、`40c-dark-brief.png`、`13/20/21` |
| `UI-12` | UI Bug / Runtime | P2 | S03 / 运行态 | 打开历史会话高频触发 13 次 `/api/changes.summary` HTTP 404 控制台报错 | 上游 DSH 接缝 | `report.json` |
| `UI-13` | UI Bug | P0 | S05 / S08 跨会话串台 | 从 Hub 打开已停放档案引发跨会话串台并生成两个同名「终稿」页签 | `pack-local` | `56-hub-abandoned-final.png`、`remaining-report.json` |
| `UI-14` | UI Bug / 契约 | P0 | S03 / ResearchStatusTab | `readiness.json` 校验失败被错折成「文件缺席」并泄露 Agent 修复指令，伴随转圈轨道与证据计数分歧 | `pack-local` | `44-tt-status-top.png`、`readiness-declaration.ts:359` |
| `UI-15` | UI Bug | P0 | S05 / BriefView | `drt_thermo-fisher` 合法 `brief.json` 静默消失且零提示，跨面背书/失败自相矛盾 | `pack-local` | `55-thermo-final.png`、`final-target.ts:643-652` |
| `UI-16` | UI Bug | P1 | S03 / ProtocolCard | 「立项承诺与研究蓝图」前两行多行文本异常居中/向右偏移错位 | `pack-local` | `44-tt-status-top.png`、`48-bio-status-top.png` |
| `UI-17` | UI Bug | P1 | S03 / StatusActivity & Radar | 队员名称与图标零间距粘连、30+ 历史队员全显 `0/0`、黑底雷达 tooltip 滚动后滞留底角 | `pack-local` | `45-tt-status-scrolled.png` |
| `UI-18` | UI Bug | P1 | S04 / ResearchGraphTab | DAG 节点窄屏微缩至不可读、已交付报告顶挂大红 linter 框、0 映射假「可能卡住」 | `pack-local` | `46-tt-graph-dag.png`、`49-bio-graph-dag.png` |
| `UI-19` | UI Bug | P2 | S06 / ResearchEvidenceTab | 证据卡页签双标题重复渲染（顶栏标题与正文 H1 完全重复） | `pack-local` | `52-tt-evidence-tab.png` |
| `UI-20` | UI Bug | P2 | S03 / 对话渲染 | 对话 Markdown 表格右缘硬裁切无滚动提示；悬浮回底钮遮挡末行正文 | `upstream-boundary` | `55-thermo-final.png`、`50-bio-chat-cards.png` |
| `UI-21` | UI Bug | P1 | S02 / DirectoryBrowseDialog | 8s 超时在 `"native"` picker 上误弹目录浏览框、报裸英文错、`重\n试` 竖折且 Esc 关不掉 | `pack-local` | `shots-r2/r2-09`、`r2-10b` |
| `UI-22` | UI Bug | P1 | S03 / TrackRail | 未到达锚点渲染多余尾点（`◆交付审阅 ·` / `◆Delivery review ·`） | `pack-local` | `shots-r2/r2-02a/02b/04a/05/06/en-04` |
| `UI-23` | UI Bug | P1 | S08 / Method Editor | `EditorView` 漏传 `sourceFields` 致已填项全标 `待定`；摘要卡编辑态重复 4 次 `来自来源` | `pack-local` | `shots-r2/r2-11a`、`r2-11b` |
| `UI-24` | UI Bug | P1 | S08 / MethodLibrary | `ReadMineView` 裸露 `**markdown**` 星号；`怎么核实` 文本框第 4 行横向裁切 | `pack-local` | `shots-r2/r2-11b/11c/en-07b/en-08` |
| `UI-25` | UI Bug | P1 | EN / locales | 英文 `anchorKickoff` 误译为完成时 `"Kickoff confirmed"`，与待确认横幅语义冲突 | `pack-local` | `shots-r2/r2-en-04-status-hitl1.png` |
| `UI-26` | UI Bug / A11y | P1 | S05 / Studio 全屏 | 全屏精读覆盖视口后背景侧栏与对话未设 `inert`/`aria-hidden`（`hit=18/20`） | `pack-local` | `shots-r2/r2-04b`、`r2-en-06b` |
| `UI-27` | UI Bug | P2 | S03/S05 打印媒体 | Final `@media print` 泄交互页脚；Status/Graph 零打印样式原样印出三栏 IDE | `pack-local` | `shots-r2/r2-14a`、`r2-14b` |
| `UI-28` | UI Bug | P2 | EN / Final & Lenses | 1180px 英文 `FinalToolbar` 将 `Process →` 孤行折下；8 视角搜索框截断成 `adversaria` | `pack-local` | `shots-r2/r2-en-06a`、`r2-en-07c` |
| `UI-29` | UI Bug | P2 | S10 / Mobile 390 Hub | 移动端 Hub 头部虎鲸图标居中漂浮、`[New]` 错行、`Switch workspace`/`All archives ›` 热区 `<18px` | `pack-local` | `shots-r2/r2-en-08-mobile390.png` |
| `UI-30` | UI Bug | P2 | S03/S08 细节排版 | `StatusActivitySection` 折叠态仅孤立橙点无展开箭头；归档 toast 压盖 Hub 工作区标题 | `pack-local` | `shots-r2/r2-02b/04a/05/06/11a` |
| `UI-31` | UI Bug | P2 | S08 / RunsView & EN | 非 archive 孤儿仍标 `"Open archived report"`、`[Copy path]` 折行、英文 Hub tab 大小写混排 | `pack-local` | `shots-r2/r2-en-07a-hub-runs.png` |
| `UX-01` | UX Bug | P1 | S01 / Landing | 同一报告首屏重复出现 3 次并配 3 套不同动词 CTA | `pack-local` | `02-landing-clean.png` |
| `UX-02` | UX Bug | P1 | S01 / S03 / Settings | 上游编程助手文案与 `排队发送` 默认值泄漏，常驻 `tok/s` 指标；placeholder 可走公开槽位收口 | `DSH-public-slot` + `upstream-boundary` | `02/11a/11b/13`、`slot-catalog.ts:2354` |
| `UX-03` | UX Bug | P1 | S01 / 右栏空态 | 空白新会话即声称「已按本题在左卡推荐前 3 项」且文案重复、单字标签缺轴名 | `pack-local` | `runtime/smoke-workspace/run-verdicts/2026-12-30T02-48-04-411Z-up/page.png` |
| `UX-04` | UX Bug | P1 | S02 / 侧栏与 Hub | 侧栏收起态零展开提示；「添加目录」混入报告标题栏；双「新研究」主钮争焦点 | `pack-local` | `09-sidebar-collapsed.png`、`06-sidebar-expanded.png`、`32a-hub-runs.png` |
| `UX-05` | UX Bug | P1 | S03 / S05 导航 | 已交付会话「研究状态」入口隐蔽，点顶栏胶囊仍滞留终稿页签 | `pack-local` | `14-tt-status-top.png`、`16-tt-header-pill-hover.png`、`30a-rightbar-guide.png` |
| `UX-06` | UX Bug | P1 | S05 / BriefView | 「16:9 演示」在侧栏分屏里不是 16:9；窄屏工具栏图标丢失文字语义 | `pack-local` | `27-final-brief-scroll.png`、`28-final-brief-slides.png` |
| `UX-07` | UX Bug | P2 | S01/S02/S05/S08 | 多处泄漏内部术语（`v18`/`Tier 1`/`slug`/`bundle`/本机绝对路径）及占位符不一致 | `pack-local` | `04/05a/08/23b/32a/33a/33b/36` |
| `UX-08` | UX Bug | P2 | S08 / 方法创建 | 「新建方法」右侧大面积留白且需手动点「读取已完成研究」，右上主钮未禁用 | `pack-local` | `35-hub-method-coach.png` |
| `UX-09` | UX Bug | P2 | S05 / Studio 全屏 | 全屏精读台退出/跳转控件多达 5 处，视觉杂乱 | `pack-local` | `26a-final-studio-evidence.png` |
| `UX-10` | UX Bug | P1 | S05 / Studio 证据速览 | 全屏默认「读者版」无行内引用链，「证据速览」空态却引导用户点击不存在的引用 | `pack-local` | `53-studio-inspector-evidence.png` |
| `UX-11` | UX Bug | P1 | S03 / ResearchStatusTab | 已交付状态卡徽标自相矛盾（`已交付` × `当前工作稿`）且裸露内部协议指令墙 | `pack-local` | `44-tt-status-top.png`、`48-bio-status-top.png` |
| `UX-12` | UX Bug | P2 | S04 / NodeCard | 推理脉络节点详情卡元数据重复打印两遍且缺乏可读进展摘要 | `pack-local` | `47-tt-graph-node.png` |
| `UX-13` | UX Bug | P2 | S06 / CitationHoverLayer | 悬停溯源浮卡正文首段被「卡片形态说明（非摘录）」占满，挤出真摘录 | `pack-local` | `51-tt-citation-hover.png` |
| `UX-14` | UX Bug | P0/P1 | S03 / ResearchStatusTab | 断流与终稿缺失态 Hero 仍说「不需要你操作」；HITL1 三重琥珀卡叠压且窄屏孤字 `首）` | `pack-local` | `shots-r2/r2-02a/02b/05/06` |
| `UX-15` | UX Bug | P1 | S03/S04/S05/S08 | 多面裸露 schema/工程术语、豁免 `claims.json` 报告误报读失败、图谱重复计数墙 | `pack-local` | `shots-r2/r2-03/12/en-05/en-06b` |
| `UX-16` | UX Bug | P1 | S08 / Method Editor | 双黑色主按钮抢焦点；「访谈」页签 90% 空白 | `pack-local` | `shots-r2/r2-11a-method-coach-interview.png` |
| `UX-17` | UX Bug | P1 | 全局快捷键 | Web Playwright 下 `Primary+Shift+U/G/D` 全部无响应 | `pack-local`（待核Web分发） | `round2-report.json`（`shortcuts`） |
| `UX-18` | UX Bug | P2 | S07 / 文件树与源码表 | 右栏文件树左裁切并暴露本机绝对路径；原始 `plan.md` 表格右溢出无滚动提示 | `upstream-boundary` + `pack-local` | `shots-r2/r2-08a`、`r2-08b` |
| `UX-19` | UX Bug | P2 | S02 / 侧栏冷启动水合 | 合成/未打开会话首屏落入「其他对话」且标题回退 `research-workspace`，打开后才迁入「进行中」 | `pack-local`（待核） | `shots-r2/r2-01` vs `r2-02a` |
| `OBS-01` | 探针盲区 | P1 | `cdp-probe.ts` | 中文「预览版说明」弹窗覆盖屏幕中央时仍报 `overlay-clear: ok` 假绿 | 探针可直修 | `runtime/smoke-workspace/run-verdicts/2026-12-30T02-48-04-411Z-up/page.png` |
| `OBS-02` | 探针盲区 | P2 | `client-load-home` | 合成夹具缺少多版本/多 HTML/历史回执 v2/高密度证据样本 | 测试资产可补强 | `report.json` |
| `OBS-03` | 上游观察 | P2 | `vendor/dsh/` 0.3.0 | `/api/changes.summary` 404、`<goal_round>` 原始 XML 泄漏、`ui-chat` 折叠块 hit-test 重叠、`1214` 模型徽标 | `upstream-boundary` | `round2-report.json`、`shots-r2/r2-06/07/08a/10a/10b` |

## B. 已确认 UI Bug 详单（第 1 批）

### UI-01 · DefaultsModal 双标题重复与下拉错位（P1，S01）
- **现象**：从输入框胶囊打开「本项目开题默认」弹窗后，弹窗外框标题区与内部嵌入的 `DefaultsPanel` 各自渲染了一遍「本项目开题默认 + 影响下一场研究的默认推荐；本次研究仍以开题确认的选择为准。」；同时「输出」下拉框宽度明显短于上方「深度」与下方「读者」输入框，视觉对齐断裂。
- **证据**：`runtime/ui-ux-full-audit/shots/05a-defaults-modal.png`、`05b-defaults-select.png`。
- **已核源码根因（`pack-local`）**：`packages/deep-research-pack/src/client/defaults/internal/DefaultsModal.tsx:44-59` 与 `packages/deep-research-pack/src/client/defaults/internal/DefaultsPanel.tsx:147-153` 各自渲染了标题与副标题（需给 `DefaultsPanel` 增加 `hideHeader` 嵌入态）；`SelectMenu.tsx` 宽度未拉伸对齐。

### UI-02 · `FinalToc` 展开滚动遮挡正文并触发 hit-test 冲突（P1，S05）
- **现象**：常规侧栏态下展开「章节目录 (10)」后，目录区高度偏大，正文在其下方滚动时出现文字半截裁切，且自动化 hit-test 在深色与多视口下连续命中 9 处 `FinalToc` 按钮被正文 `h1`/`p` 遮挡。
- **证据**：`15-tt-status-details.png`、`23b-final-tt-followup.png`；`report.json` 中 `40a/40b/41b/42a` 均报 `hit(9)`。
- **已核源码根因（`pack-local`）**：`packages/deep-research-pack/src/client/research-final/internal/FinalToc.tsx` 与 `ResearchFinalTab.module.css` `.tocDetails` 定位/最大高度约束不足，展开后与滚动正文发生层叠。

### UI-03 · `FinalToolbar` 在 HTML 视图及 1180 / 900 分屏下断行破版（P1，S05）
- **现象**：在 `1440×900` 的 `HTML` 视图下，`过程 →` 孤零零掉到第二行；在 `1180×760` 与 `900×760` 分屏下，`专注阅读`、`过程 →`、分屏图标和目录图标拆裂成两行，显著挤压阅读视区。
- **证据**：`22-final-tt-html.png`、`41b-vp1180-final.png`、`42a-vp900-final.png`。
- **已核源码根因（`pack-local`）**：`FinalToolbar.tsx` 的 `narrowTabs` 阈值（`<720px`）与 `ResearchFinalTab.module.css` `.toolbar` `@container (max-width: 680px)` 未覆盖多按钮叠加态。

### UI-04 · HTML 视图沙箱静默杀死交互翻页 JS 且 6 份 HTML 无切换器（P1，S05）
- **现象**：`drt_cn-us-table-tennis/final/` 实有 6 份 HTML（含纯静态 `report.html` 与带 JS 方向键翻页的 `deck.html`），但右侧 HTML 视图没有文件切换入口，且默认选中了 `deck.html`；由于安全沙箱 `<iframe sandbox="">` 禁止脚本执行，Console 直接报错 `Blocked script execution in 'about:srcdoc' because the document's frame is sandboxed and the 'allow-scripts' permission is not set.`，画面上的 `01 / 14 ← →` 控件完全点不动却零提示。
- **证据**：`22-final-tt-html.png`、`report.json`（`cErr=1`）。
- **已核源码根因（`pack-local`）**：`ResearchFinalTab.tsx:262,380` 与 `FinalToolbar.tsx` 未提供多 HTML 切换器且未在 `<iframe sandbox="">` 拦截脚本时呈现降级提示。
- **边界说明**：禁止放开同源脚本执行（`BUG-789` 安全红线），但应提供多 HTML 切换器、优先展示静态可完整阅读版本（如 `report.html`），并在检测到脚本被沙箱拦截时显性提示「交互翻页需下载后本地打开」。

### UI-05 · 方法库详情正文裸露原始 Markdown 语法（P1，S08）
- **现象**：切换到「方法库 › 我的库 › 格局调研」后，正文直接把 Markdown 双星号作为纯文本显示，例如 `**只钻一遍**`、`**先对齐单位口径**`。
- **证据**：`33a-hub-methods-builtin.png`。
- **源码线索**：`method-library/internal/views.tsx` 未经过 Markdown 渲染器直接插值正文。

### UI-06 · 通用设置遗留空分组「版本与更新」且泄漏合同外「远程连接」页签（P1，S02）
- **现象**：`settings` 弹窗左侧同时出现「通用设置」「模型」「远程连接」三栏，违背 [client-ui.md](../../../../docs/contracts/client-ui.md) §2.0「收敛为通用设置 + 模型消费级双栏」的合同陈述；滚动「通用设置」到底部后，残留一个孤立的「版本与更新」标题与横线，下方空白一片。
- **证据**：`11a-settings-general.png`、`11b-settings-general-scrolled.png`、`12-settings-models.png`。
- **已核源码根因（`upstream-boundary` + 可选配置收口）**：`vendor/dsh/packages/bundle/web-app/cordis.patch.yml:395` 启用了 `id: remote-connection`（`@deepseek-ai/dsh-client-remote-connection`，Web 浏览器配对页，桌面端自动隐藏）；若要隐藏须走 `cordis.patch.yml` `disabled: true` + `SURFACE_HIDDEN` + `client-ui.md §2.0` + 双语 README 四方同步（`surface-disabled-sync` 门禁），列入修复卡拍板项 `D1`。

### UI-07 · 移动端 390px 首屏严重纵向溢出裁切且终稿露出桌面 `Esc` 键帽（P1，S10）
- **现象**：在 `390×844` 真移动视口下，空白首屏将 Hero 品牌与工作区选择顶出顶部视口不可见，底部输入框被拦腰截断，发送钮、模型选择、`开题默认` 胶囊全部掉出屏幕外；进入移动端终稿页签后，工具栏仍然展示无物理意义的 `Esc` 键盘提示键帽。
- **证据**：`43a-mobile390-landing-true.png`、`43c-mobile390-final.png`。

### UI-08 · 历史已交付报告大面积误报「审查未定」与「读取失败 / `delivered.json invalid`」（P1，S05 / S08）
- **现象**：
  - 在 `drt_cn-us-table-tennis` 与 `drt_industrial-automation-landscape` 两份已正常交付的终稿页签顶部，同时并排挂着互相矛盾的两条横幅：上方黄色警告「审查未定——无法确认最新审查结论。[重试]」，下方绿色背书「独立核查背书：6/10（或 6/12）条核心主张已多源证实」，工具栏还挂着黄色「审查未定」标签。
  - 在全局「方法与档案 › 研究档案」卡片墙中，`drt_cn-us-table-tennis` 与 `drt_thermo-fisher` 直接标红「读取失败」并显示裸英文报错 `delivered.json invalid`。
- **证据**：`13-tt-open-from-sidebar.png`、`21-final-tt-default.png`、`25a-final-tt-claims-risk.png`、`27-final-brief-scroll.png`、`28-final-brief-slides.png`、`32a-hub-runs.png`。
- **事实核对**：实盘读取 `research-workspace/drt_cn-us-table-tennis/delivered.json`（早期手写 schema：`bundle`/`version: "v1"`/`files[]`）、`drt_thermo-fisher/delivered.json`（`present.path` 指向 `report-v1.html` 而非 Markdown 终稿族），以及各目录 `review/readiness.json`（均为 `version: 2`，无 v3 哈希绑定）——其中乒乓球与工业自动化两份被 `parseReadinessDeclaration` 因 `counts.unverified=1` 直接拒绝（状态页又把 `invalid` 误折算为「文件缺席」，详见 `UI-14`），导致界面对着 PASS 报告报警。

### UI-09 · 核查视图与极简报告状态文案硬编码错位（P2，S05）
- **现象**：
  1. `drt_cn-us-table-tennis` 已切换到 `v2 · 已补查更新`，但「核查清单」风险主张按钮仍硬编码「针对此缺口发起 v2 补查 →」（`packages/deep-research-pack/src/client/locales/zh-v55.ts:30`）。
  2. `drt_dsh-0.3.0-projection-api` 无 `claims.json`，终稿工具栏却依然开放「核查清单」分段；点入后工具栏状态文字错误显示「审计版 · v1」，正文报错裸露内部文件名 `claims.json 未就绪或读取失败，暂无法生成逐条核查表。` 并附带注定失败的「重试」钮。
- **证据**：`25a-final-tt-claims-risk.png`、`28b-final-minimal-claims.png`。

### UI-10 · 截断文案与过小交互热区（P2，S08 / S09）
- **现象**：
  1. 8 种分析视角弹窗搜索框 placeholder 被截断成 `搜索分析视角（学术 / 反例 / 定量 / 官方 / 监管.`。
  2. `/` 斜杠命令弹窗 `/research-defaults` 被截断成 `research-defa...`。
  3. `@` 引用弹窗每行将 slug 与路径重复渲染 3 次并双双截断，无人类可读标题，且 aria-label 泄漏本机绝对路径 `/Users/...`。
  4. 实测热区高度仅 `16px`（低于 `18px` 门槛）：`defaults-method-library-link`（「管理方法库 ›」）、Hub「切换工作区」、`BriefView`「溯源：evidence/...」。
- **证据**：`34-hub-lenses-modal.png`、`37-composer-slash.png`、`38-composer-at.png`、`report.json`。

### UI-11 · 细节图标错配、深浅主题不一致与菜单滞留嫌疑（P2，S02 / S07 / S10）
- **现象**：
  1. 右栏页签右键菜单「打开方法与档案」配了放大镜搜索图标（应为档案/工作台图标）。
  2. 左侧栏「新研究」快捷键 `⌥⌘N` 在浅色常态下几乎不可见（疑似对比度极低），深色模式下则清晰可见。
  3. 深色模式下 `BriefView` 蓝色 `溯源：` 链接在暗灰卡片底色上偏暗、可读性弱。
  4. ~~自动化切换会话时出现底部「更多」菜单或行菜单在多张截图（`13/20/21`）滞留未关~~ → **已核清（非 Bug）**：Round 2（`r2-10a`）使用真实 Playwright 鼠标点击空白区验证 `outsideClickClosedMenu=true`，Round 1 滞留系合成 `el.click()` 未触发外部 `pointerdown` 所致。
- **证据**：`30b-rightbar-tab-menu.png`、`02-landing-clean.png` vs `39-dark-landing.png`、`40c-dark-brief.png`、`13/20/21`。

### UI-12 · 打开历史研究会话高频产生 `/api/changes.summary` HTTP 404（P2，S03）
- **现象**：在非 git 的 `research-workspace/` 中切换查看 4 个真实会话，浏览器累计产生 13 次 `GET /api/changes.summary?sessionId=...&seq=...` 404 请求并刷进 DevTools Console。
- **证据**：`report.json`（`httpFailures` 13× 404）。注：`checks/lib/harness/browser-tripwire.ts` 虽有豁免口径，但对打开 DevTools 的真实用户仍是噪声红错。

### UI-13 · 从 Hub 打开已停放档案引发跨会话串台并生成两个同名「终稿」页签（P0/高危，S05 / S08）
- **现象**：当前停留在「赛默飞公司详细调研」会话时，经「方法与档案 › 研究档案」点击 `_abandoned/drt_pg-latest-stable` 的「只读打开终稿」，左/中栏仍停留赛默飞对话，右栏却并列出现两个完全同名且无法区分的页签 `终稿 | 终稿 ×`，新开页签显示 `Final — drt_pg-latest-stable` 且无任何「已停放 / 非交付工作稿」警示（仅灰字 `当前版`），违背 [client-ui.md](../../../../docs/contracts/client-ui.md) §2.4「杜绝跨会话串台」。
- **已核源码根因（`pack-local`，P0）**：`packages/deep-research-pack/src/client/research-hub/internal/RunsView.tsx:243` 在 `ownedSessionId === null` 时仍直接调用 `onOpenFinal(finalPath, null)`，将孤儿/已停放档案强行挂载到当前活跃会话右栏，直接违背 [client-ui.md](../../../../docs/contracts/client-ui.md) §2.4「杜绝跨会话串台」（处置策略见修复卡拍板项 `D3`）。
- **证据**：`runtime/ui-ux-full-audit/shots/56-hub-abandoned-final.png`、`remaining-report.json`。

### UI-14 · `readiness.json` 校验失败被错折成「文件缺席」并泄露 Agent 修复指令（P1，S03 / ResearchStatusTab）
- **现象**：`drt_cn-us-table-tennis/review/readiness.json` 实际在盘（`parseReadinessDeclaration` 实测报错 `readiness=PASS 要求 counts.critical=0 且 counts.unverified=0（当前 critical=0, unverified=1）`），但状态页把 `invalid` 错折成 `missing`，对用户谎报 `review/ 在场但 review/readiness.json 缺席——结构化审查必须声明终局（修正 = critic 按 adversarial-review skill 写声明）`（违反 `client-ui.md §5.1`「One value states one fact」且直接把 Agent SOP 提示词打给用户）；同屏「已交付」报告的 `TrackRail` 仍停留在 `挖掘 ↻` 转圈与 `审查 ?`，且状态页底部显示 `证据 39 份` 而 Hub 显示 `证据 40 份`。
- **已核源码根因（`pack-local`，P0）**：`packages/deep-research-pack/src/client/contract/run-bundle-scan.ts:320` 将 `readinessArt.state === 'invalid'` 折叠成 `declarationText = null`，导致下游 `resolveReadinessWithFinalBinding`（`packages/deep-research-pack/src/lib/review/internal/readiness-declaration.ts:359`）误判为 `review/readiness.json 缺席`，吞掉了 `parseReadinessDeclaration` 的真实非法明细（`readiness=PASS` 但 `counts.unverified=1`）。
- **证据**：`44-tt-status-top.png`、`packages/deep-research-pack/src/lib/review/internal/readiness-declaration.ts:359`。

### UI-15 · `drt_thermo-fisher` 合法 `brief.json` 静默消失且跨面背书/失败自相矛盾（P1，S05 / BriefView）
- **现象**：`research-workspace/drt_thermo-fisher/final/brief.json` 结构完整（`schemaVersion: 1`、6 条 KPI、3 组张力、对比表），但打开「赛默飞公司详细调研」终稿页签时工具栏只有 `HTML | 读者 | 审计 | 核查清单`，完全没有「简报」视图入口也无任何读取/校验失败横幅；同时该报告在终稿页签显示绿色 `独立核查背书：12/12`，但在 Hub 研究档案却标红 `读取失败 / delivered.json invalid`，跨面状态自相矛盾。
- **已核源码根因（`pack-local`，P0）**：`drt_thermo-fisher/final/brief.json` 经 `parseBriefDocument` 实测返回 `ok: true`；但 `packages/deep-research-pack/src/lib/run/internal/final-target.ts:643-652` 的 `briefTargetOf` 在查看 `final/v1.md`（`target.version=1, fallback=false`）且 `brief-v1.json` 缺席时直接返回 `null`，不会回退到盘上合法的 `final/brief.json`。
- **证据**：`55-thermo-final.png`、`32a-hub-runs.png`。

### UI-16 · `ProtocolCard` 前两行多行文本异常居中/向右偏移错位（P1，S03）
- **现象**：「立项承诺与研究蓝图」卡片中 `查清什么` 与 `方法` 文本换行后呈现居中/向右偏移排版，与下方左对齐的 `怎么防偏核验`、`交付给你什么` 明显错位（在乒乓球与生物制药两份不同报告上稳定复现）。
- **证据**：`44-tt-status-top.png`、`48-bio-status-top.png`、`packages/deep-research-pack/src/client/research-status/internal/ProtocolCard.tsx`、`status.module.css`。

### UI-17 · 队员列表名称与图标零间距粘连、全显 `0/0` 且雷达 tooltip 滚动滞留底角（P1，S03）
- **现象**：展开队员动态后出现 30+ 条历史子代理行，每行名称与搜索图标零间距粘连（`scout-1🔍 0 🌐 0`、`analyst-1🔍 0 🌐 0`、`html-builder🔍 0 🌐 0`），且全员计数均为 `0/0`；滚动离开 `QualityRadar` 后，黑底 tooltip（`学术与方法 视角待补盲区...`）滞留浮在右下角不消失。
- **证据**：`45-tt-status-scrolled.png`、`packages/deep-research-pack/src/client/research-status/internal/StatusActivitySection.tsx`。

### UI-18 · `DagMap` 窄屏微缩不可读、已交付报告顶挂大红 linter 框与 0 映射假告警（P1，S04）
- **现象**：① 乒乓球报告 7 个同层节点硬挤在 560px SVG 画布中，节点文字缩小到 ~5px 完全不可读；② 乒乓球与生物制药两份已交付报告顶部均挂占屏约 25% 的大红框 `plan 结构提示（只读）：W2.1 实际在 Wave 1——按 deps 重编号并写旧号别名`；③ 乒乓球已交付报告顶栏仍报 `完成 6 ⚠ 2 可能卡住`、`已映射 0 · plan-only 10 · 未进 plan 的 Team 任务 10`。
- **证据**：`46-tt-graph-dag.png`、`49-bio-graph-dag.png`。

### UI-19 · 证据卡页签双标题重复渲染（P2，S06 / ResearchEvidenceTab）
- **现象**：与 `DefaultsModal`（`UI-01`）同款低级错误——顶栏已显示完整标题「中国选拔链条：入队办法、选拔赛名额、集训组织与费用（official 复合卡）」，下方 Markdown 正文 H1 紧接着又渲染了一遍完全相同的长标题。
- **证据**：`52-tt-evidence-tab.png`。

### UI-20 · 对话区 Markdown 表格右缘硬裁切无滚动提示且悬浮钮遮挡正文（P2，S03）
- **现象**：赛默飞对话中的 Markdown 表格在三分屏下右侧列被直接切掉半个字（`按题型推`、`1 条「格`），无可见横向滚动指示；生物制药历史对话滚至中段时，右下角悬浮回底圆钮 `v` 遮压在末行文字上。
- **证据**：`55-thermo-final.png`、`50-bio-chat-cards.png`。

### UI-21 · `DirectoryBrowseDialog` 误触发、`重\n试` 竖折且 Esc 无法关闭（P1，S02，`pack-local`）
- **现象**：点击侧栏添加研究目录按钮后，在 `"native"` 文件框宿主上 900ms 内未返回；8s 后 `workspace-boot.ts:83-85` 超时兜底误弹 `DirectoryBrowseDialog`，显示裸英文红错 `directory browse failed: directory-picker/unavailable: directoryPicker.list needs the browse capability; the composed picker serves "native"`；同行的 `重试` 按钮被压成竖排两字（`重\n试`）；且按 `Escape` 未能关闭弹窗（遮罩阻断了 `r2-10b` 的恢复按钮点击）。
- **已核源码根因**：`packages/deep-research-pack/src/client/contract/workspace-boot.ts:83-85`、`packages/deep-research-pack/src/client/start-and-chrome/internal/DirectoryBrowseDialog.tsx`、`DirectoryBrowseDialog.module.css:60-65`（`.errorRow` 缺 `flex-shrink: 0`）。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-09-directory-browse.png`、`r2-10b-archived-drawer.png`。

### UI-22 · `TrackRail` 未到达锚点渲染多余尾点（P1，S03，`pack-local`）
- **现象**：`TrackRail.tsx:27` 对 `upcoming` 锚点固定拼接尾字符 `'·'`，导致状态轨在中文与英文下均显示 `◆交付审阅 ·` / `◆Delivery review ·`。
- **已核源码根因**：`packages/deep-research-pack/src/client/research-status/internal/TrackRail.tsx:27`。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-02a/02b/04a/05/06/en-04`。

### UI-23 · 方法编辑表单全标 `待定` 且摘要卡重复 4 次 `来自来源`（P1，S08，`pack-local`）
- **现象**：打开已有方法进入工作台后，`MethodSummaryView` 顶部 4 个字段右侧连续重复显示 4 次 `来自来源`；切到表单校对 tab 后，右上显示 `4/4 已填写`、摘要显示 `4/4 已定`，但表单内每个字段（含已填 4 项）的标签依然全挂灰色 `待定`。
- **已核源码根因**：`packages/deep-research-pack/src/client/method-library/internal/views.tsx:266`（`MethodSummaryView` 编辑态仍印 `fromSource`）与 `views.tsx:450-455`（`EditorView` `marker()` 漏接 `sourceFields`）。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-11a-method-coach-interview.png`、`r2-11b-method-form-check.png`。

### UI-24 · `ReadMineView` 裸露 Markdown 星号且表单文本框裁切第 4 行（P1，S08，`pack-local`）
- **现象**：我的库详情（中/英/移动端）原样显示 `**只钻一遍**`、`**先对齐单位口径**`（`ReadMineView` 未像 `BuiltinView:307` 那样调用 `stripInlineMarkdown`）；表单内 `怎么核实` 多行文本框固定 3 行高，第 4 行文字被横向腰斩。
- **已核源码根因**：`packages/deep-research-pack/src/client/method-library/internal/views.tsx:367`、`library.module.css` `.textarea` 高度约束。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-11b`、`r2-11c`、`r2-en-07b`、`r2-en-08`。

### UI-25 · 英文 `anchorKickoff` 误译为过去完成时 `"Kickoff confirmed"`（P1，EN，`pack-local`）
- **现象**：英文界面 HITL1 待拍板横幅显示自相矛盾文案：`"Waiting for your call — Kickoff confirmed (3 questions): answer on the question card..."`，状态轨同步误标已完成语气。
- **已核源码根因**：`packages/deep-research-pack/src/client/locales/en.ts:259`（`anchorKickoff: 'Kickoff confirmed'`）。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-en-04-status-hitl1.png`。

### UI-26 · 全屏专注阅读模式未给背景区设 `inert` / `aria-hidden`（P1，S05 / A11y，`pack-local`）
- **现象**：开启「专注阅读」覆盖视口后，被遮盖的左栏、对话与输入栏仍保留在无障碍树和 Tab 焦点序列中，`r2-04b` 命中 `hit=18`、`r2-en-06b` 命中 `hit=20`（全数元素中心点被前景遮挡）。
- **已核源码根因**：`packages/deep-research-pack/src/client/research-final/internal/ResearchFinalTab.tsx:416` 切换 `data-final-layout="studio"` 时未对背景层施加 `inert` 或弹窗焦点约束。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-04b-hitl2-studio-notice.png`、`r2-en-06b-final-studio-1440.png`、`round2-report.json`。

### UI-27 · `@media print` 终稿泄交互页脚、状态/图谱完全无打印样式（P2，S03/S05，`pack-local`）
- **现象**：① 终稿打印（`r2-14a`）虽已隐藏宿主侧栏与工具栏，但 `.triageDetails`（`还不满意？三种改法`）、`.prioritiesBox`、`.hitlNotice` 与 `.endorsementStrip` 仍漏进纸面；② 状态与图谱打印（`r2-14b`）无任何 `@media print` 规则，`sidebarDisplay=flex`、`convDisplay=flex`，将整套三栏 IDE 原样印出。
- **已核源码根因**：`packages/deep-research-pack/src/client/research-final/ResearchFinalTab.module.css:741-752` 与 `packages/deep-research-pack/src/client/contract/styles.ts`。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-14a-print-final.png`、`r2-14b-print-status.png`、`round2-report.json`。

### UI-28 · 英文 1180px 工具栏折行与 8 视角弹窗 placeholder 截断（P2，EN，`pack-local`）
- **现象**：英文 `1180×760` 分屏下 `FinalToolbar` 将 `Process →` 孤行折到第二行；`8 Built-in Analysis Lenses` 搜索框 placeholder 截断在半词 `adversaria`。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-en-06a-final-split-1180.png`、`r2-en-07c-hub-lenses.png`。

### UI-29 · 移动端 390px Hub 排版破损与触摸热区过小（P2，S10，`pack-local`）
- **现象**：英文 `390×844` 下 Hub 头部 6 行高，虎鲸图标垂直居中漂浮；`[New]` 钮掉到第二行靠左，与靠右的次级按钮错位；`Switch workspace`（`95×13px`）与 `All archives ›`（`78×17px`）低于 `18px` 最小热区。
- **已核源码根因**：`ResearchHubPanel.tsx` / `hub.module.css` / `SidebarBrowserSections.tsx`。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-en-08-mobile390.png`、`round2-report.json`。

### UI-30 · 活动流折叠态缺展开箭头且归档 toast 压盖 Hub 页头（P2，S03/S08，`pack-local`）
- **现象**：`StatusActivitySection.tsx` 折叠行左侧仅渲染一颗偏小的孤立橙点，缺乏可点展开指示；归档后顶部深色 toast `已归档对话 撤销 或 查看已归档` 与 Hub 副标题/工作区路径区域重叠。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-02b/04a/05/06`、`r2-11a-method-coach-interview.png`。

### UI-31 · 孤儿档案按钮文案误标「已归档」、按钮折行且英文 Tab 大小写混排（P2，S08，`pack-local`）
- **现象**：`RunsView.tsx:246` 对 `run.location === 'active'`（如 `drt_r2-recovery`）的孤儿仍用 `hubOpenArchiveFinal`（`"Open archived report"`）；卡片底 `[Copy path]` 折落第二行；英文 Hub 三页签大小写混排（`Research archive` / `Method library` / `Kickoff Defaults`）。
- **已核源码根因**：`packages/deep-research-pack/src/client/research-hub/internal/RunsView.tsx:246`、`locales/en-cockpit.ts`。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-en-07a-hub-runs.png`。

## C. 已确认 UX Bug 详单（Round 1 + Round 2）

### UX-01 · 首屏信息重度冗余与 CTA 口径分裂（P1，S01）
- **现象**：空白新会话同时在左栏「研究报告」、中栏「你不在的这几天」、以及输入框上方「继续最近研究」三处重复展示同一份报告 `DSH 0.3.0 冷会话投影替代 API 调研`，且同一动作混用 3 套文案（`读报告 →` / `打开终稿 ›` / 右键菜单 `阅读简报`），造成显著信息过载与认知噪音。
- **证据**：`02-landing-clean.png`。

### UX-02 · 上游代码助手文案与默认值泄漏（P1，S01 / S03 / Settings）
- **现象**：
  - 空白首页输入框 placeholder 仍为「描述你想要构建的内容, / 调用指令, @ 文件或对话」；
  - 会话输入框仍为「发消息或创建任务, / 调用指令, @ 文件或对话」；
  - 设置页仍暴露「针对你对 DSH 的个性化需求」「导入 DeepSeek 会话…在 DeepSeek Harness 中继续对话」；
  - 「繁忙时的发送行为」默认设为 `排队发送`，与研究中途纠偏需走 `steer` 的工作流契约相悖；
  - 会话输入框下方常驻 `274 tok/s 缓存命中 99%` 等研发期性能指标；首页输入框右侧的 `1214` 蓝色数字徽标经实测 DOM 确认不是 `ContextMeter`（空首屏 `[data-composer-dock]` 无直接子项），而是上游 `@deepseek-ai/dsh-client-ui-model-selection` 在 `conversation.input.model.label` 槽渲染的模型版本徽标（`1214 DeepSeek-V4.1-Flash`），对研究用户仍属无解释数字噪声。
- **已核修复路径**：输入框 placeholder **可 100% 包内直修**——DSH `0.3.0` 已暴露公开槽位 `conversation.input.placeholder`（`vendor/dsh/packages/extensions/cordis-client-runner/src/client/slot-catalog.ts:2354`），无需改 vendor 亦不新增 §5.2 CSS 接缝；`tok/s`、`排队发送` 与 `1214` 徽标属上游 `upstream-boundary`。
- **证据**：`02-landing-clean.png`、`11a-settings-general.png`、`11b-settings-general-scrolled.png`、`13-tt-open-from-sidebar.png`、`remaining-report.json`（`badge1214Dump`）。

### UX-03 · 空白新会话右栏空态自相矛盾且噪音偏高（P1，S01）
- **现象**：用户尚未输入任何研究问题时，右栏「研究状态」卡片即显示「统一方法索引：已就绪（共 6 条 · 已按本题在左卡推荐前 3 项）」（此时既无「本题」也无推荐卡）；「研究状态只跟本会话自己的 run」重复出现两遍；基线标签只写「官方」二字，缺轴名无法直接判断是「来源：官方」。
- **证据**：`runtime/smoke-workspace/run-verdicts/2026-12-30T02-48-04-411Z-up/page.png` 及 `run-driver` stdout `statusPaneText`。

### UX-04 · 侧栏收起态零展开提示与导航布局混淆（P1，S02 / S08）
- **现象**：
  1. 桌面端收起侧栏后只剩极窄图标轨，顶部仅显示虎鲸 Logo，展开按钮藏在 hover 态下（`[data-sidebar-toggle]` 替换图标），不悬停根本看不出怎么展开。
  2. 「研究报告 5」标题栏内并排塞了「添加研究目录」文件夹图标，紧邻 `全部档案 ›` 和搜索图标，语义上极易误读为「新建报告文件夹」。
  3. 左栏常驻「新研究」主按钮，进入「方法与档案」主面后右上角又放一个高强调黑色「发起新研究」主按钮，双主钮抢焦点。
- **证据**：`09-sidebar-collapsed.png`、`06-sidebar-expanded.png`、`32a-hub-runs.png`。

### UX-05 · 已交付会话的「研究状态」入口隐蔽、交互同质化（P1，S03 / S05）
- **现象**：点击左栏已交付报告会直开右栏「终稿」，再点会话顶栏的「报告已就绪」胶囊也仍停留在「终稿」而不是切到「研究状态」；用户想回看研究进度、质量雷达或推理脉络，只能去终稿工具栏最右侧找不起眼的 `过程 →` 或点击 `+` 打开引导页。
- **证据**：`14-tt-status-top.png`、`16-tt-header-pill-hover.png`、`30a-rightbar-guide.png`。

### UX-06 · 「16:9 演示」名实不符且窄屏图标失去文字语义（P1，S05）
- **现象**：`BriefView` 的「16:9 演示」模式在侧栏分屏里实际上是一条纵向滚动卡片流加 `上一页 / 下一页` 按钮，并未呈现 16:9 比例幻灯片舞台；窄屏分屏下「分屏看状态」与「导出独立 HTML」文字被隐藏，仅剩两个无文字小图标，理解成本高。
- **证据**：`27-final-brief-scroll.png`、`28-final-brief-slides.png`。

### UX-07 · 多处面向用户泄漏开发者/内部术语与交互不一致（P2，S01 / S02 / S05 / S08）
- **现象**：
  1. `DefaultsPanel` 暴露 `v18`、`自动 = 字段省略：由 Lead 按题型判断`、`没有「保存」：改完下一场生效`，且「来源」轴把 `自动` 放在最右侧，而深度/输出/权威/时效四轴都把 `自动` 放在最左侧。
  2. `MethodLibraryView` 暴露「Tier 1 · 开题路由头」「旧四字段条目暂缺何时用路由头（仍可按名称或摘要召回）」「保存交方法编辑」「在工作台继续」。
  3. `RunsView` 搜索框写「按主题、slug 或路径筛选 run...」、顶部直接暴露本机绝对路径 `/Users/...`；且已停放档案 `_abandoned/drt_pg-latest-stable` 包含工作稿 `final.md`（无交付版 `final/vN.md`），点「只读打开终稿」虽实际打开了 `final.md`，但界面既未提示其为已停放工作稿，还引发了跨会话串台与重复 `终稿` 页签（详见 `UI-13`）。
  4. 终稿页脚「还不满意？三种改法」写「另起一个 bundle」，旁边 `填入草稿` 缺少按钮轮廓，易误认成普通文本。
  5. 左栏报告行右键菜单对无简报的纯 Markdown 报告仍写「阅读简报」，并向普通用户暴露「复制会话 ID」。
  6. `StartCard` 四张灵感卡占位符语法混用（`「主题」` 与 `[目标公司/开源项目]`），点击填入输入框后未自动选中占位词引导用户直接替换。
- **证据**：`04-landing-inspiration-prefill.png`、`05a-defaults-modal.png`、`08-sidebar-row-menu.png`、`23b-final-tt-followup.png`、`32a-hub-runs.png`、`33a-hub-methods-builtin.png`、`33b-hub-methods-builtin-list.png`、`36-hub-defaults.png`。

### UX-08 · 「新建方法」流程层级繁重且留白失衡（P2，S08）
- **现象**：点击「新建」进入方法来源选择页后，右侧存在大面积空白，用户需再手动点击「读取已完成研究」才拉取列表；同时右上角高强调黑色「新建」按钮依然处于可点击态，状态反馈混乱。
- **证据**：`35-hub-method-coach.png`。

### UX-09 · 全屏精读台退出与导航控件冗余（P2，S05）
- **现象**：进入「专注阅读」后，工具栏与右上角宿主栏同时出现 `分屏看状态`、`← 返回对话分屏`、`Esc` 键帽、`过程 →` 以及宿主「分栏 / 还原 / 收起」按钮，多达 5 组跳转/退出入口并存，视觉噪音过高。
- **证据**：`26a-final-studio-evidence.png`。

### UX-10 · 全屏精读台「证据速览」在默认「读者版」下引导用户点击不存在的引用链（P1，S05）
- **现象**：专注阅读默认展示不含 `[来源: evidence/...]` 行内链的「读者版」，此时切到右侧「证据速览」只显示空态提示「点击正文中的 `[来源: evidence/…]` 引用或在核查清单中点选证据」，用户无法按指引操作，缺少一键切「审计版」或切「核查清单」的直达引导。
- **证据**：`53-studio-inspector-evidence.png`。

### UX-11 · 已交付状态卡徽标自相矛盾且裸露内部协议指令墙（P1，S03 / ResearchStatusTab）
- **现象**：生物制药已交付卡同时并排显示绿色 `已交付` 与灰色 `v1 已交付 · 当前工作稿`；`立项承诺与研究蓝图` 中裸露英文枚举 `deep_report`、`8000–12000 words`、长达 5 行的写给 Lead 内部方法指令原文，以及「停靠点已过 2 个，每次拍板的记录见 `question.md §Decisions`」等工程术语。
- **证据**：`44-tt-status-top.png`、`48-bio-status-top.png`。

### UX-12 · 推理脉络节点详情卡元数据重复打印两遍且缺乏可读进展摘要（P2，S04 / NodeCard）
- **现象**：点击节点展开 `NodeCard` 后，先渲染 `owner: analyst 依赖: W1.1 深度: L2`，紧接着又在下方逐行重复 `owner: analyst / 依赖: W1.1 / plan: W2.1 · deep-dive · 阶段 dive · 深度 L2 · plan 角色 analyst`，满屏内部代码字段。
- **证据**：`47-tt-graph-node.png`。

### UX-13 · 悬停溯源浮卡正文首段被「卡片形态说明（非摘录）」占满（P2，S06 / CitationHoverLayer）
- **现象**：`CitationHoverLayer` 整体观感较好，但摘录预览直接截取证据卡顶部元说明（`卡片形态说明（非摘录）：按派发要求做「一卡多摘录」...`），把真正有价值的原文摘录挤出浮卡只剩一行标题。
- **证据**：`51-tt-citation-hover.png`。

### UX-14 · 状态页逆境文案自相矛盾与三重 HITL 提醒叠压（P0/P1，S03，`pack-local`）
- **现象**：① 断流死亡时（`r2-05`），顶部红卡要求用户发「继续」自救，正下方 Hero（`brief-fold.ts:217`）却写「对抗审查发现问题——团队修复后复审（质量修复静默推进，不需要你操作）」；② 终稿缺失态（`r2-06`），Hero 徽标写 `终稿缺失`，正文（`brief-fold.ts:288`）却写「研究推进中——组队 / 你现在无需操作」；③ HITL1 挂起时（`r2-02a`/`02b`），顶部横幅 + Hero + TrackRail 连续三层琥珀框重复同一句话，同时步骤 1–4 已亮绿勾，且 `1180px` 下末尾出现孤字换行 `首）`。
- **已核源码根因**：`packages/deep-research-pack/src/lib/run/brief-fold.ts:217,288`、`StatusRecoveryBanners.tsx`、`ResearchStatusTab.tsx`。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-02a/02b/05/06`。

### UX-15 · 多面裸露 schema/工程术语、豁免报告误报读失败与图谱重复计数墙（P1，S03/S04/S05/S08，`pack-local`）
- **现象**：界面多处直出面向研发的内部词汇：`protocol.json` `契约无效` + `schema/status`、`question.md §Decisions`、`review.md` 记账、`统一方法索引：已就绪（共 7 条）`、`Tier 1 · 开题路由头`、`depth:unknown; extraKey:unknown`（`r2-12`）；`quick_factual` 等豁免 `claims.json` 的报告仍报 `claims.json 未就绪或读取失败 [重试]`（`ClaimsAuditView.tsx:96-102`，`r2-en-06b`）；`ResearchGraphTab` 重复打印多组内部计数器（`5 顶层 / 5 节点 · plan 5 节点 · Team 0 任务 · 已映射 0 · 未映射 0 · plan-only 5`）且 DAG 节点文案截断。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-03/12/en-05/en-06b`。

### UX-16 · 方法编辑工作台双主按钮冲突与访谈页签大面积留白（P1，S08，`pack-local`）
- **现象**：右上「新建」与工作台内「保存到方法库」同时呈黑色实心主按钮，视觉焦点互相竞争；「访谈」页签主体约 90% 为纯白空区，仅缩着一小块「开始访谈」说明。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-11a-method-coach-interview.png`。

### UX-17 · Web 端全局快捷键 `Primary+Shift+U/G/D` 无响应（P1，全局，`pack-local` 待核）
- **现象**：Round 2 在 Web Playwright 中连续发送 `Meta+Shift+U`、`Meta+Shift+G`、`Meta+Shift+D`，遥测结果为 `{afterU: false, afterG: false, afterD: false}`。需排查 `research-shortcuts.ts` 的 web profile 绑定、焦点区域（`regions`）与平台按键分发。
- **证据**：`runtime/ui-ux-full-audit/round2-report.json`（`interactiveClosures.shortcuts`）。

### UX-18 · 右栏文件树左裁切暴露绝对路径且源码表格右溢出（P2，S07，`upstream-boundary` + `pack-local`）
- **现象**：`ui-sidebar-files` 顶部路径栏左截断成 `sers/bowhead/.../research-workspace` 并露出完整本机绝对路径；打开 `plan.md` 后宽 Markdown 表格直接顶出右缘无可见横滚提示。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-08a-rightbar-files.png`、`r2-08b-rightbar-file-open.png`。

### UX-19 · 侧栏冷启动水合滞后致会话误归「其他对话」（P2，S02，`pack-local` 待核）
- **现象**：`r2-01` 首屏冷启动时，未打开的合成会话先跌入「其他对话」且标题回退成 `research-workspace`；点开后（`r2-02a`）立即迁回「进行中」并恢复真实标题。需在 Wave 1 区分冷启动对账滞后与合成索引缺字段。
- **证据**：`runtime/ui-ux-full-audit/shots-r2/r2-01-sidebar-active-hitl.png` vs `r2-02a-hitl1-chat-and-status.png`。

## D. 探针、验证盲区与上游边界

### OBS-01 · `cdp-probe.ts` 对中文「预览版说明」弹窗假绿（P1）
- **现象**：`run-driver.ts up` 生成的 `runtime/smoke-workspace/run-verdicts/2026-12-30T02-48-04-411Z-up/page.png` 画面中央明显压着中文「预览版说明（0.2 版本）」全屏弹窗，但同次 `verdict.json` 仍报 `overlay-clear: ok (overlayPresent=false, overlayCleared=true)`，导致本该拦截呈交的遮罩被判绿。

### OBS-02 · 冒烟夹具真实复杂度不足（P2）
- **现象**：`client-load-home` 夹具仅含简化合成样本，缺乏多版本、多 HTML 载体、历史 v2 `delivered.json`/`readiness.json`、以及 96 证据卡高密度研究，使 `UI-04`、`UI-08`、`UI-09` 等在真实工作区开箱即现的问题长期逃逸。

### OBS-03 · 上游 DSH `0.3.0` 只读边界项汇总（P2，`upstream-boundary`）
- **边界**：`vendor/dsh/` 绝对只读，本仓不改上游实现也不新增 §5.2 脆弱 CSS 补丁；以下各项统一留档跟踪，等上游开放扩展点后再迁移：
  - 打开历史会话高频触发 `/api/changes.summary?sessionId=...` HTTP 404（Round 2 在 `r2-08a` 与 `r2-en-06a` 各现 5 次，同 `UI-12`）；
  - 展开对话里的「继续执行目标」卡片会裸露原始内部 `<goal_round>` XML 提示词（`r2-10a`/`r2-10b`）；
  - `ui-chat` 折叠工具摘要行中心点与紧邻正文段落出现 hit-test 重叠（`r2-06`/`07`/`08a`）；
  - 首页输入栏右侧 `1214` 模型版本徽标（同 `UX-02`）。

## E. 四波修复实施映射（已 Promote 至修复卡）

详细逐项方案、精确文件/符号、判据形状与验收标准见 [2026-12-30-cockpit-ui-ux-remediation.md](../../settled_issues/2026-12-30-cockpit-ui-ux-remediation.md)。

| 波次 | 主题 | 涵盖发现 ID | 数量 |
|---|---|---|---|
| **Wave 1** | P0 事实诚信、防串台与状态一致性止血 | `UI-13`、`UI-14`、`UI-15`、`UI-21`、`UX-14`、`UX-19` | 6 |
| **Wave 2** | P1 显性 UI/UX 错误、公开槽位与双语/无障碍清零 | `UI-01`、`UI-02`、`UI-03`、`UI-04`、`UI-05`、`UI-07`、`UI-08`、`UI-09`、`UI-10`、`UI-11`（不含已核清 `#4`）、`UI-16`、`UI-22`、`UI-23`、`UI-24`、`UI-25`、`UI-26`、`UX-02`（placeholder 公开槽位）、`UX-15`、`UX-16`、`UX-17` | 20 |
| **Wave 3** | 响应式、深色模式、打印、英文版与高密度体验打磨 | `UI-17`、`UI-18`、`UI-19`、`UI-27`、`UI-28`、`UI-29`、`UI-30`、`UI-31`、`UX-01`、`UX-03`、`UX-04`、`UX-05`、`UX-06`、`UX-07`、`UX-08`、`UX-09`、`UX-10`、`UX-11`、`UX-12`、`UX-13`、`UX-18`（pack 侧说明） | 21 |
| **Wave 4** | 类级回归防线升级 & 上游边界闭环 | `UI-06`（依 `D1`）、`UI-12`、`UI-20`、`OBS-01`、`OBS-02`、`OBS-03`（外加 Wave 1–3 类级护卫毕业） | 6 |

合计：**53 项**（`UI-01`..`UI-31` + `UX-01`..`UX-19` + `OBS-01`..`OBS-03`，100% 闭环映射；`UI-11 #4` 已核清非 Bug）。
