# Agent Note: Note = 规则 + 表面 + 时间戳证据——四存储分工与执行等级

Status: proposed

## Problem

`notes/` 同时出现三类症状：与代码/prompt 不一致（4 道事实门禁整树排除 notes，11 篇引已删除的 `docs/evaluation.md`，13 篇仍带已退役的 `> 历史注记`）；收件随 agent 波动（59 篇轮次框架、39 篇 fix 标题、23 篇逐文件清单，Note 变成 bug 卡的交付报告副本）；废弃件变噪声（19 篇零入链，2026-10-08 体检实证归档判据 8/8 被对抗证伪）。

根因是同一篇 Note 同时承担「现状文档、交付报告、决策记忆」三份工，而本仓上线物是 prompt + 组合：72 篇活跃 Note 提到 preset，多数决定的落点是 persona / skill / 手册 / 行配置，这些事实没有符号可检，snapshot 只证明「文本变了」、不证明「Note 里那句还成立」。把三种工拆给三个存储、并把现状事实赶回 `docs/`，是同时降低漂移、收件波动与噪声的唯一结构解。

## Proposal

### 1. 四存储，各管一根轴

| 存储 | 管什么 | 时态 | 门禁 |
|---|---|---|---|
| `docs/` | 表面、行、合同的现状 | now | `doc-paths` / `count-free` / `doc-now-only` |
| `notes/implemented/` | 规则 + 为什么 + 输掉什么 + 时间戳证据 | rule + then | `note-format` / `note-owner` / `note-seal` |
| `checks/`、`tests/` | 规则的证明 | 每次运行 | 自身 |
| `notes/archived/` | 封存的 then | then，封印 | `note-seal` |

判断口径：一句话如果描述「现在是什么」，它归 `docs/` 或生成物；如果描述「未来变更必须守什么」，它归 Note；如果只是「这次改了什么、怎么验的」，它归卡、PR 与测试，不归 Note。

### 2. 一篇 Note 的最小形状

1. **Rule**：一句未来变更可能违反的规则；
2. **Surface**：它约束谁（行 id / 角色 / 合同节 / oracle），不是它改过哪些文件；
3. **Alternatives**：输掉了什么、为什么输；
4. **Evidence**：带日期的红/绿证据，允许保留当时路径与计数；
5. **Link**：现状事实的 owner；链它，不抄它。

空间清单（逐文件改动、行号、当前计数）不进 Decision / Consequences；历史证据留在带日期的 Verification 或卡上。

### 3. 每条规则标执行等级

| 等级 | 含义 | 漂移形态 |
|---|---|---|
| 结构 | 行/工具不在组合里，做不到 | 加回来才破 |
| 门禁 | 有 gate 判红 | 改门禁才破 |
| oracle | snapshot / eval / 断言钉住 | 改行为才破 |
| 仅提示词 | 只有 persona/skill 正文要求 | 静默漂移 |
| 人工 | review / 验收 | 靠人记得 |

仅提示词级的规则必须指名一个 oracle（snapshot case / `model-experience` / `preset.e2e` 断言）；指不出就写明「无稳定 oracle」与重议条件。这一列不是新格式字段，写在 Decision 或 Related 的一句话里即可。

### 4. 收件三问是唯一准入

动笔前在卡上回答（owner = [notes/README §何时写一篇](../../README.md#何时写一篇)）：

1. 删掉卡、本次改动、测试与现行文档之后，这篇 Note 还剩哪一句？
2. 剩下的是一句未来变更可能违反的规则，还是一个输掉的方案加理由？
3. 这条规则约束谁（D 行 / 合同节 / 门禁 / oracle）？

三问答不出就不写。`class` 只回答「放哪」，不回答「写不写」。bug 默认 `none`：卡已有症状、根因、复现、判据与 `fix-evidence`，Note 只在修复长出一条超出该缺陷的规则时存在；批量共享根因不是 Note 触发器。

### 5. owner 边

`note-owner` 已上线：每篇 `implemented` Note 必须有现行 owner 出链（`docs/decisions|contracts|guides|testing|policy|architecture`、`tests/`、`checks/`、根 `AGENTS.md`）或任何 live `.md` 入链；Note→Note 不计。阶段一抓「零承接边」（13 篇，已清零）；阶段二在 C5 归档体检后收紧为「现行 owner」（当前残余 38 篇只有卡/Note 入链）。

### 6. 忘记仍是判据 + 小动作 + 封印

归档四分法不变：只描述小 UI / 纯机械的删除；理由不再指导未来但有历史价值的归档；完整被取代的先吸收再删；`proposed` 永不归档，过时即驳回。**不按年龄、字数、配额**。批量归档必须逐篇一行判定、报告与 `git diff --name-status` 对账、对抗抽样 ≥20%、重录 `archived/manifest.json` 封印。

## Alternatives considered

- **维持现状：Note 继续当交付报告**：语料会继续教下一个 agent 写清单；39 篇 fix 标题 + 59 篇轮次框架就是 few-shot 反例。否决。
- **只靠 docs，取消 notes**：决定理由、输掉的方案与负向保证没有家；`docs/` 只写 now，写不进「为什么不是另一个」。
- **给 Note 加 `Genre:` / `Rule:` 头字段**：格式偏离上游，且新字段没有门禁会立刻腐烂；用正文一句话 + review 检查即可。
- **owner 边只做出链**：67 篇红，其中多数由 D 台账或合同从反向拥有；会逼出为了过门禁而造的伪链接。
- **按年龄/字数批量归档**：上游明文排除，本仓 2026-10-08 体检已证判断不稳；年龄只会更糟。
- **把 `doc-paths` 直接扩到 notes**：Note 内路径有仓根 / 包根 / vendor 三种参照系，假红会淹掉真红；先统一链接口径，散文路径按 write-time 触达收敛。

## Acceptance criteria

1. `notes/implemented/` 零 `> 历史注记` banner；`note-format` 有对应红案例（已达成）。
2. 收件三问只住 `notes/README`，`issue-to-note`、`dev-loop`、review skill、`_backlog/README` 全部指回（已达成）。
3. `note-owner` 上线；13 篇零承接边清零；`gates.e2e --gate=note-owner` 绿（已达成）。
4. 5 篇模型可见面 Note 指名可解析 oracle，并记录是否加门禁（C4）。
5. C5 批报告与 `git diff --name-status` 对账；零未登记 live→archived 链接；封印重录。
6. 阶段二收紧：C5 后 38 篇卡/Note-only 件逐篇补现行 owner 或归档，`note-owner` 切到「现行 owner」口径。
7. 无新增上游格式差异；若有，登记在 `notes/README` 的差异表。

## Risks

- **判断仍是软的**：G2（无质量门禁）与 G4（归档判断只有入链可见性）不会消失；本提案只把可机械的边补齐，不假装质量可机检。
- **owner 边假信心**：门禁只证「有承接边且可解析」，不证「承接得对」；review 抽样复核语义，阶段二收紧前 38 篇是已知缺口。
- **oracle 覆盖不足**：5 篇试点可能指不出稳定 oracle；指不出就如实记「无稳定 oracle」，不加空链接。
- **迁移成本**：阶段二要逐篇读 38 篇 + C5 的文体型候选；一次做完会拖慢，按 C5 报告分批。
- **上游对齐**：本提案不改 Note 骨架与三生命周期；新增约束都在门禁边界与宪章句，不制造第三套写法。
