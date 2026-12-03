# Agent Note: 测试资产覆盖收口：模板 schema 集、解析键、具名非 quick 类型

Status: implemented
Archived: 2026-12-03

## Problem

测试资产覆盖当时有三处不对称：模板只做「盘上有什么就查什么」的单向清单，新增模板会静默进入「随包」断言、删除模板又可能没有消费者可红；模板契约若把正文散文节名也抄成断言，改文案就要同步两处；具名非 quick 类型（exploratory_map / claim_verification）的解析分支没有测试，条件件缺席的回归不会被咬住。
同时有两个约束：不为零散覆盖新增持久 fixture 目录（形状与 `drt-clean-post` 重复，只会让 taxonomy 膨胀），也不为一个 323 行 / 19 个 test 的文件做拆分。
若不收口，模板与契约两处真相会随每次文案改动漂移，而具名类型的条件性缺陷要等到真 run 才暴露。
本决定因此把 schema 集与盘上集做成双向对账、只钉机器 / 流程消费键、用合成 bundle 验条件性，并把 `presets.spec.mjs` 拆分留成带触发条件的决定。

## Decision

- **模板 schema 集与盘上集双向对账**：`tests/pack/template-files-helpers.mjs` 持有 `CORE_TEMPLATES`（8 md + 2 JSON），
  `templateFiles()` 读盘；`content-injection` 断言两者相等。新增模板必须有意改 schema 集，删除模板会同时
  让 schema 集/消费者断言红——不再有“只查存在、不查新增”的单向清单。
- **模板契约只钉解析器/门禁消费键**：`tests/pack/contract/template-contract.spec.mjs` 钉 question 的
  `研究类型`/`Decisions`、topics 的 `must_answer`/`scope_role`、leads 的状态/支持来源/关键线索/owner、
  findings 的 `F#`/`gap`。final 六节已由 `presets.test`（报告首屏）与 reader gate（读者版）把守，
  本文件不重复，避免把散文节名抄成第二份真相。
- **具名非 quick 类型用合成 bundle 验条件性**：`tests/run/gates/schema-scan.spec.mjs` 在
  `drt-clean-post` 上改写 `question.md` 为 exploratory_map / claim_verification、删 leads/review，
  断言 `runType` 不是 quick_factual 且两条件件缺席仍红；不新增持久 fixture 目录（分支确定、无新
  形状；避免 fixture taxonomy 为对称而膨胀）。
- **`presets.spec.mjs` 拆分不做**：已按 323 行 / 19 个 test、按源面分域裁决归档；trigger = 单文件
  >500 行 / 第二个独立合同模型 / 一次改动跨 ≥3 个主题且 review 痛。
- **零 pack 行为变更**：只改测试与测试辅助件；无 persona/内容/门禁/组合改动。

## Alternatives considered

- **只做盘上枚举、不保留 schema 集**：新增模板会静默进入“随包”断言，删除模板可能没有消费者可红；
  两方向不对称。schema 集是 run bundle 的合同，不是文件清单。
- **五个模板都补完整字段/节集**：把模板正文的散文结构抄成第二份契约，改文案要同步两处；只钉机器/
  流程消费键，其余归模型可见审查与 L1/L4。
- **给 exploratory_map / claim_verification 各建持久 fixture 目录**：形状与 `drt-clean-post` 重复，
  唯一差异是类型标记；合成 bundle 已触发真实解析分支，持久目录只会增加 taxonomy 维护面。
- **把模板清单并回 `content-injection` 手写**：两处清单漂移；共享读取器让 `content-coverage` 的
  消费面断言与“随包”断言用同一盘上事实。

## Verification

- `pnpm test`：1127/1127 全绿（新增 template-contract 4 例 + 具名类型条件性 1 例；模板读取缝
  让 `content-injection`/`content-coverage` 共用同一盘上枚举）。
- `pnpm verify`：全绿。
- 红证（逐条先红后绿）：
  - 新增 `content/templates/run/orphan.md` → `content-injection` 红（盘上集 ≠ schema 集）；删除 → 绿。
  - findings.md 删 `- gap:` 行 → `template-contract` 红；还原 → 绿。
  - leads.md 删 `- 状态:` 行 → `template-contract` 红；还原 → 绿。
  - 具名类型测试把注入类型改成 `quick_factual` → 该测试红（`runType` 判 quick、条件件走豁免）；还原 → 绿。
- 未跑：L1/L2/L4 不属本卡判据面（纯 keyless 测试资产，无模型可见或安装面改动）。

## Related

来源卡：[2026-11-11-test-asset-coverage](../../../_backlog/_archived/settled_issues/2026-11-11-test-asset-coverage.md)
研究依据：[presets/content 测试与内容组织](../../../_backlog/_archived/research/presets-content-test-coverage/README.md) · 组织约定 = [design/70](../../../docs/contracts/presets.md)。

## Consequences

- **所得**：模板 schema 集与盘上集双向对账（`templateFiles()` 读盘 + `content-injection` 断言相等），补上了「只查存在、不查新增」的单向缺口；删模板会同时让 schema 集 / 消费者断言红。
- **所得**：模板契约只钉解析器 / 门禁消费键（question 的 `研究类型`/`Decisions`、topics 的 `must_answer`/`scope_role`、leads 的状态 / 支持来源 / 关键线索 / owner、findings 的 `F#`/`gap`），不再把散文节名抄成第二份契约。
- **所得**：具名非 quick 类型用 `drt-clean-post` 上的合成 bundle 验条件性，省掉了两个持久 fixture 目录的维护面。
- **代价**：共享读取器 + 合成 bundle 是新的间接层——新增模板必须有意改 schema 集，写别人读的类型用例要在合成 bundle 上改 `question.md`，而不是加目录。
- **残余风险**：final 六节与散文结构不在本文件断言内（由 `presets.test` 的报告首屏与 reader gate 把守）；L1/L2/L4 未跑，本卡是纯 keyless 测试资产、无模型可见或安装面改动。
