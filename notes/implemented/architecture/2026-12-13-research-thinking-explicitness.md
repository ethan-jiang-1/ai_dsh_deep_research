# Agent Note: 开发态研究思路显性化与大技能渐进披露（Goal B）

Status: implemented

## Problem

将本仓库作为底座改造成特定行业或业务研究版 DSH 插件的 fresh coding agent，长期面临四处结构缺口：
1. 缺少一页把「不能随意改动的引擎底座」与「换行业要替换的研究思路」写在一起的权威地图，散落在按寿命分家的 [presets.md](../../../docs/contracts/presets.md) 与 [plugin-authoring.md](../../../docs/guides/plugin-authoring.md) 中。
2. 两份核心技能 [research-brief SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md)（11,321 码点）与 [question-patterns SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/question-patterns/SKILL.md)（9,545 码点）超出 `dsh-base` 出厂 `tool-result-pruner` 的 8,192 字符阈值，压缩时从中部截断方法预设表、共同底线、判型与视角默认集；同时存在零调用方的死常量 `DRAFT_INSTRUCTION` / `DISTILL_INSTRUCTION` 占位互钉。
3. 内置五条研究打法在 `research-brief`、`config-tables` 与工作台之间已对钉，但 [protocol-core.ts](../../../checks/lib/gates/protocol-core.ts)（`METHOD_PRESETS`）、[adversarial-review SKILL.md](../../../packages/deep-research-pack/presets/critic/skills/adversarial-review/SKILL.md) §4 方法审查行、以及 [question.md](../../../packages/deep-research-pack/content/templates/run/question.md) / [protocol.json](../../../packages/deep-research-pack/content/templates/run/protocol.json) 模板枚举仍无机械对钉，换行业删改打法时会静默漂移。
4. 第 0 层工作区定制（`<cwd>/AGENTS.md` 经 `@deepseek-ai/dsh-agent-instructions` 注入）此前仅有源码推理，没有真加载实证。

## Decision

- **权威定制地图（[research-customization.md](../../../docs/guides/research-customization.md)）**：落定「引擎 vs 研究思路」分界表、四张换行业改动配方表（内置打法 / 研究视角 / 立项题型 / 不改包三层定制）、统一术语表（禁用旧称「偏好」「透镜」「钉子」）以及 `SKILL.md ≤ 8,192` 码点披露规矩，并从 [docs/README.md](../../../docs/README.md)、[plugin-authoring.md](../../../docs/guides/plugin-authoring.md) 与 [packages/deep-research-pack/AGENTS.md](../../../packages/deep-research-pack/AGENTS.md) 各建 1 跳直达。
- **DSH 原生 `references/` 渐进披露与门禁双向把守**：
  - 将 [checks/lib/repo/content-budget.ts](../../../checks/lib/repo/content-budget.ts) 的 `SKILL_MAX_CODEPOINTS = 8_192` 与 `codepointLength()` 设为唯一阈值与码点口径正本，由 `preset-structure` 门禁（[b-pack.ts](../../../checks/verify/gates/b-pack.ts)）与 [content-disclosure.spec.ts](../../../tests/pack/contract/content-disclosure.spec.ts) 双重断言全包所有 `presets/*/skills/*/SKILL.md` 不超 8,192 码点，且 `references/*.md` 零孤儿、零悬空指针（含 [gates-cases.ts](../../../checks/lib/harness/gates-cases.ts) 双负例入 `gates.e2e`）。
  - 将低频细则与厚条目示范拆入 `research-brief/references/{method-library-guide,protocol-guide}.md`（正文压至 5,638 码点）及 `question-patterns/references/growth-protocol.md`（正文压至 7,887 码点），同步清除零调用方的 `DRAFT_INSTRUCTION` / `DISTILL_INSTRUCTION`。
- **内置打法三处补充面全部纳入机械对钉**：新建 [method-presets-contract.spec.ts](../../../tests/pack/contract/method-presets-contract.spec.ts)，以 [method-presets.ts](../../../checks/lib/test-infra/method-presets.ts)（已清理过时的 `client-load.entry.ts` 头注）为唯一真源，机械校验 `METHOD_PRESETS`、Critic §4 结构化条目与 `question.md`/`protocol.json` 模板枚举 100% 同步。
- **第 0 层实证与不预建第 1 层**：新增 [workspace-instructions.vendor.spec.ts](../../../tests/vendor/workspace-instructions.vendor.spec.ts)，用真实 `@deepseek-ai/dsh-agent-instructions` 的 `Config`、`findProjectRoot` 与 `loadBaselineInstructions` 验证全 5 个 preset 与 2 个 worker 均配置 `projectRootMarkers: []` / `maxBytes: 22528`、隔离 `.git` 父目录且触发超限截断上报；将超过 22,528 B 或需按需加载多份行业技能记为显式升级触发条件，再决定是否写入 cwd 跟随 `SkillProvider`（`rank = 700 > custom 300`）。

## Alternatives considered

- **将 `question-patterns` P1–P8 提前拆成一模式一文件**：未达其增长协议触发线（条目 >12 或 >500 行），提前拆反而碎化立项首跳读取；等触发线到再拆。
- **预写一套空的 cwd 跟随 `SkillProvider`（第 1 层）或以主包 `bundledSkillDir` 耦合行业技能**：预建空层违反 [presets.md](../../../docs/contracts/presets.md) 按真实需要扩展原则，主包 `bundledSkillDir` 会把特定行业内容绑死在通用插件发布包内；两者均不采纳。
- **仅靠文档清单提示内置打法同步点而不写合同测试**：没有红灯阻断，新增/删除内置打法时 Critic §4 与模板枚举必然再次漂移。

## Consequences

- `research-brief/SKILL.md`（5,638 cp）与 `question-patterns/SKILL.md`（7,887 cp）全部回到 `8,192` 裁剪安全线内，并为后续 Goal A 的回读与协议接线保留约 2,500 cp 预算。
- 所有 5 处内置打法消费面（`research-brief` 表、`config-tables` / `library-fold.spec`、`METHOD_PRESETS`、Critic §4、`question.md`/`protocol.json` 模板）全部单源对钉，缺一即红。
- 第 0 层（`<cwd>/AGENTS.md`）与第 1 层升级边界由 [workspace-instructions.vendor.spec.ts](../../../tests/vendor/workspace-instructions.vendor.spec.ts) 与 [research-customization.md](../../../docs/guides/research-customization.md) 锁定，未来升级成本可预测。
- 本轮同时完成未打 tag 版本锚推进（`0.4.14` → `0.4.15`）及全套生成账本同步（`skill-golden`、`asset-ledger`、`tests/INDEX.generated.md`、`docs/reference/*.generated.md`、`tools/record/research.overlay.yml`、`_dist/`）；已通过 `verify` 全门禁、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm dup`、`pnpm test`、`pnpm test:vendor`、`gates.e2e --gate=preset-structure`（4/4 注入负例）、`DSH_SMOKE_REAL=1 preset.e2e`（5 角色 + 2 worker）与隔离 profile `snapshot-replay.entry --read-only --layers a,b`（5 场景 A+B）。
