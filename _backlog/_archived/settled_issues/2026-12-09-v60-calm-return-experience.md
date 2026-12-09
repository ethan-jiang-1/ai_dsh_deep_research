---
status: 已结
opened: 2026-12-09
---

# 推敲：V6.0「回来不费劲」——不常用的人每次打开都能直接上手

**落地记录（2026-12-09）**：S1 `5c091131`、S3+S4 `10390fb0`、S2 `ea480444` 三次提交完成四切片；合同句改写 + [V6.0 Note](../../../notes/implemented/feature/2026-12-09-v60-calm-return-experience.md) 同变更。全量 `pnpm test` 396/396、`pnpm verify`、`export-dist` 全绿；真实通道 `run-driver up` GREEN + 九站实机走查（记录见下）。

> 立卡：2026-12-09 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做（四个总体想法取「书桌 + 收件台」，推理脉络升为一等公民） ｜ 可关闭：是
> 去向：implemented — [notes/implemented/feature/2026-12-09-v60-calm-return-experience.md](../../../notes/implemented/feature/2026-12-09-v60-calm-return-experience.md)（技术验收：agent；业务验收：用户）

**问题与期望结果：** 这个工具的使用者大多隔几天才来一次：扔一个问题，回头读结果，换着看几份，就报告追问一句。他们不记得上次的操作习惯，也不该需要记。现在这趟旅程有五处让人费劲（用户 2026-12-09 实机反馈 + 研究题 [calm-report-reading](../research/calm-report-reading/README.md) 的源码实证）：

1. 回来是一张起题白纸，上次的东西要去左边长列表里翻；
2. 点开报告立刻整屏，列表和对话消失；换一份要找出口（三个同义按钮，没有 Esc），退出后换一份又被整屏一次；
3. 想看它是怎么查出来的（推理脉络），读着的时候要先退出全屏；
4. 正读着，研究员要你决定：界面自己退出去，还把报告换成状态页；
5. 过几天再来，又从头找起。

**奔的目标**：一个不常用的人，隔几天回来，不用想就能用。做到下面五条算完成：

- 打开先看到「你不在的这几天」：等你决定 / 新报告（带一句话结论）/ 还在跑，不用翻列表；
- 点报告，报告在旁边打开，列表和对话不动；想沉浸，点带字的「专注阅读」，Esc 或「返回」回到原位；
- 推理脉络一键直达：并排时在右栏，专注里也不被退出；
- 要你决定时只提示（角标 + 一条提示），不替你切走；
- 再回来时回到上次看的那份（以宿主启动行为为准，见未决 U1）。

完成判据 = 下文验收标准 A1–A8 全绿 + 真实通道实机走查 + V6.0 Note 与合同更新同变更。

**当前情况（已确定，带锚点）：**

- 自动整屏来自 [apply.ts](../../../packages/deep-research-pack/src/client/apply.ts) 两处 `preferFullscreen: true`（左栏、首屏、行菜单共用一处；工作台一处）和 [rightbar-nav.ts](../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts) 的 `maybeAutoFullscreen`（按「会话 + 路径」记上一次那一份）。V5.5 验收 A6 的负例（手动退出后同停留不强拉回）没有落地。
- 全屏是宿主能力：盖住整个窗口含左栏；没有 Esc 绑定；没有「设置右栏宽度」的接口（`vendor/dsh` 只读）。并排态右栏宽度是首次打开时的 45%，1024 宽窗口下约 344 像素。
- 待决定让路：[useStatusFeed.ts](../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts) 在挂起由否变是时调 `revealStatusTab({ avoidFullscreenOcclusion: true })`——退全屏，并把右栏切到状态页。
- 推理脉络已存在：「研究状态」页签内「进度与覆盖 ↔ 推理脉络」切换（[ResearchGraphTab.tsx](../../../packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx)），`revealGraphTab(nodeId, sessionId)` 可直达；终稿工具栏的「过程」现在打开的是「进度与覆盖」。
- 研究态势投影（Host `researchRun`）已给出 `phase / hitlKind / deliveredPath / reopenedAt / updatedAt`，侧栏已按它分区；一句话结论可取自 `final/brief*.json` 的 `thesis.headline`（[brief-schema.ts](../../../packages/deep-research-pack/src/lib/run/brief-schema.ts)）。
- 首屏是 [StartCard.tsx](../../../packages/deep-research-pack/src/client/start-and-chrome/StartCard.tsx)，注册在空白会话的起题位（起题卡 + 最近研究）；「收件台」尚不存在。
- 两轮研究与走查原型（对照 + 书桌 / 收件台 / 档案柜 / 书架 × 九站）见研究题目录。

**未决问题（落地时先定，各带默认取定，不阻塞自主推进）：**

- **U1 宿主启动停在哪个会话？** 没有查到恢复逻辑，也没有实测。取定：先在真实通道实测。停在空白首屏 → 收件台做在首屏；恢复上次会话 → 收件台同时挂到首屏与工作台，并把「回到原处」记为已具备。
- **U2「新报告」的已读记在哪？** 取定：浏览器本地，按会话 + 交付路径记最后看到的交付；本地存储不可用时全部当新。
- **U3 专注阅读里「过程」怎么显示？** 取定：首版在右侧核查栏加「过程」页，嵌入现有推理脉络组件；嵌入若不可行，降级为「Esc 退出并直达推理脉络」，并在本卡如实记录。
- **U4「返回」回到哪？** 取定：进入专注前的页签与滚动位置。
- **U5 并排态的待决定提示长什么样？** 取定：侧栏该行角标 + 右栏顶部一条提示，不切页签。

