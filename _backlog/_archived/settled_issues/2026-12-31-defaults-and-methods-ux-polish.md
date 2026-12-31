---
status: 已结
opened: 2026-12-31
---

# 推敲：开题默认弹窗与方法库局部 UX/UI 精细化调优

> 立卡：2026-12-31 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/feature/2026-12-31-defaults-and-methods-ux-polish.md)（业务验收：用户）

**问题与期望结果：** 「本项目开题默认」弹窗与「方法库」页面主轮廓已稳定，但存在若干影响首次用户快速掌握与无障碍选择的细节摩擦（术语与重复文案、默认 `380px` 弹窗偏窄无滚屏、来源胶囊浅色无描边与「本地」歧义、绿条保存跳动、方法库「保存交方法编辑 / 在工作台继续 / 路由头召回 / HITL1」黑话、点击编辑被拦在空白访谈页、宽屏无行宽约束、8 视角弹窗被锁 380px 单列等）。期望在**不改大布局轮廓与盘上 Schema** 的前提下，按红蓝对抗收敛的 v2 + v3 方案全量落地并保持双语、单测、门禁与真浏览器全绿。
**当前情况：** 已全量落地（`LensesView.tsx` 保持不动，8 视角弹窗拓宽至 `760px` 与副标题落于 `ResearchHubPanel.tsx` / `hub.module.css`），完成 Fresh-Context 双轴独立审查（Spec 1/2/5 + Standards 0/4/7 全部修闭）、补齐负控与边界单测并收紧两份 CSS 棘轮（hover 清零），全量 L0/单测（383/383 文件、3,563 用例）/类型/lint/0 克隆/发布检查与真 Chromium `client-load.entry`、`preset.e2e` 均全绿，已沉淀 [Note](../../../notes/implemented/feature/2026-12-31-defaults-and-methods-ux-polish.md) 并同变更归档本卡与研究题 [defaults-and-methods-ux-polish](../research/defaults-and-methods-ux-polish/README.md)。
**未决问题：** 无（业务体验待用户在桌面端抽查）。
**下一步：** 已结归档。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md) §2.3–§2.4、§4：全产品唯一 `DefaultsModal`，不直写盘；方法库保持全幅双栏 + 次级 8 视角弹窗；保留 `源自 drt_*` 磁盘溯源（沿用 `non-dsh-ux-polish` Wave 1 裁决）；严守 D18（预填草稿绝不自动发送）、`client-vocab.ts` 禁用词表、`client-tokens` 令牌门禁与 day-one 中英双语同步。
  - `notes/rejected/` 与 `notes/implemented/feature/2026-11-12-project-research-defaults.md` / `2026-12-15-v7-final-ux-architecture-closure.md`：核对无冲突；`research-defaults.json` 与 `method-library.md` 盘上格式零改动；`BUG-476`（点击 `来源 › 自动` 仅清 `families` 保留 `authority/recency`）、`BUG-694`（英文面板零 CJK）、`BUG-462`（`DefaultsButton` 不挂重复原生 `title`）全部保留并护航。

## 方案与取舍

基于红蓝对抗（详见 [红蓝对抗纪要](../research/defaults-and-methods-ux-polish/2026-12-31-red-blue-adversarial-review.md)）落地 **17 项局部调优（V2-1~10 + S1~S7）**，同时明确砍掉 4 项加噪/踩雷设计（菜单内双行 ReactNode、读者 3 枚示例胶囊、来源灰底套盒、方法库 2×2 格与 01–04 编号/列表底提示）：

1. **开题默认（`DefaultsModal` / `DefaultsPanel` / `DefaultsButton`）**：
   - `DefaultsModal` 放宽至 `min(440px, 100%)` 并补 `max-height: 100%` + `contentClassName` 滚屏护栏；
   - 去黑话/去重复脚注，建立对称分工句（`管深浅、形态与信源` ↔ 方法库 `管怎么查和写`），顶部方法条展示 `BUILTIN + custom` 真实总数并经 `displayNameOf` 国际化；
   - `深度` 升级为 DSH 原生 4 档 `SegmentedControl`（`自动 | 快答 | 标准 | 深度`）+ 悬停/聚焦预读动态 1 行说明；
   - `输出形态` + `目标读者` 统一纵向对齐（非空时提供内联 `×` 一键清空）；
   - `来源类型` 以 `0.5px` 极淡分隔线区隔，统一原生 `Pill` + `1px` 轻描边（`自动` 中性激活、6 项多选品牌淡底 + `✓`），`本地` → `本地文件`，滑过/聚焦 1 行回显各类说明；`权威/时效` 紧凑双列并消解「自动 vs 不限」；
   - 非自动控件轻着业务蓝微边；底部固定单行状态槽展示自然语言人话回读（复用 `defaultsSummaryItemsOf`）+ 清除后 5 秒可「撤销」（告警/错误仍独立醒目展示并保留 `data-testid="defaults-receipt"`）；补齐 `<label htmlFor>` / `aria-describedby` 无障碍绑定；
   - `DefaultsButton` Tooltip 补入默认方法与行动提示，`max-width: 220px → 260px`。
