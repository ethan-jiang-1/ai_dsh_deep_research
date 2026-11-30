---
topic: notes 信噪比
intent: 为 notes 收件、活性与归档的机制调整提供可复核的体检数据、根因与目标形态。
---

# notes 信噪比体检：三症状、一根因、四存储

> 基线 = 2026-11-30 工作树（`notes/` 与 DSH 对齐当日）。口径与命令在 §7，全部可复跑。
> 本文只做体检与目标形态；实施授权与顺序归[计划卡](../../_archived/settled_issues/2026-11-30-notes-signal-to-noise-program.md)。

## 0. 一句话

三个担忧是同一结构性失配的三症状：**Note 同时承担「现状文档、交付报告、决策记忆」三份工，而本仓上线物是 prompt + 组合，不是文件**。把存储按「now / rule+then / proof / sealed」拆开，并把现状事实赶回 `docs/`，三个问题同时消一半；剩下一半是质量判断，无门禁，只能靠校准样例与对抗自审。

## 1. 方法与口径

- 活跃 Note = `notes/implemented/*/*.md`，排除各层 `AGENTS.md`；冻结件 = `notes/archived/*/*.md`。
- 「入链 / 出链」只数 Markdown 链接，不含反引号散文路径；自指不计。
- 「owner 边」= 指向 `docs/decisions.md`、`docs/contracts/`、`docs/guides/`、`docs/testing.md`、`tests/`、`checks/` 的链接；反向（这些现行面链回 Note）同样算。
- 「轮次框架」= 正文出现「本轮 / 这一轮 / 第二轮 / 第三轮 / 核查提出 / 批次」之一。
- 人数与字节数取工作树；对照上游取 `vendor/dsh/.agents/notes/implemented/`（只数英文正文）。

## 2. 体检数据

| 指标 | 值 | 口径 |
|---|---|---|
| 活跃 Note / 冻结 Note | 146 / 145 | 文件计数 |
| 活跃正文体量 | ~1.27 MB | 字节合计 |
| 中位 / P90 单篇 | 8,237 B / 12,577 B | 字节分布 |
| 带 `## Verification` | 141 / 146 | 标题匹配 |
| Verification 段落占正文 | 21.6% | 逐行归属到下一个 `##` |
| 轮次框架 | 59 / 146 | 关键词 |
| 标题含 fix/repair/round/residual/hardening | 39 | 文件名 |
| 逐文件清单型（≥5 条实现文件链接） | 23 | Markdown 链接 |
| 正文提到 preset/presets | 72 | 关键词 |
| 引 `docs/evaluation.md`（文件已不存在） | 11 篇（9 篇裸路径，2 篇链接标签未改） | 全文匹配 |
| 仍带 `> 历史注记` banner | 13 | 行首匹配；16 篇提到该 token |
| 零入链（任何 tracked `.md` 都不指向它） | 19 | 反向链接 |
| 被 `docs/` 入链 | 57 | 反向链接 |
| 无 owner 边（双向） | 13 | 出链 ∪ 现行面入链 |
| 上游 implemented 中位 / P90 | 865 词 / 2,772 词 | 空白分词 |

读法：字数不是判据（上游明文排除），但**构成**是判据的代理——59 篇轮次框架 + 39 篇 fix 标题 + 23 篇逐文件清单，说明相当一部分 Note 是「本轮交付报告」，而交付报告的证据已经住在卡、测试与 git 里。

## 3. 三症状与根因

### 3.1 漂移：门禁在 notes 门口停住

`doc-paths`、`count-free`、`doc-now-only`、`doc-drefs` 四道「事实必须为真」的门禁，全部把 `notes/` 整树排除，理由是「notes 是历史层」；只有 `md-links` 管链接。可是 `implemented/` 的 `## Decision` 是现在时，`implemented/AGENTS.md` 也要求事实随实现同 diff 更新。

实测后果：

