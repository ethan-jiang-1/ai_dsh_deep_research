---
status: 已结
opened: 2026-12-13
---

# 推敲：开发态研究思路显性化与大技能渐进披露（Goal B）

> 立卡：2026-12-13 ｜ 状态：已结（2026-12-13，B1–B7 落地验收全绿；去向 implemented — [research-thinking-explicitness Note](../../../notes/implemented/architecture/2026-12-13-research-thinking-explicitness.md)） ｜ 类型：Task ｜ 结论倾向：现在做（2026-12-13 用户确认按 Owner 7 项拍板落地，先行于 Goal A） ｜ 可关闭：是
> 去向：implemented — [research-thinking-explicitness Note](../../../notes/implemented/architecture/2026-12-13-research-thinking-explicitness.md)（技术验收：agent；业务验收：用户；交付与关卡通变更）

**落地记录（2026-12-13）：** B1–B7 全部落地闭环——新增 [research-customization.md](../../../docs/guides/research-customization.md) 并挂入 `docs/README.md`、`plugin-authoring.md` 与 `packages/deep-research-pack/AGENTS.md`；用 DSH 原生 `references/` 将 `research-brief`（5,638 cp）与 `question-patterns`（7,887 cp）压回 `≤8,192` 并立 `SKILL_MAX_CODEPOINTS` + 双向接线守卫（含 `gates.e2e` 双负例与死常量 `DRAFT_INSTRUCTION` / `DISTILL_INSTRUCTION` 清理）；补齐 `method-presets-contract.spec.ts` 三方机械对钉与 `workspace-instructions.vendor.spec.ts` 第 0 层实测；完成 `verify`、`typecheck`、`lint:type-aware`、`dup`、`pnpm test`、`pnpm test:vendor`、`gates.e2e --gate=preset-structure`、`DSH_SMOKE_REAL=1 preset.e2e` 及隔离 profile `snapshot-replay --layers a,b` 验证，并同步 `0.4.15` 未打 tag 版本锚与参考生成物。

**问题与期望结果：** 想要把这套研究插件作为底座改成某个行业/业务研究版的 fresh coding agent，现在找不到一页「哪些是不能动的引擎、哪些是换行业要改的研究思路」地图；且两份核心技能已超过 DSH 出厂裁剪阈值，换内置打法有三处无机械对钉、第 0 层工作区 `AGENTS.md` 只有推理没有实测。期望：交出一页权威地图、用 DSH 原生 `references/` 把所有 `SKILL.md` 压回 `≤8,192` 码点并立好守卫、补齐全部内置打法机械对钉，并把第 0 层实测钉成事实，为后续 [Goal A](../../issues/2026-12-13-runtime-customization-closure.md) 腾出稳固底座与字数预算。
**当前情况：** 研究题 [customization-two-goals](../../research/customization-two-goals/README.md) 已完成调研并定性（结论正本 = [2026-12-13-conclusion.md](../../research/customization-two-goals/2026-12-13-conclusion.md)），并已按 `0.4.14` 基座完成复核；用户于 2026-12-13 拍板按 Owner 全部 7 项建议推进，且明确先落本卡（Goal B）、再落 [Goal A](../../issues/2026-12-13-runtime-customization-closure.md)。本卡已全部完成技术落地并归档。
**未决问题：** 业务验收待用户确认；技术层无未决项。
**下一步：** 转入下游 [Goal A 卡](../../issues/2026-12-13-runtime-customization-closure.md) 实施与交付。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - 受影响合同与指南：[presets.md](../../../docs/contracts/presets.md)（按寿命分家、不预建空层）、[plugin-authoring.md](../../../docs/guides/plugin-authoring.md)（DSH 机制与影响面）、[docs/README.md](../../../docs/README.md)（最大 2 层与入口表）、[packages/deep-research-pack/AGENTS.md](../../../packages/deep-research-pack/AGENTS.md)。
  - [notes/rejected/](../../../notes/rejected/AGENTS.md) 全量扫描无冲突；本卡遵守「不造平行总表 / 不预建空层 / 不以 `bundledSkillDir` 把行业内容耦合进主包发版」边界。
  - 上游 DSH 0.2.2-rc.5 机制正本：`vendor/dsh/docs/subsystems/skills.md`（目录 bundle `resourceBase`、`references/` 按需读、preset 分层与层内 rank）、`vendor/dsh/packages/bundle/base/cordis.patch.yml`（`tool-result-pruner` 阈值 `thresholdChars: 8192 / headChars: 4096 / tailChars: 1024`）、`vendor/dsh/packages/context/agent-instructions/src/files.ts`（`projectRootMarkers: []` 仅扫 cwd 一层）。