**下一步：** 用户 2026-12-09 直派授权静默自主落地到完成。按切片 S1 → S3 → S4 → S2 推进，每片先红后绿；全部完成后跑验收标准、同步通道实机走查、写 V6.0 Note、关卡归档。

## 已知与未决

- **历史 ADR 与否决边界核对：** 受影响合同 [client-ui.md](../../../docs/contracts/client-ui.md)（参谋台、终稿精读台、「宽幕单次跃迁与用户主权」一句）；相关活跃决定 [V5.5 Note](../../../notes/implemented/feature/2026-12-06-v55-zero-confusion-native-research-ux.md)——铁律 1 的自动整屏默认、铁律 3 的「行点击直达宽幕」由本卡接手，铁律 2「让路」保留但形态改为提示；[manager-research-sidebar-ux](../../../notes/implemented/feature/2026-12-04-manager-research-sidebar-ux.md) 的「书架行点击直达简报」改为并排打开。`notes/rejected/` 扫过，没有命中任何重启条件；`hitl-feedback-protocol` 与待决定提示形态相邻，落地前读一眼确认不撞。
- **宿主缺口（不改 vendor）：** 全屏盖住左栏；没有设宽接口；Esc 无绑定（包内监听补）。

## 方案与取舍

| 切片 | 做什么 | 主要落点 |
|---|---|---|
| S1 读报告不被带走 | 取消所有入口的自动整屏，报告在右栏并排打开；终稿工具栏给带字的「专注阅读」；全屏内只留「返回」+ Esc，回到进入前的位置 | `apply.ts`、`rightbar-nav.ts`、`FinalToolbar.tsx`、`ResearchFinalTab.tsx` |
| S3 推理脉络一等公民 | 「过程」直达推理脉络：并排时右栏切到「研究状态 › 推理脉络」，专注时按 U3；「还在跑」的卡片直达推理脉络 | `ResearchFinalTab.tsx`、`rightbar-nav.ts`、`StudioInspectorPane` |
| S4 不打断 | 待决定到达：专注态顶部黄条、并排态角标 + 一条提示，不再自动退全屏或切页签；「去回答」才跳到问卡 | `useStatusFeed.ts`、`rightbar-nav.ts`、终稿与侧栏组件 |
| S2 回来先看该看的 | 首屏「你不在的这几天」：等你决定 / 新报告（一句话结论 + 已读）/ 还在跑；点卡片直达对应位置 | `StartCard.tsx` + 新组件与纯函数（分区、已读判定） |

取舍：

- 四个总体想法里取「书桌」的几何与「收件台」的首屏，再借「档案柜」的一点——推理脉络与报告平起平坐。「书架（打开即续读）」与「档案柜（课题化）」不做，留作后续可选。
- 不取消专注阅读：三栏精读台、核查背书、悬停溯源全部保留，只是改成用户主动进入。
- 不做阅读拨盘、专注内话题切换器、报告成页（第一轮方案，评审否决）。

## 判据形状

- 权威事实：Host `researchRun` 投影（`phase / hitlKind / deliveredPath / reopenedAt / updatedAt`）+ 会话 `updatedAt` + 交付监听通知（`onDelivered`）+ 本地「已看到」标记（会话 → 交付路径）。
- 读取方：首屏收件台、侧栏分区、终稿工具栏、右栏推理脉络入口、待决定提示。
- 坏输入：投影缺 → 不列入收件台，不冒充；`brief` 缺或读失败 → 卡片只显示标题并标「结论未取到」；本地存储不可用 → 不记已读。
- 旧形态：无。
- 反证：收件台分区与已读判定的纯函数矩阵（缺 / 空 / 旧形态 / 重复交付）；各组件 JSDOM 契约先红后绿；真实通道走查。

## 验收标准

| 编号 | 做成什么样 |
|---|---|
| A1 | 左栏报告行、首屏最近研究、工作台「打开终稿」、收件台卡片，任何入口点开报告：右栏并排打开，不进入全屏；连续打开三份都如此 |
| A2 | 并排态有带字的「专注阅读」；进入后整屏三栏；Esc 与「返回」都回到进入前的页签与滚动位置；全屏内不再有第二个同义出口（宿主自带的图标除外） |
| A3 | 首屏显示「你不在的这几天」三组，数量与投影一致；「新报告」卡带一句话结论；点「读报告」在该会话并排打开终稿；点「还在跑」直达推理脉络；看过的报告下次不再出现在「新报告」 |
| A4 | 「过程」：并排态切到「研究状态 › 推理脉络」；专注态不被退出全屏（按 U3 取定）；推理脉络原有功能不变 |
| A5 | 待决定到达：专注态不自动退出（黄条 + 角标）；并排态不切走终稿（角标 + 一条提示）；「去回答」才跳到问卡；窄屏下不遮挡问卡（BUG-673）不变 |
| A6 | 回到原处（按 U1 实测结论）：能恢复的至少恢复上次打开的会话与终稿页签 |
| A7 | 既有判据改写而非删除（v55 的 S3 例、主权属性测试、client-load 的宽幕步骤）；`pnpm test`、`pnpm verify`、`pnpm typecheck` 全绿；真实通道 `run-driver up` 为 GREEN，九站实机走查结果记在本卡 |
| A8 | 合同句改写；V6.0 Note 与 V5.5 Note 互链；新增文案中英同变更 |

## 关闭条件

A1–A8 全绿，Note 成立并与卡同变更归档；业务验收归用户（实机过目）。
