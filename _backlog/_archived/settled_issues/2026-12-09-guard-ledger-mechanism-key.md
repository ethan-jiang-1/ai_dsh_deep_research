---
status: 已结
opened: 2026-12-09
---

# 推敲：守卫账本的主键——「BUG 号」让类级守卫记不上账

> 立卡：2026-12-09 ｜ 状态：已结（2026-12-09） ｜ 类型：Task ｜ 结论倾向：不做 ｜ 可关闭：是

> 去向：rejected — [不做：把守卫账本的主键从「BUG 号」改成机制键](../../../notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md)
> 结论：三种改法都要求把 115 张卡的「哪条类级守卫吸收它」逐张人工核验后手写进一本**无生成器**的 619 条 JSON；收益（读数更准）不抵代价（手写凭证 + 三本台账耦合）。改为在**读数侧**标注覆盖率口径（`escape-ledger` 的 notes 与渲染页 + `docs/testing.md` 的守卫账行），零迁移。
> 审查：`pnpm verify` 全绿；否决件已挂活 `docs/` 入链（`note-owner` 把守）。

**问题与期望结果：** `guard-ledger`（619 条）与 `guard-red-record` 门禁共用一条入账键：**测试标题里声称的 `BUG-nnn`**。这条键与「类级守卫」这种正确形态天然冲突——抓一整族输入的不变量测试，标题写的是机制而不是单张事故号，于是**做对的事记不上账**。实测证据（[11 月逃逸 × 守卫覆盖归因](../research/gate-network-benchmark/2026-12-09-escape-vs-guard-coverage.md)）：11 月 434 张逃逸卡里 115 张无账，抽查到的三族（readiness/HITL2 词表、run-gate CLI 壳、plan 图成环 / acceptance 退出码 / 协议投影）**全部已有类级守卫**，其中 `BUG-057` 的守卫甚至带着「负例留证 2026-11-11：BUG-057」块——唯独标题不带号。期望结果：让「某类缺陷有没有永久守卫」这件事**可机械回答**，且守卫被删时要红。

**当前情况：** 归因材料见 [2026-12-09-escape-vs-guard-coverage.md](../research/gate-network-benchmark/2026-12-09-escape-vs-guard-coverage.md)（含复算命令、115/434 的分级、三族抽样核验）。已确证的三个后果：① 类级守卫不可见；② 只写在注释里的 BUG 号不可见（虽然 `guard-red-record` 认可那种留证块）；③ 守卫被删除**不会**触发任何红——账本里没有它的条目。

**未决问题：**
1. **键怎么换**：(a) 主键改为「机制/失败类」（`BUG-nnn` 降为可选的 `covers` 字段）；(b) 保留 BUG 键，但允许类级守卫在其 `## 负例留证` 块里声明它吸收哪些 BUG 号并据此入账；(c) 双向记账（BUG → 守卫 与 守卫 → BUG 各一条边）。
2. **谁来写**：如果允许人工声明「这条类级守卫吸收了 BUG-140..156」，就重新打开了「手写凭证」的口子（本仓惯例是 `asset-ledger` 禁手写 OVERRIDES）。要不要强制声明与测试内容对齐（例如声明吸收的 BUG 号必须能对应到该测试文件里的至少一条断言主题）？
3. **迁移**：619 条历史条目是否回填 `covers`、还是只对新增生效（`no-unknown-casts --prune` 形态）。
4. **这会不会变成第二本台账**：`asset-ledger`（资产）、`guard-ledger`（守卫）、`escape-ledger`（逃逸率）已经三本；再加一个「机制账」是否越过 [`docs/testing.md`](../../../docs/testing.md) §2.2 的四账边界。

**下一步：** 先把 (b) 做一次最小可判性验证——选 `node-gate-witness.spec.ts` 这一处，试着把「这条守卫吸收哪几个 BUG 号」写成结构化声明，看它能否被现有 `guard-ledger.test` 的双向对账吸收而不引入手写豁免。验证通过再定性。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - [docs/testing.md](../../../docs/testing.md) §2.2 四账（资产 / 失败类与守卫 / 证据 / 探索）与 §2.1「类级三判据」：本卡正是这两条的交界——类级守卫是宪章**推荐**的形态，而守卫账本**认不出**它。不是新决定，是让既有决定自洽。
  - [守卫契约加固 Note](../../../notes/implemented/bug-fix/2026-11-16-guard-contract-hardening.md)：`guard-red-record` 的入账键与「标题 = 正式声明」的前提出自它；本卡若改键，须评估是否构成对该决定的部分取代（→ 届时两篇互链）。
  - [验证层 Oracle 独立化 Note](../../../notes/implemented/testing/2026-11-14-verification-oracle-hardening.md)：`oracleType` 的双向对账在 `asset-ledger` 侧；本卡只动 `guard-ledger` 的键，不动 oracle 分类。
  - `notes/rejected/process/2026-10-23-gate-registry.md`：**不新增注册面**。若 (b)/(c) 方案需要一份新 JSON，必须先证明它无法用现有台账承载。
- 不做（非本卡范围）：修改历史守卫标题；把 115 张卡一次性补成 BUG-titled 守卫。

## 方案与取舍

（推敲中，未定稿。）

## 判据形状（引入/修改判据时必填；否则写「不适用」）

待定性后填写。方向：权威事实 = `tests/fixtures/guard-ledger/ledger.json` 的条目键（`BUG-nnn` 或 机制 id）；读取方 = `guard-ledger.test` 双向对账 + `escape-ledger` 的归因桶；坏输入 = 声明吸收的 BUG 号在盘上不存在 → 红；守卫文件缺席 → 红（现有条款保留）。

## 验收标准

待定性（`结论倾向` 未定；`待落地` 前必须非空）。

## 关闭条件

走完任一条即归档：① 键的形状定稿并转实施卡；② 用户判定不做（那时应在 [守卫契约加固 Note](../../../notes/implemented/bug-fix/2026-11-16-guard-contract-hardening.md) 记一条负知识：类级守卫不入账是**有意的**代价）；③ 并入他卡并记录去向。
