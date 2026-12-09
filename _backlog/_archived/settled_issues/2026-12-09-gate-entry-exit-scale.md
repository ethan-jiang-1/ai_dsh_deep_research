---
status: 已结
opened: 2026-12-09
---

# 推敲：门禁网络的入口指纹、出口理由与账本刻度（四件）

> 立卡：2026-12-09 ｜ 状态：已结（2026-12-09） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [2026-12-09-gate-entry-exit-scale.md](../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md)（业务验收 owner = Repo Owner）
> 审查：机械门禁（`pnpm verify` 全绿 + `pnpm test` 全绿）与四条红证实测通过；语义自审按 reviewing-a-delivery 逐条对账验收标准 1–5。

**问题与期望结果：** 对标 DSH 原生 FAQ 32（质量门禁的边界与 Agent 绕过经济学）后定位出本仓门禁网络的四处**可判性缺口**——它们都不是「少了一道检查」，而是「已有检查证明力的上限被无声放宽」：① L0 规则集（oxlint 92×2 + 10 + 1 条、173 error）**无指纹**，删一条规则或把 `error` 降 `warn` 后 65 道门禁照样全绿；② `no-wide-suppress` 只要求「具名规则」，**不要求理由**，全仓 7 处窄抑制 100% 带 `-- 理由` 纯属人的惯性；③ 48/360 验证资产被判为 `self-referential`（自证裁判），**有登记无预算**；④ 月度逃逸率台账**不查新鲜度**，过期分母会被读成当前逃逸率。期望结果：四处各补一条机械判据，全部为零迁移（现有存量已 100% 合规），且每条都能在 `gates.e2e` 或直测里先红后绿。

**当前情况：** 逐轴对照、家底数字与六条缺口的价值/成本排序见 [gate-network-benchmark](../../research/gate-network-benchmark/README.md)（材料 [2026-12-09-gate-network-benchmark.md](../../research/gate-network-benchmark/2026-12-09-gate-network-benchmark.md) §2/§4）。已实测：抑制面 7 处全带理由、宽抑制 0；`asset-ledger` 推导 183 canonical / 89 structured / 40 external / 48 self-referential；逃逸率台账最新窗口 2026-11（477 卡 / 1,243 commits = 38.4%，该月 95.8%）。FAQ 60% 以上的建议面（Diff 抑制审计、覆盖率红线、全量 registry）在本仓已是空转或已被否决，故本卡只取四处。

**未决问题：** 无（范围、判据形态与阈值均在下方方案中给定；阈值取值若在落地时被数据推翻，同变更记录理由）。

**下一步：** 按 ② → ① → ③ → ④ 的顺序逐件先红后绿落地（②最便宜且越晚存量越多，先做）；每件跑对应门禁 + `pnpm test`；收尾跑全量 `pnpm verify` + `pnpm test`，`pnpm docs:gen` 刷新门禁台账，写就 implemented Note 并于同一次提交归档本卡。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - [docs/testing.md](../../../docs/testing.md)：§2.2 五关四账（资产账 / 守卫账 / 证据账 / 探索账）与 §2.6 质量架构 v2 的四条反虚荣北极星——本卡四项**只补刻度与理由，不加新类型资产**，不扩张四账；§2.6 第 4 条「冻结纯文档/元数据 L0 门禁」不冲突（本卡 ① 是配置内容断言，非纯文档门禁）。
  - [docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md) R7：零类型逃逸与零宽抑制——② 是 R7 的自然延伸（从「具名」到「具名 + 有理由」），不改 R7 判据。
  - [gate-registry 否决](../../../notes/rejected/process/2026-10-23-gate-registry.md)：不引入统一 descriptor registry；① 以**新增单条门禁**方式落在既有域文件内，不碰注册面结构（复活条件与本次数据的关系另见 [日常入口成本卡](../../_archived/settled_issues/2026-12-09-daily-entry-cost-caliber.md)）。
  - 相关活跃 `notes/implemented/testing/`：[质量架构 v2](../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md)（覆盖率不设硬红线的理由同源：Goodhart）/ [验证层 Oracle 独立化](../../../notes/implemented/testing/2026-11-14-verification-oracle-hardening.md)（③ 的上级决定：异源裁判必须显式化——本卡补它缺的预算）。
  - 不做（非本卡范围）：变异测试（成本高、与 197 个门禁注入案例 + judge 埋雷校准重叠）；覆盖率百分比红线；Diff 级抑制审计器（零存量 = 装了空转）。

## 方案与取舍

**② 抑制理由强制（先做，修改面最小）**
- 落点：`checks/lib/repo/wide-suppress.ts` 的 `matchWideSuppressLine` 增第三判——剥掉规则名后必须匹配 `-- <理由>`，理由 ≥ 12 个非空白字符。
- 取舍：**不判理由真伪**（判不了，Rice 定理边界；判了会诱导 Agent 写填充词）。只把「加一行注释」的成本从 1 秒抬到「必须写清为什么」，与快照重录必须 `--why` 同构（`checks/lib/harness/snapshot-mode.ts` 已有先例）。
- 迁移：现有 7 处 100% 合规 → 零迁移。`tests/checks/repo/wide-suppress.test.ts` 的放行清单里 `// eslint-disable-next-line no-new-func`（无理由）会由绿转红，属预期行为变更，同 diff 补理由并新增两条负例。

