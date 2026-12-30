---
topic: 研究驾驶舱全界面 UI/UX 扫描方法论与 S01–S10 + Round 2 覆盖矩阵
intent: 说明既有自动化验证为何仍放行低级 UI/UX 错误，并固化 Round 1 非破坏性实机走查与 Round 2 隔离沙箱补盲的覆盖面与未跑边界
---

# 扫描方法论与全界面覆盖矩阵

> 上级题名页：[cockpit-ui-ux-full-audit](README.md) · 参考合同：[client-ui.md](../../../../docs/contracts/client-ui.md)

## 1. 为什么现有测试与探针全绿，界面仍有低级错误

本轮启动通道时 `run-driver.ts up` 报告 `GREEN`、`client-load.entry.ts` 与 `pnpm test` 也在常规回归内保持绿灯，但进入真实页面后立刻能看到多项低级问题。根因有四层：

1. **最小合成夹具与真实研究载荷脱节**：冒烟夹具（`tests/fixtures/client-load-home`）样本小、结构整齐，缺少真实工作区里同时存在的多版本报告（`v1/v2`）、6 份不同形态 HTML（纯静态 `report.html` + 带 JS `deck.html`）、历史 `delivered.json` / `readiness.json` v2 回执、以及 96 张证据卡的高密度研究，导致 `UI-04`、`UI-08`、`UI-09` 全数逃逸。
2. **机械几何断言无法替代视觉层级审阅**：现有检查擅长断言「元素存在」「无 JS 报错」「容器未横向溢出」，但抓不到「双标题重复渲染」「Markdown 星号裸露」「左右分屏下按钮孤行换行」「同一份报告在首屏重复出现 3 次并配 3 套动词」「图标语义错配」等视觉与信息架构缺陷。
3. **探针自身存在中文/状态盲区**：本轮直接目击 `run-driver.ts up` 产出的 `runtime/smoke-workspace/run-verdicts/2026-12-30T02-48-04-411Z-up/page.png` 中央清楚覆盖着中文「预览版说明（0.2 版本）」全屏弹窗，但 `verdict.json` 仍报 `overlay-clear: ok (overlayPresent=false, overlayCleared=true)`（详见 `OBS-01`）。
4. **上游 DSH 接缝漂移**：设置页、输入框 placeholder、底部性能徽标、非 git 工作区 `/api/changes.summary` 404 等均来自宿主 DSH 原生表面与本包收口补丁之间的缝隙（合同正本见 [client-ui.md](../../../../docs/contracts/client-ui.md) §2.0 / §5.2）。

## 2. 三支柱实机扫描方法

全程**严格非破坏性**：不发送任何对话 prompt（零模型调用），不保存/删除/重命名/归档任何会话、bundle、`research-defaults.json`、`method-library.md` 或 `settings.yaml`；所有脚本与截图均落在 gitignored 的 `runtime/ui-ux-full-audit/`。

1. **支柱一：全界面 × 真实数据态矩阵（S01–S10）**
   - 覆盖 6 份真实工作区 bundle：`drt_cn-us-table-tennis`（v1/v2 + 6 HTML + 40 证据卡 + claims/verdicts）、`drt_sh-biopharma-aiagents`（96 证据卡 + 2 轮 verdicts）、`drt_industrial-automation-landscape`（`brief.json` + 38 证据卡）、`drt_thermo-fisher`（`brief.json` + `report-v1.html` + 3 轮 verdicts + 历史回执）、`drt_dsh-0.3.0-projection-api`（极简无 `claims.json`）、`_abandoned/drt_pg-latest-stable`（已停放无 `final/`）。
   - 覆盖 4 档视口（`1440×900` / `1180×760` / `900×760` / `390×844`）与浅色 / 深色双主题。
2. **支柱二：每步自动化机械遥测**
   - 采集每步增量 `console.error`、`console.warn`、`pageerror`、HTTP 4xx/5xx / aborted 请求；
   - 复用 [viewport-geometry.ts](../../../../checks/lib/harness/viewport-geometry.ts) 检测横向溢出、右缘裁切、过小交互热区（`<18px` 或文本框 `<44px`）、中心点 `elementFromPoint` 遮挡、0×0 SVG / 破损图片、纵向 `overflow: hidden` 死裁切容器；
   - 扫描原始 i18n key / `undefined` / `NaN` / `[object Object]` / 上游代码助手残留文案 / 同屏重复标题。
