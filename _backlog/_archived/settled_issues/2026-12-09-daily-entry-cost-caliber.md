---
status: 已结
opened: 2026-12-09
---

# 推敲：日常验证入口的成本口径与命令分层

> 立卡：2026-12-09 ｜ 状态：已结（2026-12-09） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [2026-12-09-daily-entry-cost-caliber.md](../../../notes/implemented/testing/2026-12-09-daily-entry-cost-caliber.md)（业务验收 owner = Repo Owner）
> 审查：机械门禁（`pnpm verify` 全绿 + `pnpm docs:gen` 无残余 diff）通过；本机四次独立计时复算并只把「相对差 + 范围」写进文档；语义自审按验收标准 1–5 逐条对账。

**问题与期望结果：** 本仓教给人的日常收尾命令是 `pnpm verify` + `pnpm test`，但实测「真实检查」只占其中一小部分：直调 `node checks/verify/verify.ts` 6.5 秒 vs `pnpm verify` 12.7 秒；两段 `vitest` 直调合计 30–37 秒 vs `pnpm test` 83–109 秒；而 `pnpm --version` 单次就要 5.2 秒——**起价来自巨型 vendor workspace 的图加载**（`pnpm-workspace.yaml` 挂了 `vendor/dsh/packages/*/*` 等数百个 workspace 包），而 `pnpm test` 内部还是 `test → test:spec → vitest` 两层嵌套，起价翻倍。同时 `docs/testing.md` §2.1 把回归环出口写成「0/1；秒级」，与实测差一个数量级。期望结果：**把「宿主成本」与「资产成本」分开记账**，文档给出等价直调口径并注明分工（pnpm = CI 口径、直调 = 日常口径），并修掉被宿主成本误触发的否决件复活条件。

**当前情况：** 计时与归因见 [gate-network-benchmark](../../research/gate-network-benchmark/README.md)（材料 [2026-12-09-gate-network-benchmark.md](../../research/gate-network-benchmark/2026-12-09-gate-network-benchmark.md) §3/§4 B1/§6.1/§6.2）。已实测的关键事实：`pre-commit` **本来就已经直调** `node checks/verify/verify.ts` + `node tools/test/run-silent.ts`，所以本卡不是发明新入口，而是**让文档跟上钩子已在用的实践**。资产配比本身没有问题（快层为主、慢层卡预算、发现即下沉），本卡只治入口。

**未决问题：** 具体的直调写法是否要收进 `package.json`（例如加一条 `verify:direct` / `test:direct`）还是只写在文档里——留给落地时按「少一处漂移点」原则定；本卡默认**只改文档、不加脚本**（两套脚本入口会多一处必须同步维护的事实）。

**下一步：** ① 在无沙箱环境复测四个数（`pnpm` 对直调、冷对暖），拿到可比数才写进文档；② 改 `docs/guides/dev-loop.md` §2 与 `docs/testing.md` §L0/§2.1 的口径与那句「秒级」；③ 修 [gate-registry 否决](../../../notes/rejected/process/2026-10-23-gate-registry.md) 复活条件的措辞（把合并判据拆成「门禁自身成本」与「宿主成本」）；④ 同变更写 Note 并归档本卡。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - [gate-registry 否决](../../../notes/rejected/process/2026-10-23-gate-registry.md)：复活条件之一「暖跑全量 `pnpm verify` 超过 5 秒」在本次实测中被字面满足（直调 6.5 秒 / `pnpm` 12.7 秒），但根因是宿主成本而非门禁结构（仍按 6 域拆分、`--only` 仍生效）。**本卡不动注册面**，只把这条判据的措辞修成可分离的两个成本项——否则它会持续误触发，诱导一次对称不了收益的重写。
  - [docs/testing.md](../../../docs/testing.md) §2.6 反虚荣北极星第 ④ 条「验证资产效率比 `LOC(tests+checks)/LOC(src)` 只控不涨」：本卡不改该比值，只补它的**时间维度**（同样是「成本必须记账」）。
  - [docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md) §2 面选择表与 §4 收尾五件：命令正本在此，改口径必须同变更。
  - `checks/AGENTS.md`「本地检查点必须快，穷举矩阵全部留给远端 CI」：本卡与该纪律同向。
- 不做（非本卡范围）：改 `pre-commit` 的路由逻辑（已直调、已 <15s）；动 `package.json` 脚本；把 CI 的 `pnpm` 口径改掉（CI 与 `ci.yml` 必须逐字一致）。

## 方案与取舍

采用「记账 + 口径」两步，不动执行链：

1. **数字入文档**：在 `docs/testing.md` §L0 的「最小真检查」与 §2.1 三环表里，为两条日常命令各给一组**实测耗时 + 直调等价形**。理由——纯形容词（「秒级」「很快」）必腐，带数字的命令成本是唯一能自我校验的形式；数字过期时，`gates.e2e` 之外的第二次实测就会暴露它。
2. **口径分层写清**：`pnpm` = CI 口径（与 `.github/workflows/ci.yml` 逐字一致，不许在日常改动里漂移）；直调 = 日常口径（pre-commit 已在用）。两者必须同步改——这句写进 `dev-loop.md`，不新设门禁（两条命令的等价性用门禁判会过度）。
3. **复活条件措辞**：把「暖跑全量 `pnpm verify` > 5 秒」改写为「**门禁自身实测耗时**（扣除宿主起价后）> 5 秒」，并在否决件里补一句本次实测的宿主起价基线，避免误触发。

取舍：不加 `package.json` 直调脚本——多一处必须与 CI 口径同步的事实。文档里给的是**等价命令行**，不是新抽象。

## 判据形状（引入/修改判据时必填；否则写「不适用」）

不适用（本卡不改任何判据；只改合同页文案与否决件措辞。命令正本仍是 `package.json`，`docs-reference` 门禁的 `commands.md` ↔ `package.json` 双向校验不受影响）。

## 验收标准

1. `docs/testing.md` 与 `docs/guides/dev-loop.md` 两处口径一致：日常 = 直调，CI = `pnpm`，且都给出**本机实测耗时**（标注测量环境与「绝对值不可当 CI 基线」）。
2. `docs/testing.md` §2.1 不再出现与实测差一个数量级的耗时承诺（「秒级」一类措辞要么换成实测数，要么删）。
3. `notes/rejected/process/2026-10-23-gate-registry.md` 的复活条件措辞已拆项，并在件内留下本次宿主起价基线（可复算命令）。
4. `pnpm verify` 全绿（含 `md-links` / `doc-paths` / `count-free` / `docs-reference-fresh`）；`pnpm docs:gen` 后无残余 diff。
5. Note `notes/implemented/testing/2026-12-09-daily-entry-cost-caliber.md` 与归档本卡同一变更。

## 关闭条件

`## 验收标准` 1–5 成立。若复测发现直调与 `pnpm` 的差额来自 CI 不存在的本地沙箱因素，则本条降级为「仅补数字与口径分层，不改否决件措辞」，并在 Note 里写明复测结论。