- **`0.4.14` 基座复核事实：**
  - [research-brief SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md) 拆分前为 `11,321` 码点，[question-patterns SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/question-patterns/SKILL.md) 拆分前为 `9,545` 码点，均超过 `8,192` 裁剪阈值；[manual.md](../../../packages/deep-research-pack/content/manual.md) 为 `8,489` 码点（未触 10,000 下放线）；[lead.patch.yml](../../../packages/deep-research-pack/presets/lead.patch.yml) persona 已压至 `2,249 / 3,200` 字符（余量 951）。
  - 三处内置打法无机械对钉已由本卡清零：[protocol-core.ts](../../../checks/lib/gates/protocol-core.ts) 的 `METHOD_PRESETS`、[adversarial-review SKILL.md](../../../packages/deep-research-pack/presets/critic/skills/adversarial-review/SKILL.md) §4 方法不兑现形态行、[question.md](../../../packages/deep-research-pack/content/templates/run/question.md) 与 [protocol.json](../../../packages/deep-research-pack/content/templates/run/protocol.json) 模板枚举。
  - 额外发现两处代码与文档债已同diff清零：[config-tables.ts](../../../packages/deep-research-pack/src/lib/shared/config-tables.ts) 中的 `DRAFT_INSTRUCTION` / `DISTILL_INSTRUCTION` 死常量与 [library-fold.spec.ts](../../../tests/cockpit/lib/method-library/library-fold.spec.ts) 互钉断言已删；[method-presets.ts](../../../checks/lib/test-infra/method-presets.ts) 过时头注已清理。

## 方案与取舍

- **切片 1：一页「引擎 vs 研究思路」权威地图（`docs/guides/research-customization.md`）**
  - 新建 `docs/guides/research-customization.md`（遵守 `docs/` 2 层深度与 `doc-now-only` 纪律），内容包括：
    1. **引擎 vs 研究思路红黄分界表**：哪些模块改了会破坏 DSH 协议/门禁/状态机（引擎），哪些文件组是换行业/换垂直领域的改动面（研究思路）；
    2. **四张换行业改动配方表**：① 增改内置打法；② 增改研究视角（lens）；③ 增改立项题型（P#）；④ 不改包做行业定制（第 0 层 `<workspace>/AGENTS.md` + `method-library.md` 的用法与边界，以及何时触发升级第 1 层 cwd 跟随 `SkillProvider(rank=700 > custom 300)`）——每张表给精确文件路径与最小验证命令；
    3. **统一术语表**：钉死「打法 / 四字段 / 四格 / 视角 / 思路 / 引擎 / 链 / 回读」，收口「偏好 / 透镜」旧称；
    4. **`SKILL.md` ≤8,192 码点与 `references/` 渐进披露开发规矩**。
  - 在 [docs/README.md](../../../docs/README.md)、[plugin-authoring.md](../../../docs/guides/plugin-authoring.md) 与 [packages/deep-research-pack/AGENTS.md](../../../packages/deep-research-pack/AGENTS.md) 各加 1 跳直达链（遵守 [doc-budgets.json](../../../checks/doc-budgets.json) 字节上限与 5% 余量要求）。
  - **取舍**：① 不预写 cwd 跟随 `SkillProvider` 新代码（遵守 [presets.md](../../../docs/contracts/presets.md) 不预建空层纪律，先实证第 0 层，写明触发条件后再按需升级）；② 不预建 `.agents/skills/` 新开发技能，避免与本页及已有作者指南重叠；③ 否决在主包内用 `bundledSkillDir` 耦合行业技能发版。