3. **支柱三：逐张多模态视觉审阅 + 认知走查分类**
   - 对实拍截图逐张肉眼审阅，严格区分 **UI Bug**（视觉/布局/渲染/报错坏件）、**UX Bug**（信息架构/心智模型/术语/引导/流程断裂）、**探针盲区**（验证工具假绿）与 **上游 DSH 接缝**。

## 3. S01–S10 全界面覆盖矩阵（截至 2026-12-30 全量两批视觉审阅）

| 面 | 模块与关键状态 | 代表截图（`runtime/ui-ux-full-audit/shots/`） | 当前状态 |
|---|---|---|---|
| **S01** | 首屏预览说明、洁净首屏、工作区下拉、灵感卡预填、开题默认弹窗及下拉 | `01-landing-preview-notice.png`、`02-landing-clean.png`、`03-landing-workspace-menu.png`、`04-landing-inspiration-prefill.png`、`05a-defaults-modal.png`、`05b-defaults-select.png` | 已视觉审阅 |
| **S02** | 左侧栏展开/搜索/行菜单/收起态、底部更多菜单、设置弹窗（通用/滚动/模型） | `06-sidebar-expanded.png`、`07a-sidebar-search.png`、`08-sidebar-row-menu.png`、`09-sidebar-collapsed.png`、`10-sidebar-more-menu.png`、`11a-settings-general.png`、`11b-settings-general-scrolled.png`、`12-settings-models.png` | 已视觉审阅（单工作区下 `ws-picker` 隐藏，未点 `add-workspace` 系统对话框） |
| **S03** | 真实会话聊天态、顶栏胶囊 Hover、其他对话会话；研究状态页签（进度与覆盖 / 质量雷达抽屉 / 折叠活动流 / 历史对话卡） | `13-tt-open-from-sidebar.png`、`16-tt-header-pill-hover.png`、`18-bio-chat-and-status.png`、`20-other-session.png`、`44-tt-status-top.png`、`45-tt-status-scrolled.png`、`48-bio-status-top.png`、`50-bio-chat-cards.png` | 已视觉审阅 |
| **S04** | 嵌入式推理脉络（`ResearchGraphTab` / `DagMap` / `NodeCard`） | `46-tt-graph-dag.png`、`47-tt-graph-node.png`、`49-bio-graph-dag.png` | 已视觉审阅 |
| **S05** | 终稿精读台全视图（默认/HTML/读者版+目录+页脚/审计版+v1-v2切换/核查清单风险&全部/专注阅读双态/简报总览&16:9演示/极简无claims/赛默飞终稿） | `21-final-tt-default.png`、`22-final-tt-html.png`、`23a-final-tt-reader-toc.png`、`23b-final-tt-followup.png`、`24a-final-tt-v1.png`、`25a-final-tt-claims-risk.png`、`25b-final-tt-claims-all.png`、`26a-final-studio-evidence.png`、`26b-final-studio-claims.png`、`27-final-brief-scroll.png`、`28-final-brief-slides.png`、`28b-final-minimal-claims.png`、`53-studio-inspector-evidence.png`、`55-thermo-final.png` | 已视觉审阅 |
| **S06** | 行内引用悬停（`CitationHoverLayer`）与证据卡阅读页签（`ResearchEvidenceTab`） | `51-tt-citation-hover.png`、`52-tt-evidence-tab.png` | 已视觉审阅 |
| **S07** | 右栏引导页（`ResearchGuideTab`）、页签右键菜单、底层文件树（`ui-sidebar-files`） | `30a-rightbar-guide.png`、`30b-rightbar-tab-menu.png`、`shots-r2/r2-08a-rightbar-files.png`、`shots-r2/r2-08b-rightbar-file-open.png` | 已视觉审阅（Round 2 补齐文件树展开与 `plan.md` 打开态） |
| **S08** | 全局「方法与档案」（研究档案/方法库我的&内置/8 视角弹窗/新建方法向导/开题默认/`_abandoned` 只读打开） | `32a-hub-runs.png`、`33a-hub-methods-builtin.png`、`33b-hub-methods-builtin-list.png`、`34-hub-lenses-modal.png`、`35-hub-method-coach.png`、`36-hub-defaults.png`、`56-hub-abandoned-final.png` | 已视觉审阅 |
| **S09** | Composer `/` 斜杠命令弹窗与 `@` 证据/节点引用弹窗 | `37-composer-slash.png`、`38-composer-at.png` | 已视觉审阅 |
| **S10** | 深色模式（首屏/状态/终稿/简报/Hub）与响应式视口（`1180×760` / `900×760` / `390×844` 首屏+抽屉+终稿） | `39-dark-landing.png`、`40a-dark-status.png`、`40b-dark-final.png`、`40c-dark-brief.png`、`40d-dark-hub.png`、`41a-vp1180-landing.png`、`41b-vp1180-final.png`、`42a-vp900-final.png`、`42b-vp900-hub.png`、`43a-mobile390-landing-true.png`、`43b-mobile390-drawer-true.png`、`43c-mobile390-final.png` | 已视觉审阅 |

