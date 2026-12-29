# Agent Note: 测试制度：三环、四账、五关

Status: implemented
Archived: 2026-12-30

## Problem

79 张探索 BUG 的共同形态是「回归绿，但新输入上静默放行」：实例修了 8 次仍复发、双份事实各修一半、消费者清单手写漏项、慢壳判据只能等分钟级、在场与点击计数乃至自报成功被当成内容证明。

根因不是测试数量，而是缺类级守卫、缺必需性、缺账本与命名——没有任何成文制度回答「这次改动配什么证据、算不算够」，证据选择只能按测试金字塔或改文件数分配。若不把三环四账五关立成制度、并用命名车道把每条资产落到一眼可判的名字上，同类缺陷只能在「发现→修→忘」里循环，下一个接手的人还要再修一次同一个变体。

## Decision

测试制度按三条循环、四份账本、五个关口运行；证据选择先归**失败类**，再选**最低可见层**，不按
测试金字塔或改文件数分配。任何修复要么落类级守卫，要么显式登记「不可机械化」；不能只补实例测试。

- **三环**：回归环（`pnpm test` = spec + checks；`test:vendor`）、装配环（L1/L2/entry/回放/真模型档）、
  发现环（探索 charter、变异矩阵、probes、后验取证）。
- **四账**：资产账（smoke registry 的 cost/uniqueClaim/oracle/sunset/lane）、失败类账（159 例普查 +
  类→守卫→缺口）、证据账（`reviewing-a-delivery` 的证据账本节）、探索账（research 题 + 探索技能）。
- **五关**：准入（唯一证明面/最低层/负控/owner/成本）、变更类（模型可见→snapshot B；新纯件→直测；
  新实体→消费者矩阵；新判据→变异矩阵）、必需（产品面证据在 CI/收尾，skip 可见）、退役
  （uniqueClaim/oracle/sunset 仍成立）、复盘（P0/P1/复发 → 五节复盘 + 新守卫）。
- **不是第六评估面**：五面验收合同仍以 [evaluation](../../../docs/testing.md) 为准；本制度只回答
  「这次改动配什么证据、算不算够」。

## 为什么

79 张探索 BUG 的共同形态是「回归绿，但新输入上静默放行」：实例修了 8 次仍复发、双份事实各修一半、
消费者清单手写漏项、慢壳判据只能等分钟级、在场/点击计数/自报成功被当内容证明。根因不是测试数量，
而是缺类级守卫、缺必需性、缺账本与命名。三环四账五关把「发现→修→忘」改成
「发现→归类→类级守卫→账本→复盘」，并用 D53 的命名车道保证每条资产一眼可判。

## Alternatives considered

- **测试金字塔**：按层分配比例，不回答「这个失败类在哪层看得见」；本仓的贵层是浏览器/安装/模型，
  不是「集成」这个抽象层。
- **逐 BUG 补测试**：修 159 次仍不知道下一变体；只值实例，不值类。
- **所有测试塞进一个 `pnpm test`**：慢车道拖垮 pre-commit；发现环本来就不该每次跑。
- **覆盖率百分比门禁**：覆盖率高仍可全是 happy path；本仓用失败类 + 变异矩阵 + 盘侧 oracle 代替。
- **把探索当英雄行为**：不毕业成技能/账本，下一轮换个人重来；W3-1 已把 E1–E6 做成技能。

## Verification

- [guides/67](../../../docs/testing.md) 已在 00-index / guides/60 / evaluation 接线；
  `docs-consistency` 路由 `exploratory-verification` 技能。
- 失败类普查 159 例、17 条复发链、41 张「修了未沉淀」已入账；smoke registry 28 条四字段 + lane。
- 机械把守：`test-lanes` / `smoke-registry` / `smoke-oracle-surface` / `ci-jobs` / `model-workflow` /
  `decisions-now` D53/D54；`pnpm test` spec 1339 + checks 101 全绿，`pnpm verify` 全绿（本机 2026-11-13）。
- 类级守卫先行片：方法库 heading 40 格、run-lock 7 例、方法库路径 8 例、CI 聚合 skipped=failure、
  lifecycle 装起后 content.apply 效果 + 可选团队层缺席。
- 未证明：W2-3 消费者全矩阵（已落 role 窄矩阵）、W2-6/7 全族假绿 oracle/变异证明、W3-5 资产退役（已完成）、
  W0-6 hook/DOM 行为面；`test:e2e`/`test:entry` 全量未跑。

## 环境状态

本机 macOS / Node 22.23.1 / pnpm 11.7.0；D54 台账行 32,725 bytes（硬顶 32,768）——下一次新增 D 号
必须先按「搬 Note」压缩旧行，不能抬顶。CI 的 `all-checks-passed` 与 `model-smoke` 是静态契约 +
手动通道，真实 GitHub 绿灯与带 key 运行仍需外部执行。

## Related

> 关联：合同 = [testing.md](../../../docs/testing.md)；
> 程序卡 = 测试策略制度化（`_backlog/_archived/settled_issues/2026-11-13-test-strategy-institutionalization.md`）；
> 失败类账本 = 普查（`_backlog/_archived/research/dsh-test-strategy/2026-11-13-failure-class-census.md`）；
> 命名车道 = [test-naming-lanes](./2026-11-13-test-naming-lanes.md)

## Consequences

- **代价 = 每次修复都要落类级守卫或显式登记「不可机械化」**：只补实例测试不再算够（「逐 BUG 补测试」被否），
  一次修复的收尾从「加一条测试」变成「归失败类 + 找类级位置 + 进账本」；换来的是失败类有 owner——
  159 例普查、17 条复发链、41 张「修了未沉淀」已入账，同类变体不必等下一个接手的人再修一次。
- **代价 = 慢车道与发现环不进默认回归**：浏览器/安装/模型档留在装配环，探索 charter 与变异矩阵留在发现环，
  都不进 `pnpm test`（「所有测试塞进一个 `pnpm test`」被否）；换来的是 pre-commit 只跑 spec + checks
  （1339 + 101 全绿），慢资产不拖垮每次提交。
- **代价 = 五关与 smoke 账目要持续维护**：准入/变更类/必需/退役/复盘每关都要有人判，registry 每条的
  `cost`/`uniqueClaim`/`oracle`/`sunset` 四字段与 `lane` 要随资产改；换来的是「唯一证明面 + 判据核 +
  退役条件」可对账，`test-lanes` / `smoke-registry` / `smoke-oracle-surface` / `ci-jobs` /
  `model-workflow` 把错后缀、错 lane、缺字段机械判红。
- **代价 = 未证明的余量被显式留在账上**：W2-3 只落了 role 窄矩阵、W2-6/7 的全族假绿 oracle 与变异证明未做、
  W0-6 的 hook/DOM 行为面未覆盖，`test:e2e`/`test:entry` 全量未跑；换来的是这些缺口写在「未证明」里，
  不被 spec 全绿冒充成已证明。
- **原决策台账预算代价（已随台账退役消除）**：最初登记时原台账曾触 32 KB 硬顶；后经 [retire-decisions-ledger](../process/2026-12-04-retire-decisions-ledger.md) 彻底退役决策台账、改由 [testing.md](../../../docs/testing.md) 与 [policy.md](../../../docs/policy.md) 原地直链本 Note，制度词在场改由 [docs-consistency](../../../tests/checks/repo/docs-consistency.test.ts) 守护。