- **切片 2：大技能用 DSH 原生 `references/` 压回 `≤8,192` 码点 + 机械守卫**
  - [research-brief SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md)（11,321 → 5,638 cp，为 Goal A 留足余量）：
    - 下放 `references/method-library-guide.md`：用户方法库三态细则、管理动词细则、`投研尽调（示范）`厚条目样例（同步将 [library-fold.spec.ts](../../../tests/cockpit/lib/method-library/library-fold.spec.ts) 中 `DEMO_ENTRY` 断言读取路径改指该 reference 文件，不松绑逐字校验）；
    - 下放 `references/protocol-guide.md`：Protocol 字段详解与 `deviations` 细则；
    - 同 diff 清理零调用方的 `DRAFT_INSTRUCTION` / `DISTILL_INSTRUCTION` 死文案及 [config-tables.ts](../../../packages/deep-research-pack/src/lib/shared/config-tables.ts)、[library-fold.spec.ts](../../../tests/cockpit/lib/method-library/library-fold.spec.ts) 中的对应死常量与测试；
    - `SKILL.md` 主体保留流程主干、方法预设表、判型→打法映射表、共同底线句、判据/反模式及 `references/*.md` 显式读取指针，确保 [method-presets.ts](../../../checks/lib/test-infra/method-presets.ts) 唯一解析入口零破坏。
  - [question-patterns SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/question-patterns/SKILL.md)（9,545 → 7,887 cp）：
    - 下放 `references/growth-protocol.md`：离线维护者消费的 `## 增长协议`、`## 休眠条目`、`## 修订记录`（`SKILL.md` 正文保留 2 行 `journal.md` 落痕格式 + 按需指针）；
    - 完整保留 P1–P8 条目与 lens 选择矩阵（遵循其自身 `>12 条或 >500 行` 才拆一模式一文件的增长协议触发线，[content-coverage.spec.ts](../../../tests/pack/contract/content-coverage.spec.ts) 零破坏）。
  - 在 [content-disclosure.spec.ts](../../../tests/pack/contract/content-disclosure.spec.ts) 新增两条机械守卫：
    1. 全包所有 `presets/*/skills/*/SKILL.md` 码点 `≤ 8,192`（锚定 `dsh-base` `tool-result-pruner` 阈值）；
    2. `presets/*/skills/*/references/*.md` 双向接线守卫（每个 `references/*.md` 须被对应 `SKILL.md` 点名，且点名的 `references/` 路径必存在）。

- **切片 3：内置打法三处无对钉全纳入机械对钉**
  - 在 `tests/pack/contract/` 新增 [method-presets-contract.spec.ts](../../../tests/pack/contract/method-presets-contract.spec.ts)，全部以 [method-presets.ts](../../../checks/lib/test-infra/method-presets.ts) 的 `methodPresetsFromSkillFile()` 为唯一真源（零影子契约）：
    1. [protocol-core.ts](../../../checks/lib/gates/protocol-core.ts) 的 `METHOD_PRESETS` 闭集与 skill 方法预设表逐名逐序一致；
    2. [adversarial-review SKILL.md](../../../packages/deep-research-pack/presets/critic/skills/adversarial-review/SKILL.md) §4 为每条内置打法保留结构化「方法名 → 不兑现可观察形态」对偶条目，机械断言覆盖率 100%（不放过新增打法漏写审查面）；
    3. [question.md](../../../packages/deep-research-pack/content/templates/run/question.md) 与 [protocol.json](../../../packages/deep-research-pack/content/templates/run/protocol.json) 模板注释/占位枚举包含且仅包含真源内置打法集合。
  - 清理 [method-presets.ts](../../../checks/lib/test-infra/method-presets.ts) 头注里过时的 `checks/smoke/client-load.entry.ts` 引用。