## 4. Round 2 隔离沙箱补盲扫描（2026-12-30）

Round 1 严守活工作区非破坏性原则，因此仍有动态流式/HITL/异常恢复、写操作闭环、文件树、打印媒体与英文界面未覆盖。Round 2 在完全隔离的沙箱 `runtime/ui-ux-full-audit/sandbox/` 中执行，**零触碰** `runtime/harness-home/`、`research-workspace/`、`~/.dsh`、`vendor/dsh/` 与活端口 `3083`。

- **脚本与证据**：`runtime/ui-ux-full-audit/sweep-round2.ts` · 遥测总表 `runtime/ui-ux-full-audit/round2-report.json` · **27 张实机截图** `runtime/ui-ux-full-audit/shots-r2/`。
- **沙箱载荷**：基于 `materializeSeedHome`（`tests/fixtures/client-load-home`）叠加 **4 条合成 DSH v4 会话**（`CORRUPT_HITS=0`，零损坏校验报错）：
  1. `session-r2-hitl1-inflight`：在飞立项 + HITL1 三问卡挂起 + `plan/v1.md` → `plan.md`（v2）版本轨 diff；
  2. `session-r2-hitl2-review`：交付审阅 HITL2 挂起 + `final/readable.md` + 专注阅读提示带；
  3. `session-r2-recovery`：上游 `MALFORMED_RESPONSE` 断流死亡 + `review/readiness.json` `FAIL`；
  4. `session-r2-missing-final`：`deliverables/presented` 已记录但盘上终稿文件缺失（触发 `status-final-missing`）。
- **双启动覆盖**：`zh-CN` Boot 1 + `en-US` Boot 2（含 CJK 泄漏扫描器），合计 **29/31 步命中**。

### Round 2 覆盖矩阵

| 补盲维度 | 代表截图（`runtime/ui-ux-full-audit/shots-r2/`） | 覆盖内容与结论 |
|---|---|---|
| 在飞 / HITL1 / 窄屏 1180 / 版本轨 | `r2-01-sidebar-active-hitl.png`、`r2-02a-hitl1-chat-and-status.png`、`r2-02b-hitl1-narrow-1180.png`、`r2-03-graph-version-rail.png` | 已审阅；抓出 `UI-22`、`UX-14`、`UX-15`、`UX-19` |
| HITL2 审阅 / 专注阅读提示带 | `r2-04a-hitl2-status.png`、`r2-04b-hitl2-studio-notice.png` | 已审阅；抓出 `UI-26`（背景无 `inert`，`hit=18`） |
| 断流自救 / 终稿缺失 / 非 Lead 徽标 | `r2-05-recovery-banners.png`、`r2-06-final-missing.png`、`r2-07-non-lead-badge.png` | 已审阅；抓出 `UX-14`（Hero 文案自相矛盾） |
| 右栏文件树 / 打开 `plan.md` | `r2-08a-rightbar-files.png`、`r2-08b-rightbar-file-open.png` | 已审阅；抓出 `UX-18`（左裁切并暴露本机绝对路径） |
| 目录浏览弹窗 / 弹窗遮罩 | `r2-09-directory-browse.png`（`MISS`）、`r2-10b-archived-drawer.png` | 已审阅；抓出 `UI-21`（8s 超时后误弹坏弹窗、`重\n试` 竖折） |
| 重命名 / 菜单外点 / 归档抽屉 | `r2-10a-rename-modal.png`、`r2-10b-archived-drawer.png` | 已审阅；`outsideClickClosedMenu=true` 核清 `UI-11 #4` 非 Bug |
| 方法编辑工作台 / 表单 / 删除确认 | `r2-11a-method-coach-interview.png`、`r2-11b-method-form-check.png`、`r2-11c-method-delete-confirm.png` | 已审阅；抓出 `UI-23`、`UI-24`、`UI-30`、`UX-16` |
| 开题默认非法字段告警 | `r2-12-defaults-invalid.png` | 已审阅；暴露 `depth:unknown; extraKey:unknown`（`UX-15`） |
| 打印媒体 `@media print` | `r2-14a-print-final.png`、`r2-14b-print-status.png` | 已审阅；抓出 `UI-27`（Final 泄页脚，Status 无打印样式） |
| 英文界面（`en-US`）全页与 390px | `r2-en-01-landing.png`、`r2-en-03-settings.png`、`r2-en-04-status-hitl1.png`、`r2-en-05-graph.png`、`r2-en-06a-final-split-1180.png`、`r2-en-06b-final-studio-1440.png`、`r2-en-07a-hub-runs.png`、`r2-en-07b-hub-methods.png`、`r2-en-07c-hub-lenses.png`、`r2-en-08-mobile390.png` | 已审阅；抓出 `UI-25`、`UI-26`、`UI-28`、`UI-29`、`UI-31`；CJK 泄漏仅用户自建方法名（`格局调研`、`竞品拆解`） |

