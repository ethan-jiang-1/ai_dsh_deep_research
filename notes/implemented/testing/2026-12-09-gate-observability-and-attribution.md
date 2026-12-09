# Agent Note: 门禁观测面——空语料守卫、扫描分母与「逃脱 × 守卫覆盖」归因

Status: implemented

## Problem

两张卡交付后，[门禁网络对标](../../../_backlog/_archived/research/gate-network-benchmark/README.md) 还剩两个未答的问题，它们共同决定「资产效率」这个判断成立不成立：

1. **观测面**：`checks/AGENTS.md` 的「一个静默变成空集的检查等于没有」是散文纪律，机械面只有各门自发写的断言。`e-workspace` 域此前**一处**都没有——而它管的正是运行区与产物面（最易因目录改名、内容搬迁或新鲜 clone 变成空集的地方）。两处具体形态：`dev-runtime-clean` 只有「`tools/` 根存在」守卫（目录在、内容被搬走时 walk 走 0 个文件，门禁以「无运行态」静默变绿）；`overlay-fresh` 把判据全押在渲染器的退出码上（生成物与渲染结果同时为空时 `--check` 也 exit 0，同样假绿）。另有一处更轻的欠缺：**绿灯行没有说话的分母**——`PASS <gate>` 不告诉你它看了多少对象。
2. **归因**：11 月逃逸率 95.8%（432/451）与「资产很硬」的自述长期并存，而没人做过「该月逃逸类型 × 守卫覆盖」的对照。若那批缺陷本该被某道门拦住，结论就该从「补观测」翻成「补门禁」。

## Decision

**把观测面补到 `e-workspace`，并用归因数据决定还要不要往下补。**

1. **`dev-runtime-clean` 改判据形状**：从「总文件数下限」改为**职责子目录闭集**（`build` / `channel` / `clean` / `hooks` / `record` / `release` / `test` 逐一在场且非空）。
   - 取舍理由：总文件数下限是个会随目录增删腐烂的魔法数字，且**无法用注入案例证明**（喂它的临时副本里任何删除都会打断 verify 的 import 图——实测 `tools/record/record-archive-seal.ts` 被 `c-notes` 在模块加载期 import）。闭集判据既能表达「扫描面被收窄」，又能被 `gates.e2e` 用「搬空 `tools/clean/`」精确注入。
   - 绿灯行同时播报扫描分母（`tools/ 无运行态（45 个文件已扫…）`）——「日志里没有分母的绿灯」从此在这一域不可见。
2. **`overlay-fresh` 先判语料再跑渲染器**：生成物缺席 → 红；生成物 trim 后为空 → 红（防空语料）；都在场才交给 `--check`。
3. **归因分析一次做完并公开**：[11 月逃逸 × 守卫覆盖](../../../_backlog/_archived/research/gate-network-benchmark/2026-12-09-escape-vs-guard-coverage.md) 得出结论——**不是覆盖缺口，是账本键选错了**（详见 Consequences），并把「改账本形状」单独立卡 [守卫账本主键卡](../../../_backlog/_archived/settled_issues/2026-12-09-guard-ledger-mechanism-key.md)。

配套：`gates.e2e` 增两个注入案例（`dev-runtime-clean-corpus-shrunk` 搬空 `tools/clean/`；`overlay-fresh-corpus-empty` 清空生成物），案例表与门禁数组的静态对账保持绿。

## Consequences

- **红证**：`gates.e2e --gate=dev-runtime-clean,overlay-fresh` 现跑 4 个案例全绿——其中两个是新案例，它们的存在即「注入后必须点名红」的机械证明；对照副本零注入仍 PASS（驱动壳内置）。绿灯行同时给出 45 个文件的分母。
- **归因结论（本次最重要的产出）**：11 月 434 张逃逸卡中 **319 张在 `guard-ledger` 有账、115 张无账**（P1 16 / P2 99）。对 115 张抽样 3 族 12 张，**每一族都已有类级守卫**：readiness/HITL2 词表族由 [node-gate-witness.spec.ts](../../../tests/run/gates/node-gate-witness.spec.ts) 覆盖并带红配方；run-gate CLI 壳崩溃族由 ts-03 的严格 TypeScript 墙覆盖（实测九支壳在坏输入下均 exit 2 + 零栈崩）；P2 族的 plan 成环 / acceptance 退出码 / 协议投影各有类级 spec，其中 `BUG-057` 的守卫**就在文件里**、写着「负例留证 2026-11-11：BUG-057」，只是标题不带号。
  因此：**`guard-ledger` 的覆盖率读数系统性偏低**，`escape-ledger` 的 `byFailureClass` 拆解继承同一偏差；11 月的高逃逸率不能被读作「门禁没接上」，它更像清债节奏的读数。
- **代价**：`e-workspace` 的职责子目录闭集是一份需要随 `tools/` 结构演进的清单（新增职责子目录必须同 diff 登记，否则该目录不受「无运行态」约束保护——这本身是可接受的失败方向：**新目录没被保护**比**整域静默变绿**轻）。
- **未做（显式记录）**：115 张只抽查 12 张，剩余 103 张归属**未验证**；没有给 `checks/run-gates/*` 加 spawn 型运行守卫（与严格 TS 墙重复投保，且会挤占已满的 nightly 预算）；没有改 `guard-ledger` 的键（形状问题需先定性，见新卡）。
- **不证明**：本次归因不证明「11 月所有无账卡都有守卫」，只证伪了「无账 = 没接上」这一条推论。

## Alternatives considered

1. **给 `tools/` 加总文件数下限（≥5）**：否决——魔法数字会随目录增删腐烂，且无法用 `gates.e2e` 注入证明（删除任何 `tools/**` 都会打断 verify 的 import 图；实测 `tools/record/record-archive-seal.ts` 被 `c-notes` 在加载期 import）。
2. **给 `checks/run-gates/*` 加 spawn 型运行守卫**（`checks/smoke/run-gate-cli.e2e.ts`）：否决——缺 import / 可空解引用在严格 TS 墙里就红，属重复投保；且新 smoke 只能落 `dev-only`（nightly 13/13 已满）= 一条不进 CI 的门禁。
3. **把 115 张一次性补成带 `BUG-nnn` 标题的守卫以「补齐覆盖」**：否决——标题是「我在守一条具体不变量」的正式声明，为了刷覆盖率回头改历史守卫标题，等于把声明降格成记账动作；账本该改的是键，不是历史。
4. **只做归因、不补 `e-workspace` 的守卫**：否决——归因是「要不要补门禁」的判据，不是「观测面已经够用」的证据；`overlay-fresh` 的假绿形态是结构性的（两个空字符串永远相等），与 11 月那批缺陷无关。