2. **方法库与分析视角（`ResearchHubPanel` / `MethodLibraryView` / `views.tsx` / `store.ts` / `LensesView` / `text-fold.ts`）**：
   - 全链去黑话（副顶栏、编辑按钮 `编辑方法`、删除确认、表单提示与 `metaHintWhenToUse` 去 `HITL1`）；
   - 左栏换用 DSH 原生 `SegmentedControl`（带数量标、窄栏防溢出）、0px 跳动 31px 顶部槽（我的库搜索+内联 `×` / 内置参考轻导语）、`↑/↓` 键盘漫游、列表微标（`★ 默认` 与旧条目 `缺摘要`）；
   - `store.beginEdit(entry, { stage?, focusField? })` 默认直入 `'form-check'`（保留顶部「访谈」tab 且保持 `MethodCoachPanel` 挂载），旧条目缺摘要收拢为友好引导条 + **`补填摘要 →`** 直聚焦 `summary`；
   - 详情页新增 **`用此方法起题`**（复用 `ResearchHubPanel` 已有 `startResearch(prompt, cwd)` + `buildMethodDraftInstruction`，仅预填草稿不自动发送，严守 D18）；
   - 详情正文限宽 `760px` 极简编辑风纵向分区（仅 `不承诺` 轻边界区）+ `src/lib/shared/text-fold.ts` 新增括号感知纯函数 `splitDisplayClauses`（只读折条，零改原文）；删除操作降噪 + flex 确认条；
   - `SourceSelectionView` 保持三段同时可见且内置参考默认只读预展首条（不触发 `draftDirty`）；
   - `8 种内置分析视角参考` 弹窗放宽至 `min(760px, 100%)` 恢复双列网格并补 1 句定位副标题。

## 判据形状

不适用（不新增或修改机器判据 / 盘上工件 schema）。

## 验收标准

- [x] `DefaultsModal`、`DefaultsPanel`、`DefaultsButton`、`ResearchHubPanel`、`MethodLibraryView`、`views.tsx`、`store.ts`、`text-fold.ts` 及中英双语词典全部按方案落地（`LensesView.tsx` 保持不动，8 视角拓宽与定位副标题落于 `ResearchHubPanel.tsx`/`hub.module.css`），无硬编码 hex / 幽灵 token / 禁用词 / 英文 CJK 泄漏。
- [x] 逻辑衔接无退化：盘上写盘/清空/撤销、BUG-476 来源自动保留权威时效、Method Editor 保存队列与访谈切换、脏草稿离场守卫、D18 预填草稿不自动发送均通过单测验证。
- [x] 新增 `splitDisplayClauses`（含括号内分号与边界负控）、`beginEdit(entry, { stage, focusField })`、清除撤销（含失败回滚/会话切换/编辑失效/pending 竞态负控）与 `onStartWithMethod` 行为单测，同步更新受影响的既有单测与 `client-load-audit.support.ts`。
- [x] `pnpm build`、`pnpm verify`（39/39）、`pnpm test`（383/383 文件、3,563 用例）、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（0 clones）、`pnpm release:check` 与真浏览器 `checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home` 全绿。
- [x] 完成双轴自审（Standards + Spec），沉淀 [2026-12-31-defaults-and-methods-ux-polish.md](../../../notes/implemented/feature/2026-12-31-defaults-and-methods-ux-polish.md) 并同步归档本卡与研究题。

## 关闭条件

全部验收标准通过、完成双轴审查且无未解决 Blocker/Major、沉淀 `implemented` Note 后，同变更翻 `已结` 并归档本卡与研究题目录。
