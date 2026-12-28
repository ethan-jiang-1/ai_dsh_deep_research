---
name: issue-to-note
description: Choose the durable carrier (none, rejected, proposed, implemented, deferred) for a confirmed issue or bug conclusion and record one 去向 line before closing.
whenToUse: An issue or bug has a confirmed conclusion and needs a durable home or is ready to close. Not for unresolved deliberation.
---

# 结论去向：选择持久载体

输入：已收敛结论的 issue（`待落地`/交付）或 bug（`修复落地`/`已修`），及 `## 验收标准` / `## 修复判据`。
输出：卡上单行 `> 去向：<值> — <目标>` 与目标载体；不重复搬运卡片的问题、讨论与文件清单。

## 1. 模式与准入

- **仅决策**：结论本身是交付物（选择/否决/延后），立即结案。
- **绑定实施**：`待落地` 留活跃至交付，同变更写 `implemented` Note 并归档。
- **待评审**：写 `proposed` RFC 并在同变更关原卡（关卡 ≠ RFC 获批）。
- 进 `notes/` 前须过 [notes/README §何时写一篇](../../notes/README.md#何时写一篇) 三问；**bug 与局部/机械修复默认 `none`**，仅在沉淀长期类级规则或推翻旧决定时写 Note。

## 2. 五值去向表

| 去向 | 适用条件 | 立即产出 | 关闭条件 |
|---|---|---|---|
| `none` | 合同、测试、卡本身或既有决定已承接 | 链接现有承接处 | 链接有效，业务归属清楚 |
| `rejected` | 明确不做，或实证否决了易被重提的诱人错路 | `notes/rejected/<class>/<date>-<topic>.md` + 活 `docs/` 入链 | Note 与活文档入链均在场 |
| `proposed` | 实施前需要显式评审 | `notes/proposed/<class>/<date>-<topic>.md` | RFC 在场并互链，同变更关原卡 |
| `implemented` | 沉淀约束未来的持久规则（非变更流水） | `notes/implemented/<class>/<date>-<topic>.md` | 规则、被否方案与真实回归齐备，同变更归档 |
| `deferred` | 以后再做 | 登记 `_backlog/triggers.md` 或 owning Note（无则写 `none`） | 重议条件可观察 |

## 3. 负知识核销（关任何卡前必问）

这次推敲是否实证排除了一个未来可能被重提的诱人错路？

- `不做` 且防复犯：出 `notes/rejected/` + 活 `docs/` 入链。
- `并入已有` / `以后做` 却杀了诱人错路：追加进既有 owning Note 的 `## Alternatives considered`，或独立出 `notes/rejected/` + 活 `docs/` 入链。
- `现在做`：普通落选方案写主 Note `## Alternatives considered`；独立高诱惑误路可另出 `notes/rejected/` 并互链。

## 4. 记录与关闭

`待落地` 期目标写 inline code；关闭时换 live 相对链接或显式 `none`：

```markdown
> 去向：implemented — `notes/implemented/<class>/<date>-<topic>.md`（交付时写）
> 去向：none — `docs/guides/dev-loop.md`
> 去向：deferred — `_backlog/triggers.md`
```

关闭不转移质量责任（P0 与公共行为业务验收归用户，技术证据归 agent）；载体随后迁移时同步更新 `去向` 链接。
