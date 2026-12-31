# Agent Note: V6.0 回来不费劲——稳态阅读、收件台首屏与推理脉络一等公民

Status: implemented

## Problem

这个工具的使用者大多隔几天才来一次，不记得上次的操作习惯。用户 2026-12-09 实机反馈 + 两轮走查原型（研究题 calm-report-reading（`_backlog/_archived/research/calm-report-reading/README.md`））确认五处费劲：回来是一张起题白纸；点开报告立刻整屏、列表与对话消失；换话题要找出口（三个同义按钮、无 Esc）、退出后换一份又被整屏；想看内部流程（推理脉络）要先退出全屏；正读着，HITL 挂起到达会自动退全屏并把终稿换成状态页。[V5.5](./2026-12-06-v55-zero-confusion-native-research-ux.md) 验收 A6 的负例（手动退出后同停留不强拉回）当时没有落地，且「停留期」无可判定定义。

## Decision

用户 2026-12-09 拍板：「初级用户不能被惊到（点一下起点不能全没）、要知道可进可退、高级用户要有招」——体验先于技术。落地为 [issue 2026-12-09-v60-calm-return-experience](../../../_backlog/_archived/settled_issues/2026-12-09-v60-calm-return-experience.md) 四切片，全部完成：

1. **S1 稳态阅读**：任何入口打开报告 = 右栏并排显示（`preferFullscreen` 调用面与 `maybeAutoFullscreen` 整体退役）；终稿工具栏带字「专注阅读」主动进入宽幕三栏；退路唯一（「返回」或 Esc——对输入焦点、`aria-modal` 弹窗与 BriefView 自身 Esc 让路），回到进入前的滚动位置；宿主自带全屏图标保留（与「专注阅读」同义，包内无法移除）。
2. **S3 推理脉络一等公民**：终稿「过程」经注入的 `openProcess` → `revealGraphTab` 直达 `研究状态 › 推理脉络`（未注入时回落旧状态页行为）。
3. **S4 不打断**：HITL 挂起到达不再自动 `revealStatusTab`（[useStatusFeed.ts](../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts)）；信号 = 侧栏 HITL 卡置顶 + 右栏胶囊 + **全屏阅读时**终稿顶部琥珀提示（「去回答」退出全屏回对话问卡）；并排态对话就在眼前无需横幅。BUG-673 的 `avoidFullscreenOcclusion` 机制保留，仅响应用户主动打开。
4. **S2 收件台（2026-12-31 已由 [方案 3A Note](./2026-12-31-blank-start-screen-subtraction-and-collapsed-hitl.md) 正式退役）**：原首屏「你不在的这几天」（已退役 `packages/deep-research-pack/src/client/start-and-chrome/inbox-model.ts` 纯分区 + `packages/deep-research-pack/src/client/start-and-chrome/internal/ResearchInboxCard.tsx`，起题槽 order 4）。**摘要形态（2026-12-10 用户评审收敛）**：等你决定全保留（需要行动）；新报告只展示最新 1 张（brief `thesis.headline` 一句话结论）+ 计数行「还有 N 份新报告 · 都在左栏『研究报告』」；还在跑一行计数——完整清单住左栏，主列不铺第二遍；已读落 localStorage（会话 → 交付路径，新版本路径变化自动重新算新报告）；三组全空不渲染；只住起题首屏（非空白会话不渲染）。点击：等决定进会话、新报告并排打开终稿。

合同正本同步改写：[client-ui.md](../../../docs/contracts/client-ui.md)「稳态阅读与用户主权（V6.0）」——本篇取代 V5.5 铁律 1/3 的自动整屏默认（铁律 2 让路保留为提示形态；`delivery-watch` 的 live 交付打开终稿不变，交付时机 = 交付本身）。

## Alternatives considered

- **方案 A 改版（阅读拨盘 并排/宽读/专注 + 专注内话题切换器 + 待决策黄条 + 记忆档位）**：第一轮原型，用户评审否决——动作过大、丢弃既有思考。
- **报告成页（终稿升格主区面板）**：几何最稳但要把终稿从右栏页签体系整体搬走，报告与对话无法同屏；列为备选。
- **保留自动整屏但按「停留」计一次**：V5.6 草案——用户拍板拒绝：第一次整屏本身就是 surprise，「可进可退」必须由用户自己掌控。
- **「宽读」中间档**：收侧栏后右栏不会变宽（宿主无设宽接口，`ILayout` 仅 toggleSidebar），且用户已拍板撤销自动整屏，本档失去意义。

## Verification

- 每切片先红后绿：S1 [final-lifecycle.spec.ts](../../../tests/cockpit/client/research-final/final-lifecycle.spec.ts)（并排打开零整屏 / 带字专注按钮 / 全屏退路收敛 / Esc 与滚动位恢复）；S3/S4（过程直达推理脉络 / 挂起零抢跳 / 全屏横幅与去回答）；S2 `tests/cockpit/client/v60-inbox-contracts.spec.ts`（已随 S2 退役；当时覆盖分区矩阵 / 组件三组与一句话结论 / 点击行为与已读落盘 / 零空盒）。v55 旧断言与 status-feed-behavior 同变更改钉（不再自动整屏、挂起零 reveal）。
- 全量 `pnpm test`（396/396）、`pnpm verify`、`pnpm build`、`node tools/release/export-dist.ts` 全绿。
- 走查原型（`_backlog/_archived/research/calm-report-reading/prototype-overall-experience.html`）经无头 Chrome 24 项检查全过，评估材料不入产品。
- 未跑（如实分开）：真实通道九站人工实机走查记录在 issue 卡（用户业务验收）。

## Consequences

- 所得：换话题零被动跳转；首屏直接看到该看的；推理脉络一键可达；HITL 不再打断阅读。
- 代价：约 1024px 窗口下并排报告偏窄（~344px），想读得舒服点一次「专注阅读」；「新报告」已读是本机浏览器本地态，换设备不共享；brief 缺失的旧 run 只显示标题。
- 具名缺口：全屏仍盖住左栏（宿主全屏无「保留侧栏」形态）；无「设置右栏宽度」接口——都属 vendor 边界，需上游；对好奇心重的用户，推理脉络在并排态右栏较窄时看图要横向滚动。

## Related

- 后续：[v61-final-file-surfacing](./2026-12-10-v61-final-file-surfacing.md)（终稿文件面健壮化；收件台在本变更中收敛为摘要形态并退役 openGraph 直达）
- 被修订的决定：[v55-zero-confusion-native-research-ux](./2026-12-06-v55-zero-confusion-native-research-ux.md)（铁律 1/3 的自动整屏默认由本篇取代；三栏精读台、铁律 2 让路、四幕其余成果保留）
- 现行合同：[client-ui.md](../../../docs/contracts/client-ui.md)
- 后续收口：[V7 终局 UX 架构收口](./2026-12-15-v7-final-ux-architecture-closure.md)（保持 V6.0 S4 挂起不抢跳，新增顶栏胶囊与状态恢复横幅）
- 部分取代：[空白首屏彻底减法与左栏收起态 HITL 全局感知（方案 3A）](./2026-12-31-blank-start-screen-subtraction-and-collapsed-hitl.md)（2026-12-31 正式退役 S2 首屏收件台，并将收起态 HITL 感知迁入 `ResearchSidebarShell` / `ResearchHeaderLeading`；S1 / S3 / S4 原样保留）
- 卡与调研：[2026-12-09-v60-calm-return-experience](../../../_backlog/_archived/settled_issues/2026-12-09-v60-calm-return-experience.md) · calm-report-reading 调研（`_backlog/_archived/research/calm-report-reading/README.md`）