**① Lint 规则集指纹（新增门禁 `lint-rule-fingerprint`）**
- 落点：纯核 `checks/lib/repo/lint-rule-fingerprint.ts`（读配置 → overrides 按 `files` 排序、规则名排序、severity 归一成 `0/1/2`、剔 `off` → sha256 → 与常量比）；门禁本体落 `checks/verify/gates/b-pack-lint.ts`（同域，与 `pack-lint` 共用配置读取）；`checks/verify/context.ts` 的 `gates` 数组与 `checks/verify/verify.ts` 的 `DOMAIN_RUNNERS` 同步登记；`gates-cases.ts` 补 3 个注入案例。
- 取舍：选**单一指纹**而非「逐规则清单」——清单会诱人逐条放宽而不需要动门禁；指纹把任何一处 severity/规则增删都变成显式变更。选**门禁**而非测试——它是 L0 不变量，需要在 `pnpm verify` 与 pre-commit 路由里生效。
- 迁移：首次落地即把当前指纹写进常量（= 冻结当前形态），不清理任何现存规则。

**③ 自证裁判棘轮（`asset-ledger` 侧）**
- 落点：`tests/checks/test-infra/asset-ledger.test.ts` 增一条 ratchet——`self-referential` 计数 ≤ 当前值（只降不升）；新增自证资产必须在台账 `note` 说明「为何没有外源」或指明 canonical 化路径。
- 取舍：**不要求全部 canonical**。`smoke-only` 与纯派生逻辑本就没有外源，一刀切会逼出编造的 canonical 路径（那才是真自欺）。`guard-ledger` 侧已有更紧的约束（self-referential 守卫必须 `provisional` + 带 `trigger`），本项只补资产侧的预算。

**④ 逃逸率台账新鲜度**
- 落点：`checks/lib/repo/escape-ledger.ts` 的 `validateEscapeLedger` 增可选 `now` 注入（默认 `new Date()`）+ 判据「自最新窗口月末起算 ≤ 45 天」。
- 取舍：45 天而非 31 天——月中写半月窗口是合法形态，给一个月补记余量又不至于烂到季度。注入 `now` 让测试不依赖真实时钟（`local-date.ts` 同款纪律）。

## 判据形状（引入/修改判据时必填；否则写「不适用」）

- 权威事实：`.oxlintrc.json`（配置文件本身；`.oxlintrc.staged.json` 经 `extends` 指向它，故规则集单一源）；`tests/fixtures/asset-ledger/ledger.json` 的 `oracleType` 字段（AST 推导，非手写）；`tests/fixtures/escape-ledger/ledger.json` 的 `months[]`。
- 读取方：`lint-rule-fingerprint` 门禁（`pnpm verify` / pre-commit 路由）；`asset-ledger.test`（`pnpm test:checks`）；`escape-ledger.test`（`pnpm test:checks`）；`no-wide-suppress` 门禁（同 verify）。
- 坏输入：缺配置 → 红（现 `pack-lint` 已把「`.oxlintrc.json` 缺席」判红，指纹门禁在缺文件时同样红，不静默跳过）；非法 JSON → 红；`overrides` 非数组 / 条目缺 `files` → 红；`months` 最新窗口超期 → 红；`now` 无法解析 → 红。
- 旧形态：`.oxlintrc.staged.json` 不单独计指纹（它只有 `extends` + `options` + `ignorePatterns`）；若将来出现第二条 `extends` 源，指纹须扩为多文件拼接（本卡不做，留重议条件）。
- 反证：① 三条注入案例（降级 / 删规则 / 加规则）；② 两条（`no-new-func` 无理由 + 理由过短）；③ 一条（把一个 spec 改成只引同模块样例 → 推导翻档 → 计数 +1）；④ 一条（末月改两月前 → 红）。

## 验收标准

1. `pnpm verify` 全绿，且 `lint-rule-fingerprint` 在门禁台账（`docs/reference/gates-ledger.generated.md`，经 `pnpm docs:gen` 刷新）里带 3 个自测案例行。
2. **红证四条各跑一次并留证**：① 把任一 `error` 改 `warn` → 新门禁红；② 删掉 7 处任一 `-- 理由` → `no-wide-suppress` 红；③ 把一个 spec 改成同模块内联样例 → `asset-ledger.test` 红；④ 把台账末月改成两月前 → `escape-ledger.test` 红。四条都必须在交付记录里有实际输出，不接受「应该会红」。
3. 绿证：还原后 `pnpm verify` + `pnpm test` 全绿；全仓窄抑制仍为 7 处且全部带理由（零迁移成立）。
4. 文档同变更：`checks/README.md` 的分发/索引面与 `docs/contracts/code-discipline.md` R7 若涉及判据表述，同步一句；`gates.e2e` 案例表 `CASES` 增删与门禁数组静态对账（`tests/checks/harness/verify-gates.test.ts`）保持绿。
5. Note `notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md` 与归档本卡同一变更；研究题名页 `> 产出的卡` 已链。

## 关闭条件

`## 验收标准` 1–5 全部成立；实施中若发现某条的阈值被数据推翻（例如理由长度下限让存量变红），在同变更记录取值理由后按新值交付，不静默放宽。
