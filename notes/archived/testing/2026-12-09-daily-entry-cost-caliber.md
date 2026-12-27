# Agent Note: 日常验证入口的成本口径与命令分层

Status: implemented
Archived: 2026-12-27

## Problem

本仓教给人的日常收尾命令是 `pnpm verify` + `pnpm test`，但**这套入口的固定起价远大于它要跑的东西**：`pnpm` 在 `pnpm-workspace.yaml`（挂了 `vendor/dsh` 数百个 workspace 包）里每次调用都要加载并校验整张 workspace 图，`pnpm --version` 自身在本机实测 5–8 秒；`pnpm test` 还内嵌三层（`test → test:spec → vitest`）。

同时存在三处互相矛盾的表述，谁都能据此挑一条对己方有利的读：

1. `docs/testing.md` §2.1 把回归环出口写成「0/1；秒级」——与实测差一个数量级，而**一句过时的性能承诺会直接摧毁准入谈判**（「你看文档说秒级」），比任何门禁都更容易被绕过；
2. `docs/guides/dev-loop.md` 的全档命令正本只给了 `pnpm` 形，读者据此认为「慢」是资产的属性；
3. `pre-commit` **其实早已直调** `node checks/verify/verify.ts` + `node tools/test/run-silent.ts`——钩子在做对的事，文档没跟上。

另有连带后果：`notes/rejected/process/2026-10-23-gate-registry.md` 的复活条件把「暖跑全量 `pnpm verify` 超过 5 秒」当作单一判据，而这条判据把**宿主起价**与**门禁自身耗时**混在一起，已经会被常态误触发（直调就 5 秒）。

## Decision

**把宿主成本与资产成本分开记账，并把命令口径分层**——不动任何脚本、不改执行链：

1. `docs/testing.md` §L0 新增「入口成本口径」子条：给出两条命令的**等价直调形**与本机实测数（直调 verify 5 秒 / `pnpm verify` 10 秒；两段 vitest 直调合计 25–44 秒 / `pnpm test` 62 秒），并写明**绝对值随机器与负载漂移，可比的是同机相对差——不要拿绝对秒数当 CI 基线**。
2. `docs/testing.md` §2.1 回归环出口的「秒级」改为「数十秒」，并把量级指向 §L0 的实测条目（让数字只有一个家）。
3. `docs/guides/dev-loop.md` 命令正本后新增「入口成本口径」注：**`pnpm` = CI 口径（与 `ci.yml` 逐字一致，不许在日常改动里漂移）；日常收尾 = 直调**（`pre-commit` 已是直调）；两套口径必须同步改。
4. `notes/rejected/process/2026-10-23-gate-registry.md` 的复活条件拆项：「**门禁自身**的实测耗时（扣除 `pnpm` 固定起价后）超过 5 秒」，并在条目内留下基线数字与拆项理由——合并判据会把「宿主慢」误读成「门禁结构该重写」，诱导一次对称不了收益的重排。

取舍：**不加 `package.json` 直调脚本**。那会多出一处必须与 CI 口径同步的事实；文档给等价命令行即可，`pre-commit` 已经证明了直调形可用。

## Consequences

- **实测基线（2026-12-09，同一会话 warm，macOS + 沙箱会话内）**：`node checks/verify/verify.ts` 5.25 秒 / `pnpm verify` 10.10 秒；`vitest run --project spec` 14.02 秒 + `--project checks` 11.05 秒（合计 25.07 秒）/ `pnpm test` 62.25 秒；`pnpm --version` 5.17–8.13 秒。三次独立测量的绝对秒数彼此相差可达 2 倍（机器负载），因此**文件里写的是范围 + 相对关系**，不是基线。
- **口径分层是可漂移的**：两套入口会各自演化。缓解 = `dev-loop.md` 明写「必须同步改」+ §L0 的数字只有一处家；下一次口径变化时 `docs-reference-fresh` 一类门禁不会替你抓，靠这句纪律与评审。
- **不证明**：本注不证明慢的成因只有 workspace 图加载（没做 pnpm 侧 profiling）；也不证明直调形在 CI 上等价（CI 用的是 `pnpm`，那是刻意的）。若将来 `pnpm` 改善了起价，本条的唯一后果是「直调不再更划算」——届时改文档，不改结论方向。
- **未做**：没有给入口成本加门禁。理由 = 「时间随机器漂移」，把它做成判据必然变成 flaky 门禁；本仓对同类问题的既有判断（`smoke-cost-budget` 只卡**资产数量**不卡运行时间）同向。

## Alternatives considered

1. **加 `verify:direct` / `test:direct` 脚本**：否决——多一处与 CI 口径并行漂移的事实；`node`/`vitest` 的直接调用对手写来说足够短。
2. **把文档里的耗时写成精确两段式阈值（如「必须 < 60 秒」）**：否决——本机实测同一条命令在 62–109 秒之间波动（负载相关），写成阈值只会制造一条注定 flaky 的判据；改用「相对差 + 范围 + 复算命令」。
3. **删掉 `pnpm` 口径、全仓改用直调**：否决——CI 的 `keyless` / `typecheck` job 逐字使用 `pnpm`，与 `ci.yml` 的一致性比省几秒更重要；且 fresh clone 用户以 `package.json` 的 scripts 为入口。
4. **改 `pre-commit` 让它也走 `pnpm` 以「统一口径」**：否决——方向反了，钩子本来就该快（`checks/AGENTS.md`：「本地检查点必须快，穷举矩阵全部留给远端 CI」）。
5. **保持「秒级」不改，只在别处补数字**：否决——两处说法并存时，人会读更省事的那一处。
