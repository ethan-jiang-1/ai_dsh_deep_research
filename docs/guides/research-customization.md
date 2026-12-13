# 研究思路定制指南（引擎与研究思路分界、换行业配方、第 0 层定制）

> 层：指南（给维护本仓库与改造行业版本的编码者 / fresh coding agent）。平台机制正本 = `vendor/dsh/`；内容寿命与四槽分工正本 = [presets.md](../contracts/presets.md)；DSH 插件扩展阶梯 = [plugin-authoring.md](./plugin-authoring.md)。

## 1. 引擎 vs 研究思路分界表

改造本插件做特定行业或业务研究时，先分清「不要随意破坏的底座引擎」与「可按领域替换的研究思路」：

| 类别 | 含哪些面 | 改它会发生什么 |
|---|---|---|
| **引擎**（跨行业共享，不随域变） | [cordis.patch.yml](../../packages/deep-research-pack/cordis.patch.yml)、[src/guards/](../../packages/deep-research-pack/src/guards/)、[manual.md](../../packages/deep-research-pack/content/manual.md) 硬不变量、HITL1/HITL2 两道交互门、[checks/run-gates/](../../checks/run-gates/)、[protocol.json](../../packages/deep-research-pack/content/templates/run/protocol.json) 结构、`method-library` 锁与四字段格式 | 破坏 DSH 生命周期隔离、门禁契约或跨角色交接协议，必须按 [plugin-authoring.md](./plugin-authoring.md) 与 [dev-loop.md](./dev-loop.md) 跑全套门禁 |
| **研究思路**（换行业主要改这里） | [research-brief SKILL.md](../../packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md) 内置打法表、[question-patterns SKILL.md](../../packages/deep-research-pack/presets/lead/skills/question-patterns/SKILL.md) 题型库 P1–P8、[content/lenses/](../../packages/deep-research-pack/content/lenses/) 证据视角、[adversarial-review SKILL.md](../../packages/deep-research-pack/presets/critic/skills/adversarial-review/SKILL.md) §4 方法审查行、运行工作区 `<cwd>/AGENTS.md` 与 `<cwd>/method-library.md` | 改变 Lead 立项推荐、采信口径、证据面配对与 Critic 对抗核查点；各变动面均有对应机械对钉守卫把守 |

## 2. 四张换行业改动配方表

### 2.1 增改内置打法

| 顺序 | 要改的文件（全部必须同步） | 角色 |
|---|---|---|
| 1 | `packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md`（§方法预设表 + §判型→打法映射 + 共同底线句） | **唯一内容正本**（解析器 = `checks/lib/test-infra/method-presets.ts`） |
| 2 | `packages/deep-research-pack/src/lib/shared/config-tables.ts` | 驾驶舱数据投影（`BUILTIN_PREFERENCES` / `PATTERN_METHOD_RULES` / `BASELINE_DISCIPLINES`） |
| 3 | `packages/deep-research-pack/src/client/contract/builtin-display.ts` 与 `packages/deep-research-pack/src/client/locales/{zh,en}.ts` | 界面双语显示投影（中文逐字一致，英文零 CJK） |
| 4 | `checks/lib/gates/protocol-core.ts`（`METHOD_PRESETS`） | run 门禁 `method.kind=preset` 闭集 |
| 5 | `packages/deep-research-pack/presets/critic/skills/adversarial-review/SKILL.md` §4 | 每条内置打法对应的「不兑现可观察形态」 |
| 6 | `packages/deep-research-pack/content/templates/run/{question.md,protocol.json}` | 模板注释与枚举占位 |
| 7 | `tests/cockpit/lib/method-library/library-fold.spec.ts` 与 `tests/pack/contract/method-presets-contract.spec.ts` | 三方 + 全链路机械对钉测试 |

最小验证：`node checks/verify/verify.ts` + `pnpm test` + `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts`。

### 2.2 增改研究视角（lens）

| 顺序 | 要改的文件 | 角色 |
|---|---|---|
| 1 | `packages/deep-research-pack/content/lenses/<id>.md` | 九字段证据面定义（前八字段必填） |
| 2 | `packages/deep-research-pack/presets/lead/skills/question-patterns/SKILL.md` | lens 索引表与 P1–P8 题型默认集 |
| 3 | `checks/lib/gates/findings-core.ts`（`LENS_IDS`） | 门禁解析闭集 |
| 4 | `packages/deep-research-pack/src/lib/workspace/runs-catalog.ts`（`BUILT_IN_LENSES`）与 `packages/deep-research-pack/src/client/locales/`（`lens_*` 键） | 驾驶舱目录与双语标签 |
| 5 | `tests/pack/contract/{lenses,content-coverage,template-contract}.spec.ts` | 盘上枚举、覆盖矩阵与模板对钉 |

最小验证：`node checks/verify/verify.ts` + `pnpm test`。

