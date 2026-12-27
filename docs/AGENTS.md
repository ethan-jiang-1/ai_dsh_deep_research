# AGENTS.md — 文档标准（本仓 `docs/` 子树）

拥有 `docs/` 人读文档的层级归属、写作规则、UTF-8 字节预算与 slop 清单；Agent Note 格式归 [notes/AGENTS.md](../notes/AGENTS.md)。上游对标 `vendor/dsh/docs/AGENTS.md`。

## 层级归属（一处事实一个家，最大深度 2 层，零数字前缀）

| 层 | 拥有 | 不属于这层 |
|---|---|---|
| 根 [AGENTS.md](../AGENTS.md) | 每轮常驻指令（1 跳直链，每条 1–3 行） | 教程、历史、长流程 |
| 子树 `AGENTS.md` | 仅限该子树指令 | 根已承载的仓级规则 |
| 顶层 5 锚点 | 导航、写作标准、总架构、验证宪法、治理合同（无中央决策总表；依据 = [docs-standard-alignment](../notes/archived/process/2026-11-27-docs-standard-alignment.md) · [adr-lineage-dsh-native-ssot](../notes/archived/process/2026-12-04-adr-lineage-dsh-native-ssot.md) · [retire-decisions-ledger](../notes/implemented/process/2026-12-04-retire-decisions-ledger.md)） | 变更史、手抄注册表、第二决策索引 |
| `docs/contracts/` | 现行合同、不变量与边界（顶行带 `> **读法**：...` 并挂本域核心 `implemented/` 与活跃 `rejected/` 链接） | 教程、演变史、长备选论证、逐字段 API 表 |
| `docs/guides/` | 任务型操作手册 | 设计理由（→ `notes/implemented/`）、全局治理（→ `policy.md`） |
| `docs/reference/` | 查表字典与 `*.generated.md` 生成物 | 能扫描生成的手写清单 |
| `notes/` | 决策理由、否决方案与验证证据（禁链 `_backlog/_archived/` 或具体方法，只链 `triggers.md` 与池入口） | 当前合同（→ `docs/`） |
| 运行区 | 本次实际发生了什么 | 可复现回归（→ `tests/`） |

高层文档只描述主题与直接子项；子目录不建冗余 `README.md`，[docs/README.md](./README.md) 是 `docs/` 唯一清单。

## 写作规则

- **只写当前状态**：说现在是什么，不写变更史（历史归 git 与 `notes/`）。
- **机检链接与锚点**：只用相对 Markdown 路径（`md-links`）与真实锚点（`md-anchors`）。
- **禁段落墙**：每段一条规则，避免 >350 字单行压缩墙。
- **编号前缀消歧**：新编号词汇须与既有前缀分离（如 `S0–S3` vs `L0–L4`、`MS1–MS3` vs `M1–M3`），登记 [reference/glossary.md](./reference/glossary.md)。
- **禁手改生成物**：`docs/reference/*.generated.md` 由 `pnpm docs:gen` 产出并受 `pnpm verify` 守护。
- **省用强调**：只强调改变行为的那一句。
- **已知限制**：固定节名 `## 已知限制与延后工作`。
- **禁状态注记**：不写“已实现！/未来：…”。

## 预算与处置序（UTF-8 字节预算）

常驻文档上限由 [checks/doc-budgets.json](../checks/doc-budgets.json) 拥有，门禁 `doc-budgets` 强制（超限或缺登记即红；每件留 ≥5% 余量；根 `README.md` 门面升顶理由见 [public-readme-and-orca-brand-showcase](../notes/implemented/process/2026-12-28-public-readme-and-orca-brand-showcase.md)）。超限处置序：

1. **下放**：移至拥有它的层，原地留链接；
2. **压缩**：更短但不压单行墙；
3. **升顶**：改 manifest 并同变更写理由（上限过低是预算 bug）。

`contracts/`、`guides/`、`reference/` 不进 `doc-budgets.json`，靠审查与生成控制体积。产品模型可见面另有 [`checks/lib/repo/content-budget.ts`](../checks/lib/repo/content-budget.ts) 把守，两本账不互抵。

## slop 清单

- 同一规则多处重复（留一个 home，其余改链接）；
- 历史叙事：`之前/现在/不再/曾经/改名/移动`、PR/commit 号；
- 状态注记（“已实现！”、“未来：…”）；
- 手抄可生成的清单；
- 推理过程转述与长篇局部备选论证（合同页只用一行挂靠 `notes/implemented/` 与 `notes/rejected/`）；
- 段落墙（单行 >350 字）；
- 强调通胀；
- `implemented` Note 里的规格腔（“应该”、迁移计划、验收清单）。

**单页自足终检**：只有 HEAD、没有会话与 PR 历史的读者，能否解析本页全部引用并核实主张？不能即 CoT 泄漏。

## 分类与写作顺序

动笔前先分类：**tutorial**（有序路径，前置先于依赖，渐进引入）或 **reference**（查询范围与当前行为）；分量都大则拆分。作者顺序：定位层级 → 定详略 → 选类别 →（tutorial 排序概念）→ 下放细节 → 用链接替换解释。

配方页须与真实范本对齐（范本漂移先回改本页）。与上游逐条差异见 [reference/discipline-matrix.md](./reference/discipline-matrix.md) 源 3。
