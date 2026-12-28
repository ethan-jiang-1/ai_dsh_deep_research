# methods/ · 双 OS 方法路由

> **边界**：仅供 `_backlog/` 推敲与排查按需调用；持久规范沉淀进 `docs/` 或 `notes/`，`docs/` 不直连本目录具体文件。

## 1. 全局通用方法（直接使用已安装技能）

通用需求澄清、调研、方案、TDD、代码评审与排障已由全局技能承接（不再保留 `fad9000` 重复包装文件）：

| 需求 | 全局技能 |
|---|---|
| 需求澄清 / 边界追问 / 领域建模 | `grilling` · `domain-modeling` |
| 事实调研 / 原型验证 / 问题分流 | `research` · `prototype` |
| 模块接口 / 测试驱动 / 双轴评审 / 排障 | `codebase-design` · `tdd` · `code-review` · `diagnosing-bugs` |

外部技能的 tracker/模板不替代本仓卡片路径、状态机（[_backlog/AGENTS.md](../AGENTS.md)）或用户授权。

## 2. 本仓特有方法（4 份）

| 当前情况 | 方法 | 产出位置 |
|---|---|---|
| 已建缺陷卡（单卡或同批），要从 `排查中` 走到 `已修` | [bug-to-fix.md](bug-to-fix.md) | 表面/边界、复现、根因、类、`fix-evidence` 与归档 |
| 已修 BUG，要让同类邻接变体也红 | [class-level-guards.md](class-level-guards.md) | 失败类、守卫形态与测试文件 |
| 新增/修改读取散文或自由输入的机器判据 | [judgment-design.md](judgment-design.md) | `## 判据形状` + 变异矩阵 |
| 结论已确定，需选持久载体（`none/rejected/proposed/implemented/deferred`） | [issue-to-note.md](issue-to-note.md) | `去向：` 行与载体/关闭 |

方法维护：保留 `name` / `description` / `whenToUse` frontmatter；不在方法文件里维护进度或待办。
