# Agent Note: 门禁网络的入口指纹、出口理由与账本刻度

Status: implemented

## Problem

对标 DSH 原生 FAQ 32（[质量门禁的边界、Agent 绕过经济学与抑制腐化](../../../_backlog/_archived/research/gate-network-benchmark/2026-12-09-gate-network-benchmark.md)）后，本仓门禁网络暴露出四处**可判性缺口**——不是「少了一道检查」，而是**已有检查的证明力上限可以被无声放宽**：

1. **入口没焊死**：`pack-lint` 只判「配置在场 + oxlint 跑过」。把 `.oxlintrc.json` 里一条规则从 `error` 降成 `warn`、删掉一条、或关掉 `options.typeAware`，95% 的 L0 门禁仍会全绿——而本仓抑制面是零存量，**没有任何替代读数（例如「被吞掉的告警数」）会因此变红**。DSH 主仓至少有一道 `lint-rule-fingerprint`；我们此前只有「删文件才红」。
2. **出口不要求理由**：`no-wide-suppress` 拦「文件级 / 无规则名」，但不拦「无理由」。真仓 7 处窄抑制 100% 写了 `-- <理由>`，那是人的惯性而不是机制——惯性不会传递给 Agent，而 FAQ 的绕过经济学正是从这里漏的（具名只说明停用哪条规则，理由才说明为什么这里能合法）。
3. **自证裁判无预算**：`asset-ledger` 按 import 闭包自动推导 `oracleType`，其中 `self-referential`（只用同模块内联样例自证的资产）没有任何上限。`guard-ledger` 侧已有紧约束（自证守卫必须 `provisional` 且带 `trigger`），资产侧没有——48 条不是问题，「明年 148 条也没人红」才是。
4. **台账无新鲜度**：逃逸率台账校验了分母为正、拆解桶求和、样本卡在场，却不查时效。无分母的统计会骗人，**过期的分母同样会**：半年前的窗口会被读成当前逃逸率。

## Decision

四条判据，全部**零迁移**（现有存量 100% 合规），逐条先红后绿：

1. **规则集指纹（入口焊死）**——新增门禁 `lint-rule-fingerprint`：
   - 纯核 [lint-rule-fingerprint.ts](../../../checks/lib/repo/lint-rule-fingerprint.ts)：`deepSort` 消除非语义差异（键序 / 纯字符串数组顺序 / 空白）→ 严重度归一成 `0/1/2` → sha256 → 与 `EXPECTED_LINT_RULE_FINGERPRINT` 比对。
   - 门禁主体 [b-pack-lint.ts](../../../checks/verify/gates/b-pack-lint.ts) `runLintRuleFingerprint`：缺文件 / 非法 JSON / 形状漂移一律 fail-loud（不静默跳过一段规则），失败信息给人读画像（顶层条数 + 各 override 条数 + error/warn/off 三档计数），并写明修正入口。
   - **语义面全入指纹**：`plugins` / `categories` / `options`（含 `typeAware`）/ `env` / `ignorePatterns` / 全部规则——**包括显式 `off` 条目**。删除一条 `off` 等于把该规则放回默认、新增一条 `off` 等于关上它，两者都是放宽，必须改口。DSH 上游实现剔除了 `off`，本仓不剔。
   - 例外：`$schema`（无行为）与 `extends`（`.oxlintrc.staged.json` 的继承声明，不改变根配置语义）不入指纹。
2. **抑制理由强制（出口）**——[wide-suppress.ts](../../../checks/lib/repo/wide-suppress.ts) 的 `matchWideSuppressLine` 增第三判：剥掉规则名后必须匹配 `-- <理由>`，理由 ≥ `MIN_SUPPRESS_REASON_CHARS`（12）个非空白字符。**不判理由真伪**——那是语义层（Rice 定理边界），判了只会诱导填充词；这里只把「贴一行注释」的成本抬到「必须解释为什么这里能合法」，与快照重录必须 `--why` 同构。
3. **自证裁判预算**——[asset-ledger.test.ts](../../../tests/checks/test-infra/asset-ledger.test.ts) 把 `self-referential` 计数**精确钉**在 `SELF_REFERENTIAL_BUDGET`：涨了红（预算不许上调），降了也红（要求同 diff 销账、把预算改小）。精确相等而非 `<=`，与 `no-unknown-casts` 的 `--prune` 同款——松弛会让它悄悄涨回去。
4. **台账新鲜度**——[escape-ledger.ts](../../../checks/lib/repo/escape-ledger.ts) 的 `validateEscapeLedger` 增 `now` / `maxAgeDays` 注入判据：自最新月度窗口的**月末**起算 ≤ 45 天（45 而非 31：月中写半月窗口是合法形态）。只在月份格式全部合法时判，避免一个坏行同时炸两条报因。另有一条**真实时钟**用例在 `pnpm test` 里承担「本月窗口该补了」的按月提醒。

