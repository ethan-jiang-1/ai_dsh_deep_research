# 审查期代码与架构判断标准

> **读法**：本页仅在**审查阶段**（低上下文压力）由 Standards 审查代理读取，不塞进实现期常驻上下文；工具（`oxlint`、`tsc`、`pnpm verify`、`semantic-guardrails`，见 [code-discipline.md](./code-discipline.md) 与 [policy.md](../policy.md)）已机械检查的条目一律不重复。

## 核心判断标准（RS1–RS7）

- **RS1 · 深模块与唯一真源**：同一判据、状态折算、写绑定、路径校验或版本选择只保留一份深实现，调用方不得绕开公共正本再抄局部 regex 或条件链。新增模块或包装函数必须过 **Deletion Test**：删掉它若复杂度随之消失（纯透传），则应内联删除；只有把散落复杂度收拢进小接口才值得存在。
- **RS2 · 公开 Seam 即测试面**：组件、工具与流程测试优先穿过公开 Seam 或 DSH 原语（W1–W5）；禁止新增 `readFileSync` 源码正则测试或用手传 `stubAs` 假装覆盖真实装配接线。合并或深化深模块后，应替换并清理冗余浅模块旧测试（**Replace, Don't Layer**），而非继续堆叠补丁用例。
- **RS3 · 垂直切片穿全消费者**：凡修改共享 Schema、`ReadinessBinding`、`VerdictRound`、`RunBundle` 身份或交付前置合同，同 diff 必须覆盖 `packages/deep-research-pack/src/`、`checks/lib/`、`mcp/src/` 与 `src/client/` 的全部受影响消费者；漏接任一消费者或留双口径即 blocker。
- **RS4 · 失败路径与异步终态**：有状态逻辑与跨 I/O 流程须显式处理会话切换、空态、缺失/损坏、删除当前选中项、写失败回滚与 `abort` / `dispose` 资源归零；不得仅验证正常路径或吞错凑绿。
- **RS5 · Fowler 坏味道基线**：以下条目仅为**判断建议**，不充当硬违例；本仓成文标准与合同始终覆盖本基线，工具已机械拦截的项直接跳过。

| 坏味道 | 识别特征 | 倾向改法 |
|---|---|---|
| `Mysterious Name` | 函数、变量或类型名不能直说职责或所装内容 | 改名；若想不出诚实名字，先厘清设计 |
| `Duplicated Code` | 同一逻辑骨架在多处 hunk 或文件中重复出现 | 抽取共享深函数或正本，所有调用方复用 |
| `Feature Envy` | 函数频繁深入他人数据结构胜过自身 | 迁回它所羡慕的数据所属模块 |
| `Data Clumps` | 同一组字段或参数反复结伴传递 | 打包成具名类型或参数对象 |
| `Primitive Obsession` | 用裸字符串或基础类型承载有边界的领域概念 | 提炼小型值类型或闭集联合 |
| `Repeated Switches` | 围绕同一判别值的 `switch`/`if` 阶梯散落多处 | 收敛为单一映射表或统一派发入口 |
| `Shotgun Surgery` | 一个逻辑变动迫使在许多无关文件做零散同步 | 把一起变化的知识聚拢进同一模块 |
| `Divergent Change` | 同一文件因完全无关的多种原因反复修改 | 按变更原因拆分各自内聚的模块 |
| `Speculative Generality` | 为未发生的需求预留抽象、参数或扩展钩子 | 删除并内联，等第二个真实 adapter 出现再抽象 |
| `Message Chains` | 长串 `a.b().c().d()` 暴露深层内部结构 | 在首层对象背后隐藏导航步骤 |
| `Middle Man` | 函数或包装层几乎只负责原样转发 | 删掉中间层，直调真实目标 |
| `Refused Bequest` | 实现方忽略或推翻继承契约的大部分语义 | 改用组合，去掉名不副实的复用 |

- **RS6 · 窄 Host 工具与结构化写边界**（新增或修改 `src/*-tool*.ts` / `research-tools.ts` 必查；通用鉴权/日志/errno/YAML 标量校验/继承前缀裁切/原子回滚正本 = `packages/deep-research-pack/src/host/tool-tx.ts`，新工具应直接复用而非手抄）：① 拼入 YAML frontmatter / Markdown 标量的字符串参数须拒收 `\r\n\0\u0085\u2028\u2029` 与 YAML 结构符（经 `assertSafeYamlScalar`），并在落盘前经正本解析器做字段级往返一致性自检；② 读会话事件核真取证或写绑定须先经 `readAuthorizedToolSession` / `ownSessionEventsOf(events, session.header)` 裁除 seeded/forked 继承前缀，并与离线审计正本（如 `evidence-audit-core` 的 `Fetched ` 头）保持同口径；③ 已批准/冻结工件禁止原地回退状态或覆写，多文件顺序写须具备逆序回滚与故障注入回归（`freeze-transaction` 范式）；④ 工具 `description` 属模型可见契约（进 `tool-schemas.expected.json`），须与实现事实（如本地日 vs UTC）逐字一致。
- **RS7 · 反 Goodhart 与指标诚实性**：严禁为迎合代理指标、行数/字节预算或占比目标而损害可读性、正确性或证据诚实度——包括：① 禁止新建未发布的 `export *` 伪桶（fake barrel）刷高 Seam 导入比；② 禁止剥离空行、注释、JSDoc 或「负例留证」历史线索压低 LOC；③ 禁止把多行 `.json` 模板或 `.js` wave 脚本压成单行（minify），或截断随包 lens / 技能散文凑字节预算；④ 改测量口径/遥测脚本时须如实拆分纯代码与原始行数，Seam 占比须同时统计静态 `from` 与动态 `import()` / `vi.mock()`，禁止靠偷换分子分母或放宽金标准/oracle 制造假绿；⑤ 活文档与台账对门禁、数量与验证范围的陈述必须与盘上真实执行体一致，退役门禁须同变更清账。

## 关联入口

- 物理隔离双轴审查流程：[.agents/skills/reviewing-a-delivery/SKILL.md](../../.agents/skills/reviewing-a-delivery/SKILL.md)
- 机械语言与静态纪律（工具负责面）：[code-discipline.md](./code-discipline.md)
- 核心领域模型术语：[glossary.md](../reference/glossary.md)
- 决策依据：[review-standards-and-host-seam-unification Note](../../notes/implemented/architecture/2026-12-28-review-standards-and-host-seam-unification.md) · [wave0-unlock-subtraction-and-host-boundary Note](../../notes/implemented/architecture/2026-12-28-wave0-unlock-subtraction-and-host-boundary.md)
