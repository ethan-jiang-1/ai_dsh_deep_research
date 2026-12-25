---
topic: Story Charter 驱动的端到端探索（第一轮）— 用户旅程、领域真态与对抗变体
intent: 冻结本轮 5 条 Story Charter 的边界、oracle、对抗变体与停止条件，先写预期再实跑
---

# Story Charter 第一轮 — 用户旅程探索

> 依据：[docs/contracts/client-ui.md](../../../../docs/contracts/client-ui.md) · [data-model.md](../../../../docs/contracts/data-model.md) · [run-forms.md](../../../../docs/contracts/run-forms.md)
> 依据（方法）：[exploratory-verification SKILL](../../../../.agents/skills/exploratory-verification/SKILL.md) · [E2E 发现雷达宪章](../../../../docs/testing.md#e2e-radar-charter)
> 用户 2026-12-25 直派：要「报 BUG 出来」，不能空跑。本轮以 BUG 卡为第一产出，资产下沉为第二产出。

## 冻结边界（先写后跑）

- **锚点**：HEAD = eedeb06e（短号；2026-12-25，工作树干净）。
- **输入**：`tests/fixtures/client-load-home`（干净 seed：1 条绑定已交付会话 `drt_unsc-p5-members` + 1 条未绑定会话 + 归档 bundle）；不依赖 dev home 与凭据。
- **载体**：`withExploratorySession`（真 DSH Web + 真 Chromium，keyless）；一次 boot 一条 charter 为主。
- **判对错的 oracle**：只取合同条文 + 盘上 bundle 真值 + 同一事实的独立折算（`final-target` / `run-fold` / `review-readiness` 等纯件）。**不读实现源码反写预期**；源码只用于选定位器（灰盒只决定「先去哪」）。
- **不做的**：不改产品代码；不调用真模型；不把发现留在新的慢速 E2E 里。
- **预算**：真浏览器 boot ≤ 4 次；墙钟 ≤ 90 分钟（另加等待主机负载回落的空档）；发现即停手 repro-first。
- **停止**：5 条 charter 跑完或预算用尽 → 分诊（真缺陷 / 空假设 / 歧义）→ 真缺陷落 BUG 卡；可机械化的按 [adding-a-test-asset](../../../../.agents/skills/adding-a-test-asset/SKILL.md) 选最低可见层下沉，负控先红后绿。
- **未跑 ≠ 通过**：每条 charter 结尾必须记「已跑绿 / 已跑红 / 未跑」与原因。

## SC-01 已交付报告的「读终稿」主链路

- **前置状态**：seed 绑定会话已交付 `drt_unsc-p5-members`：`final/v1.md` 在场、`delivered.json` 的 present.path 指向它、`review.md` 顶部终局块 readiness PASS、`evidence/` 9 张（含 `_failed.md`）。
- **跨步动作（≥2 互异）**：左栏「研究报告」书架打开绑定会话 → 「研究状态」页签 → 点「读终稿」→ 终稿页签 → 切「核查清单」→ 切「审计版」→ 「专注阅读」→ Esc / 返回。
- **前端可见预期**：终稿正文含 v1 的 marker（「截至 2026 年，联合国安理会五个常任理事国」）；版本切换器只有 v1；证据计数与盘上一致；核查清单不伪造；全屏进出后回原位置。
- **领域真态**：`drt_unsc-p5-members/final/v1.md` 的 marker 与交付回执 present.path；`review.md` 的 readiness；`evidence` 目录计数。
- **对抗变体**：① 交付后把 `final/v1.md` 移走 → 终稿必须显性失败态（不得拿 `final.md` 冒充已交付）；② 新增未交付 `final/v2.md` → 不得显示为已交付版本；③ 切 en → 工具栏/页签仍是可读英文。
- **oracle 来源**：client-ui §2.6 / §2.1；final-target / run-fold / review-readiness 盘侧折算。
- **预算**：1 次 boot（+ 1 次对抗变体重载）。
- **停止**：逐项记录绿/红；红即 repro-first 留证。

## SC-02 归档 → 已归档抽屉 → 恢复

- **前置状态**：同 SC-01 的绑定会话；侧栏三段式参谋台在场。
- **跨步动作**：绑定会话行菜单 → 归档 → 行从列表消失 → 打开「已归档」抽屉 → 点恢复 → 行回到原分组。
- **前端可见预期**：归档后研究报告书架不再有该行、已归档抽屉出现该行；恢复后回到研究报告且「读终稿」仍可点；不丢所属工作区。
- **领域真态**：workspace/session 服务的归档集合（经 RPC 读回）与 UI 一致；bundle 文件未被改动。
- **对抗变体**：归档当前打开的会话 → 是否给出可恢复出口；刷新后归档态保持；恢复后再刷新仍保持。
- **oracle 来源**：client-ui §2.1「可恢复已归档抽屉」+ 侧栏行为单测契约。
- **预算**：1 次 boot。
- **停止**：三步绿/红记录；红即留证。

## SC-03 方法与档案 → 研究档案 → 跨会话「打开终稿」/ 续跑预填

- **前置状态**：seed 有 1 条 owned run 与 1 条归档 bundle；有未绑定会话。
- **跨步动作**：从未绑定会话点「方法与档案」→ 研究档案 → 对 owned run 点「打开终稿」→ 应切回所属会话并展开终稿；回到 Hub → 孤儿 run 的「在新会话中续跑 →」→ 草稿预填但不自动发送。
- **前端可见预期**：切回的会话标题 = 所属会话；终稿页签内容 = 该 run 的 final；草稿只在 composer 出现，不产生新发送事件。
- **领域真态**：目标 final 路径与盘上 bundle；会话归属（`researchRun` 投影 / cwd）。
- **对抗变体**：从另一个会话的 Hub 点 owned run（不是当前会话）；点孤儿 run 的续跑入口。
- **oracle 来源**：client-ui §2.4「会话归属精确反查」。
- **预算**：1 次 boot。
- **停止**：归属与预填两条结论。

## SC-04 开题默认 → 写盘 → 刷新读回 → 清空

- **前置状态**：seed 工作区无 `research-defaults.json`；Hub「开题默认」页签可用。
- **跨步动作**：方法与档案 → 开题默认 → 选「深度档」→ 等文件 → 刷新页面 → 回 Hub → 应显示 deep → 选「自动」→ 文件字段消失。
- **前端可见预期**：写盘成功 UI 反馈；刷新后读回不退回自动；unset 后无 `auto` sentinel。
- **领域真态**：`research-defaults.json` 的 `effort` / `revision`（1 → 2）。
- **对抗变体**：把 `research-defaults.json` 写成坏 JSON 再刷新 → UI 必须显性告警，不得静默当自动。
- **oracle 来源**：client-ui §2.3「项目默认与条件显性胶囊」。
- **预算**：1 次 boot（+ 1 次坏文件重载）。
- **停止**：写盘/读回/坏文件三态。

## SC-05 语言切换（en）后的终稿 / 状态 / 方法库

- **前置状态**：seed 绑定会话，locale 默认 zh。
- **跨步动作**：设置 locale=en → 打开绑定会话 → 研究状态 → 终稿 → 方法库 → 切回 zh。
- **前端可见预期**：用户可见文案有英文、不出现裸 key；主 tab 无截断；切换后中文回来。
- **领域真态**：locale 设置经 `settings/update` 读回。
- **对抗变体**：en 下刷新后仍 en。
- **oracle 来源**：client-ui §4「界面文案 day-one 双语」。
- **预算**：1 次 boot。
- **停止**：截图 + 文案记录；本轮若预算不足记「未跑」。

## 分诊口径（先定）

- 真缺陷 → `_backlog/bugs/BUG-<n>-<slug>.md`（`source: e2e` 或 `runtime`，附 `## 抓法` / `## 复现` / `## 根因（假设）` / `## 牵出的失败类`）。
- 可机械化的一类 → 先注入回归看红 → 还原 → 写矩阵/契约 → 登记台账。
- 空假设 → 记「已探索、无发现」+ 日期，**不写「没有 bug」**。
- 契约歧义 → 记观察，不擅自选一边。