配套：`docs/contracts/code-discipline.md` R7 补一句「窄抑制必须具名 + 带理由」；`checks/README.md` lib 表登记新模块（消费方 = import 图精确对账）；[change-scope-route.ts](../../../checks/lib/harness/change-scope-route.ts) 把根规则集配置（`.oxlintrc.json` / `.oxlintrc.staged.json`）的路由扩到 `lint-rule-fingerprint` 及其直测——否则「改规则集」要到 CI 才现形，pre-commit 的既快又严就少了这一格。

## Consequences

- **红证（实测，非「应该会红」）**：
  - ① `.oxlintrc.json` 的 `no-shadow` 由 `error` 改 `warn` → `verify --only=lint-rule-fingerprint` 红，报因含「规则集指纹不符」与画像 `severity error/warn/off = 172/1/31`；还原 → 绿。另由 `gates.e2e` 的 `lint-rule-fingerprint-{downgrade,rule-removed,rule-added}` 三案例常驻覆盖。
  - ② 新增三条负例（具名无理由 / 理由过短 / 行内无理由）→ 实施前先红（`实得 []`），实施后绿；真仓 7 处抑制仍放行（零迁移成立）。
  - ③ `SELF_REFERENTIAL_BUDGET` 由 48 改 47 → 「自证裁判资产 48 > 预算 47」红；改 49 → 「降到 48 < 预算 49」红；还原 48 → 绿。
  - ④ 以 `now = 2027-02-01` 判读真仓台账 → 「最新窗口 2026-11 的月末距今 62 天（上限 45）——过期分母会骗人」红；`maxAgeDays: 90` 回绿。
- **代价与摩擦**：改规则集从此是两处改动（配置 + 指纹常量）。这是有意的准入点，与 `pnpm docs:gen` 的形态同构——不是校验和装饰。任何 `error` 降级都会在 `pnpm verify` 与 pre-commit 路由里立刻现形。
- **按月变红是特性**：逃逸率台账若不按月续记，`pnpm test` 会在第 45 天后变红，失败信息直接给出补记步骤（追加窗口 → 按 `renderEscapeLedgerMarkdown` 同步 `docs/reference/escape-rate-ledger.md`）。
- **未做（显式记录，避免假装覆盖）**：抑制面没有做 Diff 级审计器（零存量 = 装了空转）；全仓 Stryker 与覆盖率红线仍不引入——2026-12-14 起仅启用窄核策展内存变异（见 [2026-12-14 策展内存变异器 Note](./2026-12-14-harness-vendor-diff-matrices-and-inproc-mutator.md)）。`escape-rate-ledger.md` 已于 2026-12-14 接入 `pnpm docs:gen` / `docs:check`（见 [冒烟槽位 Note](../process/2026-12-14-harness-smoke-slot-rebalance-and-escape-gen.md)）。
- **不证明**：指纹不证明规则集「足够严」，只证明「没有被悄悄改松」；理由强制不证明理由是真的，只证明「有人必须写」；自证预算不证明那 48 条都没价值，只证明「不许无声变多」。

## Alternatives considered

1. **把规则集指纹做成感觉更轻的「测试」而非门禁**：否决——它是配置不变量，必须在 `pnpm verify` 与 pre-commit 按改动面路由里生效；放进 `pnpm test` 会让它在「只跑 `--only` 门禁」的 fast path 里缺席。
2. **照抄 DSH 上游（剔除 `off` 规则后再算指纹）**：否决——剔除后「新增一条显式 `off`」不会改口，而那正是最省力的静默放宽方式。
3. **指纹只覆盖 `rules`、不含 `ignorePatterns` / `typeAware`**：否决——缩小覆盖面与关掉类型感知与删规则等价，只盯着 `rules` 会留下两个同价的绕过口。
4. **理由字段按长度精确校验（≥ 15 字并强制关联 Note/Issue 编号）**：否决——本仓 7 处现存理由全都不带编号，硬上编号要求会产生 7 处迁移与后续每处的形式化编号，收益不抵；12 字下限已足够把敷衍成本抬高。
5. **自证裁判用 `<=` 松弛预算**：否决——松弛会让预算悄悄涨回去（见 Consequences 的双向红证）。
6. **新建一套「抑制清单 JSON」逐条登记**：否决——那是给 7 处存量的台账化，收益是审计面，但本仓抑制面近乎为零，做了就是空转（FAQ 的 Diff 抑制审计器同理不借）。