### 2.3 增改立项题型（P#）

1. 在 `packages/deep-research-pack/presets/lead/skills/question-patterns/SKILL.md` 按六段骨架增改条目（条目总数 >12 或正文 >500 行时，按 `references/growth-protocol.md` 拆成一模式一文件 + 索引）。
2. 同步 `packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md` 的「判型 → 打法映射」表与 `packages/deep-research-pack/src/lib/shared/config-tables.ts`（`PATTERN_METHOD_RULES`）。
3. 最小验证：`tests/pack/contract/{content-coverage,content-disclosure}.spec.ts`、`tests/cockpit/lib/method-library/library-fold.spec.ts` 与 `l4-lite.e2e.ts`。

### 2.4 不改包做行业定制（三层定位）

| 层 | 载体 | 机制与边界 | 何时升级下一层 |
|---|---|---|---|
| **第 0 层（现行默认）** | 运行工作区 `<cwd>/AGENTS.md` + `<cwd>/method-library.md` | 所有 5 个角色 preset 与 2 个 worker 均已挂载 `@deepseek-ai/dsh-agent-instructions`（`projectRootMarkers: []` 只扫 cwd 一层，`maxBytes: 22528`，由 `tests/vendor/workspace-instructions.vendor.spec.ts` 实证）；常驻注入，**persona（system section）优先于工作区指令**，touch 驱动刷新 | 行业知识超出常驻 `AGENTS.md` 舒适区（`truncated` 触发），或需要多份技能按需披露而非每轮常驻注入 |
| **第 1 层（按触发扩展，不预建）** | 自写 cwd 跟随 `SkillProvider`（`rank = 700 > custom 300`） | `SkillProvider.list(options)` 可读 `options.cwd`，在 preset 层内靠更高 rank（排在内置引擎技能 `300` 之后）按需加载工作区行业技能且盖不掉引擎规则（机制正本 = `vendor/dsh/docs/subsystems/skills.md`）。**禁止**把行业内容塞进主包 `bundledSkillDir` 发版 | 需要整套行业角色编制、独立工具面或独立产物模板 |
| **第 2 层（深度改版）** | 分叉或改写包内 `presets/` 与 `content/` | 改包后经 `render-overlay.ts`、L1/L2 与发布流程发版 | — |

## 3. 统一术语表

| 词 | 唯一语义 | 禁用旧词 |
|---|---|---|
| **打法** | 一条研究方法条目（内置五条之一，或 `method-library.md` 用户条目） | 用「偏好」指代打法 |
| **四字段 / 四格** | 库条目与协议的四个字段（`找来源 / 怎么核实 / 报告怎么写 / 不承诺`）；工作台上的四个输入框称**四格** | 四句 |
| **视角** | `lens`，研究证据面（`content/lenses/*.md`） | 透镜 |
| **思路** | 换一个行业时需整体替换的研究规则集合（跨多个技能与数据文件） | — |
| **引擎** | 不随行业变化的角色编制、派发通道、证据门槛、HITL 两门与门禁 | — |
| **链 / 回读** | **链**指文件链（用户原话 → `question.md` §研究方法 → 派发摘句 → Critic 核查）；**回读**指 Lead 立项时把受影响环节复述给用户确认的动作 | 钉子 |

## 4. `SKILL.md ≤ 8,192` 码点与 `references/` 渐进披露

- `dsh-base` 出厂 `tool-result-pruner` 阈值为 **`8,192` 字符**（`vendor/dsh/packages/bundle/base/cordis.patch.yml`：`headChars: 4096 / tailChars: 1024`）。单份 `SKILL.md` 超此上限会在压缩时被截断中间核心表。
- 正本常量 `SKILL_MAX_CODEPOINTS` 住在 `checks/lib/repo/content-budget.ts`，由 `preset-structure` 门禁（`checks/verify/gates/b-pack.ts`）与 [content-disclosure.spec.ts](../../tests/pack/contract/content-disclosure.spec.ts) 双重把守。
- 高频流程主干、判别表与解析锚点留 `SKILL.md`；低频明细、厚示范与离线维护协议放同技能目录下 `references/*.md`（DSH `tool-skill` 原生透传 `Base directory`，模型按需 `read`），并由门禁双向校对「零孤儿、零悬空引用」。

## 5. 相关合同与决策记录

- 内容寿命与四槽分工：[presets.md](../contracts/presets.md) · 插件扩展阶梯与改动影响面：[plugin-authoring.md](./plugin-authoring.md)
- 实现决定与依据（Goal B）：[research-thinking-explicitness Note](../../notes/implemented/architecture/2026-12-13-research-thinking-explicitness.md)
- 实现决定与依据（Goal A）：[runtime-customization-closure Note](../../notes/implemented/feature/2026-12-13-runtime-customization-closure.md)