- **切片 4：第 0 层 `<workspace>/AGENTS.md` 真组装实测（D1 实证）**
  - 新增 keyless / snapshot 级组装测试，证明 `agent-instructions`（`projectRootMarkers: []`）确实将工作区 `<cwd>/AGENTS.md` 注入 Lead 与队员会话的组装请求消息中（并受预算截断规则约束），将第 0 层从纸面推理钉为已验证事实。

## 判据形状

- 权威事实：`packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md` §方法预设表（经 `checks/lib/test-infra/method-presets.ts` 唯一解析）；`presets/*/skills/*/SKILL.md` 码点计数与 `references/*.md` 盘上文件集；`agent-instructions` 组装消息列表。
- 读取方：Vitest 契约回归（`tests/pack/contract/`、`tests/cockpit/lib/method-library/library-fold.spec.ts`）、`pnpm verify` 门禁、`preset.e2e`、`snapshot-replay.entry`。
- 坏输入：任一 `SKILL.md` `> 8,192` 码点 → 红；孤儿或悬空 `references/*.md` → 红；`METHOD_PRESETS` / `critic §4` / 模板枚举缺任一内置打法或出现闭集外打法 → 红；`<cwd>/AGENTS.md` 未进入组装上下文 → 红。
- 旧形态：删除无调用方的 `DRAFT_INSTRUCTION` / `DISTILL_INSTRUCTION` 死常量与 `method-presets.ts` 过时注释；两份大技能历史单文件体例通过 DSH 原生 `references/` 平滑拆分，解析与运行时加载无破坏。
- 反证：落地前逐条执行先红后绿负例验证——临时将某 `SKILL.md` 撑超 8,192 码点看红；临时新增孤儿 `references/orphan.md` 或悬空引用看红；临时删 `METHOD_PRESETS` 一项看红；临时删 `critic §4` 一条打法行看红；临时删 `question.md` 枚举一项看红。

## 验收标准

| 编号 | 做成什么样 |
|---|---|
| B1 | `docs/guides/research-customization.md` 成文并挂入 `docs/README.md`、`docs/guides/plugin-authoring.md`、`packages/deep-research-pack/AGENTS.md`；含引擎/思路分界表、四张换行业配方表、第 0/1/2 层定位与升级触发、统一术语表；`doc-budgets` / `md-links` / `doc-paths` / `doc-now-only` 全绿 |
| B2 | `research-brief/SKILL.md` 与 `question-patterns/SKILL.md` 均通过 DSH 原生 `references/` 拆至 `≤8,192` 码点，核心方法表/判型/lens 矩阵保留原位；`content-disclosure.spec.ts` 落地全包 `SKILL.md` ≤8,192 守卫与 `references/` 双向接线守卫，且无调用方的 `DRAFT_INSTRUCTION` / `DISTILL_INSTRUCTION` 死常量与 `method-presets.ts` 过时头注已清理 |
| B3 | `METHOD_PRESETS`（`protocol-core.ts`）、`adversarial-review` §4、`content/templates/run/{question.md,protocol.json}` 三处全部对钉 `methodPresetsFromSkillFile()`，并留有先红后绿实证记录 |
| B4 | 第 0 层 `<cwd>/AGENTS.md` 进入会话组装请求的自动化验证落地并稳定通过 |
| B5 | `pnpm verify`（全门禁）、`pnpm test`（全量 Vitest）、`DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts`（L1 真挂载，证明带 `references/` 的 skill 目录正常加载）及 `snapshot-replay` B 层全部绿 |
| B6 | 成立 `notes/implemented/architecture/2026-12-13-research-thinking-explicitness.md`，记录引擎/思路边界与渐进披露守卫决策（及对第 0 层 / `references/` / `SKILL.md` 上限的取舍），并在所属活文档原地挂链 |
| B7 | 本卡交接前 `pnpm typecheck` / `pnpm lint` / `pnpm build` 绿，业务验收由用户确认，归档搬迁与 Note 成立同变更提交 |

## 关闭条件

B1–B7 全绿 + 目标 Note 成立并在所属活文档原地入链 + 本卡翻 `已结` 同变更归档进 `_backlog/_archived/settled_issues/`（业务验收归用户）。