### 2 处 `MISS` 标记核实

1. `r2-en-02-defaults-modal`：**非 Bug**。空白英文会话 3 轴默认全自动且文件健康，`DefaultsButton.tsx:86-93` 按 [client-ui.md](../../../../docs/contracts/client-ui.md) §2.3 设计静默隐藏胶囊。
2. `r2-09-directory-browse`：**真缺陷信号（`UI-21`）**。点击侧栏添加工作区按钮后 900ms 内弹窗未打开（因为 `workspace-boot.ts:83-85` 将 `pickDirectory()` 与 8s 超时竞速）；约 8s 后超时意外触发，在 `r2-10b` 步骤期间强行弹出报错的 `DirectoryBrowseDialog` 并阻断后续恢复按钮点击。

### 交互闭环与 `@media print` 遥测

| 检测项 | Round 2 实测结果 | 判定 |
|---|---|---|
| 行菜单真实鼠标外点关闭（`outsideClickClosedMenu`） | `true` | 通过（核清 Round 1 `UI-11 #4` 假阳性） |
| 终稿页脚「填入草稿」（`followupPrefill`） | `{clicked: true, populatedLen: 24}` | 通过 |
| 全屏精读 `Esc` 退出（`studioEsc`） | `{beforeEsc: "studio", afterEsc: "sidebar"}` | 通过 |
| 全局快捷键 `Primary+Shift+U/G/D`（`shortcuts`） | `{afterU: false, afterG: false, afterD: false}` | 失败 → `UX-17` |
| `@media print` — 终稿（`r2-14a`） | `sidebarDisplay: none`, `toolbarDisplay: none`, `rightWidth: 1440`, `bodyScrollW: 1440` | 宿主壳收口干净，但泄交互页脚 → `UI-27` |
| `@media print` — 状态/图谱（`r2-14b`） | `sidebarDisplay: flex`, `convDisplay: flex`, `bodyTextLen: 2291` | 无打印样式，整套三栏 IDE 原样打印 → `UI-27` |

## 5. 残余未跑边界（未跑 ≠ 通过）

- **真实 LLM 端到端产出质量与审批路径**：本轮严格零模型调用，HITL1/HITL2 与断流状态均为合规合成 v4 日志驱动。
- **Desktop Electron 原生目录框与 `web:linux` 快捷键平台差异**：Round 2 仅在 headless Chromium（`macOS` 模拟）验证，原生文件框返回行为与桌面快捷键需在修复波次补充矩阵核验。
- **上游 DSH `0.3.0` 私有内部态**：`remote-connection`、`<goal_round>` 展开文本、`/api/changes.summary` 404、`1214` 模型徽标属只读 `vendor/dsh/` 范围（详见发现清单 `OBS-03`）。