- 11 篇把 `docs/evaluation.md` 当现行文件引用；同样的引用在 2 处链接里已改指 `docs/testing.md`，正文没跟上。
- 13 篇仍带 `> 历史注记（日期）`。宪章和两个开发技能都写明第三态已退役，`note-format` 只拒 `> 状态：` 这个旧 token，不认新 token。
- 手册注入预算 `maxBytes` 在 8 个 yml 里是 `22528`，在 Note 里是 `16KB → 18.5KB` 的历史叙事，`docs/` 没有这个数。code 是 owner 没错，但 Note 没有可链的 owner。

这不是疏忽，是**把现状事实抄进了 Note**：一个事实两个家，必然有一个先烂。2026-11-30 的对齐修好了链接，没有修事实。

### 3.2 收件：条文正确，语料在教下一个 agent 写错

[notes/README §何时写一篇](../../../notes/README.md#何时写一篇) 的准入是对的：「代码、测试与现有文档解释不了的为什么」。漏在两处：

- **分类表被当成触发器。** `bug-fix` 一行写「修一个缺陷」，读起来就是「修了 bug 就写」。分类回答的是「放哪」，不是「写不写」。
- **语料本身是 few-shot。** 59 篇轮次框架、39 篇 fix 标题；典型样本是 7 张卡的逐文件交付报告，而 bug 卡里已有症状、根因、复现、修复判据与 `fix-evidence`，还链回 Note。Note 的边际价值接近零，只新增一个漂移面。

结果：不同 Coding Agent 的差异不在判据，在模仿的样例。规则挡不住 few-shot。

### 3.3 噪声：归档判据没有可执行面

146 活跃 / 145 冻结；19 篇零入链；只有 57 篇被 `docs/` 引用。

[2026-10-08 的存量体检](../../_archived/research/notes-stocktake/2026-10-08-notes-stocktake.md) 已经做过三轮独立判定：宽口径 72/72 全留，严格口径判 23 篇可归档，对抗证伪把严格口径的 8/8 全部打回。同一判据、同一语料，换种问法就得到几乎不相交的名单。根因写得准：**归档判断没有可执行面**。

为什么没有？因为 Note 里只有散文，没有「规则 + 它约束的表面」。散文的真假无法查，只能重读；重读就是判断；判断就不稳。

## 4. 失配的根源：上线的是组合，Note 却在抄文件

DSH 的机制是：一切皆 plugin，注册即 effect，没有特权核心；运行中的 `dsh` 是启动时按层组合出来的 plugin 树（profile → bundles → patch → preset）。本仓的上线物因此是四类面的乘积：

| 面 | 载体 | 守它的人 |
|---|---|---|
| 组合行 | `cordis.patch.yml`、`presets/*.patch.yml`、`workers/*.patch.yml` | `preset-structure` / `row-deps` / `role-list-sync` |
| 模型可见文本 | persona、`presets/<role>/skills/`、`content/` 手册与模板 | `content-shape` / L1 真挂载 / snapshot B / 模型体验档 |
| Host 代码 | `src/{client,startup,defaults,guards,fetch-fallback}` | typecheck / 面归属 / `client-load.entry` |
| 部署形态 | bundle + custom profile 安装 | `release.entry` / `lifecycle.entry` |

三条推论：

1. Note 的事实面若绑在文件路径上，就绑在了最容易变的一层。行 id、角色名、合同节、oracle 都比路径稳定。
2. Prompt 是运行时合同，但没有编译器。唯一 oracle 是 snapshot B（渲染后文本逐字钉住）与真模型档；snapshot 只证明「文本变了、要重录」，不证明「Note 里那句话还成立」。
3. 同一条 Note 里的两条规则可能一硬一软。`Lead 不挂 tool-web` 是结构缺失且被 `tests/pack/scripts/presets.spec.mjs` 断言；`非 Lead persona 禁止调用 spawn_teammate` 只是提示词禁令，vendor 在 profile 级启用 Team，机器抓不到。

所以「和上线的东西一致」在本仓要落成两句话：**和组合面 + oracle 一致**，不是和文件路径一致；**规则要标执行等级**（结构 / 门禁 / oracle / 仅提示词 / 人工），否则读者会把软保证当硬引用。

## 5. 四存储目标形态

| 存储 | 管什么 | 时态 | 门禁 |
|---|---|---|---|
| `docs/` | 表面、行、合同的现状 | now | `doc-paths` / `count-free` / `doc-now-only` |
| `notes/implemented/` | 规则 + 为什么 + 输掉什么 + 时间戳证据 | rule + then | 形状门禁 +（待补）owner 边 |
| `checks/`、`tests/` | 规则的证明 | 每次运行 | 自身 |
| `notes/archived/` | 封存的 then | then，封印 | `note-seal` |

一篇 Note 的最小形状：

1. **Rule**：一句可违反的规则。
2. **Surface**：它约束谁（行 id / 角色 / 合同节 / oracle），不是它改过哪些文件。
3. **Alternatives**：输掉了什么、为什么输。
4. **Evidence**：带日期的红/绿证据，历史，可保留原样。
5. **Link**：现状事实的 owner；不抄现状。

三个担忧因此各自变形：

- **漂移**：Note 不再抄现状 → 没有可漂移的副本；规则真假由 oracle 钉住。
- **收件**：准入变成「删掉卡、PR、docs 之后，这篇 Note 里还剩哪一句？」剩下的是规则或「输掉的方案 + 理由」才写。
- **噪声**：规则指名了表面 → 「表面还在、规则还约束它吗」可查；表面没了，就是移除记录（写 reintroduction 条件）或归档。

## 6. 机制清单与红证

| 机制 | 做什么 | 红证 |
|---|---|---|
| M0 语料清账 | 死引用、第三态、`note-format` 红集 | 11 篇 `docs/evaluation.md`；13 篇 `> 历史注记` |
| M1 收件单点化 | 一个准入 owner + 分类表澄清 + 校准样例 | 59 篇轮次框架 / 39 篇 fix 标题 |
| M2 owner 边 | `note-owner` 门禁；双向 owner 边 | 13 篇无 owner 边（收紧口径可到 67） |
| M3 prompt oracle | 模型可见面 Note 指名可解析 oracle | 72 篇提 preset，0 篇指名 oracle |
| M4 归档体检 | 按 `archiving-a-note` 批处理 + 报告对账 | 19 篇零入链；8/8 对抗证伪 |

## 7. 复现

```sh
# 计数与体量
ls notes/implemented/*/*.md | wc -l
ls notes/archived/*/*.md | wc -l
cat notes/implemented/*/*.md | wc -c

# 漂移面
grep -rl "docs/evaluation.md" notes/implemented/ | wc -l
grep -rl "^> 历史注记" notes/implemented/ | wc -l
grep -rln "历史注记" notes/implemented/ | wc -l

# 收件面
grep -rlE "本轮|这一轮|第二轮|第三轮|核查提出|批次" notes/implemented/*/*.md | wc -l
ls notes/implemented/*/*.md | grep -cE "fix|repair|round|residual|hardening"
grep -rl "^## Verification" notes/implemented/*/*.md | wc -l

# 门禁范围（四道都排除 notes/）
grep -n "startsWith('notes/')" checks/verify/gates/a-docs.mjs
```

## 8. 诚实边界

- 入链/出链只数 Markdown 链接；A 在散文里用反引号指 B，这里算零边。所以 19 与 13 是保守下界，不是「无主」的终审。
- 13 篇第三态是行首 banner 计数；正文里提到这个 token 的另有 3 篇，不都是违规。
- 「逐文件清单型」用 ≥5 条实现文件链接做代理，会漏掉用反引号罗列文件的 Note；23 是下界。
- 归档判断本身不可机械判定；本报告只给可复核的边，不给归档名单。真正的判定按 [archiving-a-note](../../../.agents/skills/archiving-a-note/SKILL.md)。
- 上游对照只取 `implemented/`，不含 `archived/`；中位词数不是质量标准，只用于说明本仓的文体偏重。
