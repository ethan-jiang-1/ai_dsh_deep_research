---
status: 已结
opened: 2026-11-30
---

# 推敲：C2 收件单点化——一个准入 owner、四处消费面、三篇校准样例

> 立卡：2026-11-30 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：none — 规则住在 [notes/README](../../../notes/README.md#何时写一篇)（三问 + class 句）与 [issue-to-note](../../methods/issue-to-note.md)（bug 默认 `none`）；理由证据 = 体检材料
> 父卡：[notes 信噪比计划](../../issues/2026-11-30-notes-signal-to-noise-program.md) ｜ 证据：[体检材料 §3.2](../../research/notes-signal-to-noise/2026-11-30-notes-signal-to-noise.md)

**问题与期望结果：** 收件条文本身正确，但散在四个消费面且措辞不同：`notes/README` 说「持久的决定理由」，分类表读起来像「修了 bug 就写」，`dev-loop` 的路由表按任务型写「必写」，`issue-to-note` 把 bug 的 Note 默认成「共享根因就写」。不同 agent 读到不同那条，就写出不同质量的 Note；语料里的 59 篇轮次框架又反过来教下一个 agent 写交付报告。期望：**准入只有一个 owner**，其余消费面全部指回它；语料里有三篇规则型样例作为 few-shot 校准。

**当前情况：** 同 diff 已落地五处：① [notes/README](../../../notes/README.md#何时写一篇) 加收件三问（边际价值 / 规则而非清单 / 表面）与「class 回答放哪，不回答写不写」；② [issue-to-note](../../methods/issue-to-note.md) 改为「bug 默认 `none`、批量共享根因不是 Note 触发器、Note 不得是交付报告」；③ [_backlog/README](../../README.md) 与 [bug-to-fix](../../methods/bug-to-fix.md) 的批 Note 默认同步收窄；④ [dev-loop](../../../docs/guides/dev-loop.md) 收尾改为「先按收件判据选载体」并给路由表加下游说明；⑤ [reviewing-a-delivery](../../../.agents/skills/reviewing-a-delivery/SKILL.md) 第 5 条改为「规则还是交付清单」。剩余：三篇校准样例与一次全仓 grep 核对。

**未决问题：** 三篇样例选谁——候选是 `verify-exit-truncation`（规则型 bug-fix）、一条 architecture 规则、一条 testing 规则；样例自身不改正文，只在 owner 节链出并各写一行「为什么是它」。是否需要给 Note 加 `Genre:` 字段——不做，格式保持与上游同构，判据靠三问与 review。

**下一步：** 选三篇样例 → 在 notes/README 的准入节内链出 → 全仓 grep「收件三问 / 准入只在这里判定」确认唯一 owner → `pnpm verify`。

## 已知与未决

- 已知：五个消费面的现行措辞与链接位置；分类表的误读点在「class 是分类还是触发器」。
- 未决：样例的最终三篇；是否需要在 `_backlog/methods/README` 的方法选择表里补一行「写 Note 前先过三问」（建议加，属同一 owner 的下游指针）。

## 方案与取舍

- **在 notes/README 内嵌三篇样例**：三条校准锚不是索引，不违反 `INDEX.md` 禁令；可接受。
- **给 Note 加 `Genre:` / `Rule:` 字段**：格式偏离上游，且新增字段没有门禁会立刻腐烂；否决。
- **只改 review skill、不改语料**：语料仍是 few-shot 反例，规则挡不住模仿；否决。
- **把三问复制到每个消费面**：四处副本必然漂移；否决，只留链接。

## 判据形状

- **权威事实**：`notes/README` 的准入节（唯一 owner）；四个消费面的相对链接。
- **读取方**：`md-links` / `md-anchors`（链接与锚点）、人工 grep、review skill。
- **坏输入**：第二个「准入」定义出现 → review 判红（不设机械门，避免把判断做成正则）；链接失效 → `md-links` 红。
- **旧形态**：分类表的误读不设 grandfather；本次一次改清。
- **反证**：`pnpm verify` 的 `md-links` / `md-anchors` 绿 + 一次 grep 记录（唯一 owner）。

## 验收标准

1. `notes/README` 的准入节含三问，且全仓只有这一处定义；`rg "收件三问|准入只在这里判定"` 的命中可逐条解释。
2. `issue-to-note`、`dev-loop`、`reviewing-a-delivery`、`_backlog/README` 全部链回 `notes/README#何时写一篇`。
3. 三篇校准样例在 owner 节内链出，各一行「为什么是它」；样例正文零改动。
4. `dev-loop` 路由表无「不因判据、只因任务型」的必写；`issue-to-note` 无「共享根因默认写 Note」。
5. `pnpm verify` 绿；报告列出五个消费面的改动与 grep 证据。

## 执行记录

- **准入 owner**：[notes/README](../../../notes/README.md#何时写一篇) 收件三问（边际价值 / 规则而非清单 / 表面）+「class 回答放哪，不回答写不写」。
- **五个消费面**：[issue-to-note](../../methods/issue-to-note.md)（bug 默认 `none`；共享根因不是 Note 触发器；Note 不得是交付报告）、[_backlog/README](../../README.md) 与 [bug-to-fix](../../methods/bug-to-fix.md)（批 Note 只在类级规则/守卫时存在）、[dev-loop](../../../docs/guides/dev-loop.md)（收尾先选载体 + 路由表下游说明）、[reviewing-a-delivery](../../../.agents/skills/reviewing-a-delivery/SKILL.md) 第 5 条（规则还是交付清单）。
- **三篇校准样例**已入 notes/README 准入节：verify-exit-truncation / value-level-oracle-boundary / search-fallback-seam，各一行「为什么是它」。
- **skill 金标准**重录（27 份）。
- **验证**：`pnpm verify` 全绿；`pnpm test` 324 pass / 0 fail。
- **去向 `none` 的理由**：规则住在 notes/README 与 issue-to-note，完整理由证据在体检材料；无独有决定需要新 Note；Wave 1 的 RFC 承接四存储政策。

## 关闭条件

五条验收有证据；报告列出样例选择理由与残余；卡与 Note 同变更归档。
