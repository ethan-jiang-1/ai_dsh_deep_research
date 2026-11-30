# Agent Note: DSH 测试策略 gap 收口：把「选证据」变成仓内可加载的载体（D62）

Status: implemented

## Problem

本仓的测试教义层（证据匹配、verify the world、先红后绿、exit 2 ≠ 通过、命名即车道、E2E 只是雷达）已内化得比 DSH 原仓更机械，但缺口集中在三类，而且都缺载体：「模型选择」这一类证据在 CI 里缺席；`tests/` 的 267 个 `.mjs` 测试件不在任何类型面里，DSH 对测试代码自身的门一条没接；「选证据」只以纪律矩阵的结论行存在。

干跑已经把三个缺口变成具体读数：Session 夹具的自写 splitter 在格式换代时照样绿，类型面一次纳入即带出 680 条历史诊断，回放按 first-call 序绑定时任何新的 `llm/stream` 消费者都会偷走脚本位（头注记过 3 次搜索只回放 2 次的事故）。若不把这三类缺口落成资产，判断类内容就只住在散文里——它在 `pnpm test` 与 commit 时都不出现，下一个新消费者或下一次格式换代仍会静默漏过。

## Decision

教义层（证据匹配失败类、verify the world、先红后绿、exit 2 ≠ 通过、命名即车道、E2E 只是雷达）本仓已内化得比 DSH 原仓更机械；缺口集中在三类，逐条落地为**资产**而不是散文：

1. **「模型选择」这一类证据在 CI 里缺席** → `model-smoke` 从「只手动」改为「master push + 同仓 PR 自动跑、fork 条件跳过、缺 key preflight 硬失败、**不进 required**」（D62）。
2. **DSH 对测试代码自身的门一条没接** → `tests/` 进 `pack-lint`；测试件 `checkJs` 棘轮；Session 夹具语料守卫；回放「脚本位全消费」计数。
3. **「选证据」只以纪律矩阵的结论行存在** → 新建开发技能 [adding-a-test-asset](../../../.agents/skills/adding-a-test-asset/SKILL.md) + [reliability 参考](../../../.agents/skills/adding-a-test-asset/references/reliability.md)，`tests/AGENTS.md` 指针常驻，[plugin-authoring 阶梯表](../../../docs/guides/plugin-authoring.md) 补 host 侧台阶③/④。

**为什么用这些载体而不是写一篇长文档**：判断类内容（选哪层、什么时候该沉、负控怎么算数）只有在**被加载**时才有用；本仓的加载入口是 `.agents/skills/` 的 description 命中。写成 docs 页等于让它在 `pnpm test` 与 commit 时都不出现。

## 逐项落地（含为什么这样落）

### 1. 测试代码进静态门

- **lint**：`pack-lint` 的门禁目标与 `pnpm lint` 加 `tests/`。修掉的 50 条里有 **7 处 `no-unsafe-finally`**——`finally` 里 `throw` 会吞掉 `try` 块的真实失败，在测试 teardown 里就是**吞断言失败**。修法是让守卫只决定「删不删」，不在 `finally` 里抛。
- 两条规则在 `tests/` 下刻意关闭并在 `.oxlintrc.json` 写明理由：`react/globals`（探针组件把渲染值写进外层 `let` 捕获）与 `require-yield`（永不 `yield`、只等 abort 或直接 throw 的 async generator 是合法测试替身）。
- **类型面**：`pnpm test` 的 267 个 `.mjs` 测试件此前不在任何类型面里。一次纳入带出 680 条历史诊断（checkJs 在纯 JS 上把 DOM 查询、夹具对象与 branded id 全推成宽类型），逐条改要么弱化断言、要么拖一整轮 → 用**棘轮**承接：逐文件基线、新文件零诊断、总量与逐文件都只降不升、`--lower` 拒绝上调。
  - 基线 = [checks/checkjs-baseline.json](../../../checks/checkjs-baseline.json)；判据 = [checkjs-ratchet.mjs](../../../checks/lib/test-infra/checkjs-ratchet.mjs)；消费 = [tests-typecheck](../../../tests/checks/test-infra/tests-typecheck.test.mjs)；降基线 = `node tools/test/checkjs-baseline.mjs --lower`。
  - **sunset**：基线归零后删本件，把 `tsconfig.tests.json` 并进 `tsconfig.scripts.json` 的零诊断门。
  - **未入面**：`tests/cockpit`（.tsx / CSS / 双 Context 面在 Node 面上有 1153 条平面错配噪声）。它需要 client 面下的独立程序，属另一轮。

### 1b. 棘轮的「结构性平面豁免」

`.mjs` 不接受 TS-only 的 `import type`（实测 TS8006），所以用 Cordis 服务增强（`ctx.tools` / `ctx.web` /
`ctx.sessionProjections` / `ctx.loader`）的测试件在本面**永远**缺 augmentation——那不是作者欠的债。
`tests/vendor/**` 同理：它跑在根 tsconfig（vendor 源面），不是本面。

[PLANE_EXEMPT](../../../checks/lib/test-infra/checkjs-ratchet.mjs) 逐条登记这五件并写理由；**允许豁免 ≠ 免检**：
登记件必须真实存在，且**确实仍有诊断**（清偿后必须删登记，否则红）。这条反空转断言当场抓到了一个过期登记
（`bundle-composition.vendor.spec` 已零诊断 → 已删）。

### 2. Session 夹具语料守卫

DSH 的 corpus 契约是「每份 committed `session*.jsonl` 过一遍真 catalog」。本仓此前的自写 splitter 在格式换代时**照样绿**——真正的契约在 `vendor/dsh` 的 `parseSessionLog`。

[session-fixture-corpus](../../../tests/contracts/session-fixture-corpus.spec.mjs) 按**所有权**分桶（沿用 `snapshots/README` 的「顶层 `snapshots/` 拥有 Session 驱动场景」）：

- 语料 = `snapshots/**` 下每份 tracked `.jsonl` + `CORPUS_EXTRA` 里逐条登记的仓外投影件（当前 1 份 = agent-eval 回放件）；
- 非语料 = 种子 home（cwd 相对化）与手写事件流，**逐条登记理由**，登记件消失或出现未登记 `.jsonl` 同样判红；
- 「豁免不许遮蔽语料根」：`snapshots/` 下的件不得登记成非语料——逃生门必须在语料根之外。

### 3. 回放「脚本位全消费」

`@deepseek-ai/dsh-llm-replay` 按 first-call 序把录制脚本绑给会话；**任何**其它 `llm/stream` 消费者（title LLM、摘要、未来新插件）先发一次调用就会偷走一个脚本位，而回放仍可能「走通」，只是少走若干步。

`snapshot-replay.entry` 的头注记过这个事故（3 次搜索只回放 2 次），当时的修法是**禁用 title**——没有计数断言，下一个新消费者会再踩一次。补上 DSH `assertConsumed` 的等价物 [`compareReplaySettlements`](../../../checks/lib/shared/replay-request.mjs)：录制几次模型结算，live 就必须消费几次，**双向偏离都红**。

### 4. 五台阶补两处

- **台阶③（注册生命周期）**：`method-library-tool` 向两个注册表各写贡献（3 个工具 + 1 条投影）却只在慢车道挂过 → [method-library-tool-hmr](../../../tests/pack/contract/method-library-tool-hmr.spec.mjs)（真 `ToolRuntime` + 真 `SessionProjectionRegistry`，dispose 撤回 / 重挂洁净 / 服务不受牵连）。
- **台阶④（真实组合）**：`bundle-composition` 只证「patch 落到组合树上」，`preset.e2e`/`client-load` 证「发布形态能起」，中间那一级（真 Loader 读真 `cordis.yml`）零覆盖 → [loader-composition.vendor.spec](../../../tests/vendor/loader-composition.vendor.spec.mjs)：真 `Loader` + 白名单 import 面，证 YAML → `unwrapExports` → `apply` 这条链，并证 **`disabled: true` 真的阻断挂载**（出厂面收窄的第一类语义）。
- **`fetch-fallback` 的 HMR 面为什么不住 `tests/`**：它的闭包含 `fetch`，`layering` 按 import 闭包图判红（实测 `forbidden runtime call: fetch`）。**证据搬去 owning 车道**而不是放宽守卫——加进 [fetch-fallback.e2e](../../../checks/smoke/fetch-fallback.e2e.mjs) 场景③，文件头写清原因。这是本仓对 DSH「证据住在被它证明的对象旁边」的一次具象化：车道由「模块能被 import 进哪一层」决定。

### 5. 把「选证据」变成可加载载体

[adding-a-test-asset](../../../.agents/skills/adding-a-test-asset/SKILL.md)：五步决策（列失败类 → 选最低可见层 → 写独立能力期望 → 证明它会红 → 验世界并记账）、五台阶表、按对象类型选台阶、负控纪律、分布自检与评审追问。只**链接** owner，不复制判据。

[references/reliability.md](../../../.agents/skills/adding-a-test-asset/references/reliability.md)：吸收 DSH `dsh-ci-test-reliability` 的设计面（拓扑建模、原子分配、进程全局态、超时预算、等状态不睡时间、释放到静默、反 flake-masking），并把本仓实测现状写进去（`tests/` 4 处 env 变异全部有还原、10 处固定 sleep、16 处 smoke sleep）。

## Alternatives considered

1. **一次性把 680 条 checkJs 诊断清零**：checkJs 在纯 JS 上的主要噪声是 DOM 空值收窄与 branded id，逐条改要么动断言、要么动夹具，风险显著高于收益；且这会把一整轮花在机械面上而推迟真正的缺口（模型选择证据、语料守卫）。棘轮让现状**可见、可降、不许升**，比"清一半"诚实。
2. **把 `tests/cockpit` 一起纳入类型面**：实测 1153 条，其中主要是 JSX/CSS 模块与双 Context 增强在 Node 面上的平面错配——那需要 client 面下的独立程序，属另一轮。
3. **为 `fetch-fallback` 放宽 `layering` 让它进 `tests/`**：那会打开「测试闭包里可以有 `fetch`」的口子，等于用一处便利换掉整层 keyless 保证。搬车道成本为零。
4. **给 `method-library-tool` 写 `loader-composition` 的 Config 两脸断言**：本包 host 行只有 `fetch-fallback` 带 `Config`，而它网络闭包进不了 `tests/`；为凑形状去造一个假 Config 就是造第二套事实。台阶④在本仓的落点是「真 Loader 装配 + `disabled` 真阻断」，不是「Config 两脸」。
5. **把模型选择证据塞进 `ci.yml` 的 required**：真模型档慢且花钱，进 required 会让合并在模型抖动时被卡住；DSH 的 `e2e.yml` 也是独立 workflow。D62 取「自动跑 + 不进 required」。
6. **只在 `model-smoke` 保留手动触发**（维持 BUG-163 的原判）：那样「当前模型会不会照做新 persona」永远取决于有没有人记得跑，等于该证据类不存在。新契约保留 BUG-163 真正想防的东西（不许 `pull_request_target`、fork 跳过、缺 key 硬失败），只放开触发。

## Verification

- **lint / 类型面**：`pnpm lint` → `Found 0 warnings and 0 errors`（677 文件）；`pnpm typecheck:tests` → `诊断 673（基线 673；未升）` exit 0（首轮落基线时 680，收尾降到 673）。
  - 反证（`pack-lint` 现含 `tests/`）：向 `tests/run/analyze/stream-diagnostics.spec.mjs` 注入 shadowed `path` → `FAIL pack-lint`；还原 → `PASS`。
  - 反证（棘轮「新文件零诊断」）：新建带类型错的 `tests/run/zz-checkjs-probe.spec.mjs` → `新文件 tests/run/zz-checkjs-probe.spec.mjs: 3 条（新文件须零诊断）` 红；删除 → 5/5 绿。
- **corpus 守卫**：三例负控实跑——删投影件第 3 行 → `parseSessionLog 拒收 —— released v2 row 1 has seq gap (expected 1, got 2)`；header `version` 改 99 → `stored Session uses newer format v99; this build writes v4`；新增未登记 `.jsonl`（`git add -N`）→ `这些 tracked .jsonl 既不在语料根、也未登记为种子/事件件`。还原后 5/5 绿。
- **回放结算计数（真跑）**：`node checks/smoke/snapshot-replay.entry.mjs --layers a,b` → `ALL PASS（5 场景）`，其中 `B·settlements` 逐场景实测 **scout 5/5**、其余 4 角色各 **1/1** 次模型结算全部消费。
- **台阶③**：`method-library-tool-hmr` 3/3；反证 = 把投影注册绕过 effect 面直接写内部台账 → `dispose 后投影 method-library-operation 仍留在真 SessionProjectionRegistry 里（HMR 残留）` 红；还原 → 绿。
- **台阶④**：`loader-composition.vendor.spec` 3/3；反证 = 把 `name:` 改成 `…-TYPO` → `工具 method_library_upsert 未经 Loader 装配（YAML → unwrapExports → apply 这条链断了）`；删 `disabled: true` → `被 disabled 的行仍挂载了贡献`。`pnpm test:vendor` → 8/8。
- **`fetch-fallback` 场景③**：`node --import tsx/esm checks/smoke/fetch-fallback.e2e.mjs` → `PASS #1/#2/#3` exit 0；反证 = 把注册改成直接写 `fetchProviders` Map（绕过 effect 域）→ `dispose 贡献 fiber 后 provider 仍在真 WebRuntime 里（HMR 残留…）` exit 1。
- **D62 / model-workflow 契约**：4/4 绿；反证 = 往 `on:` 注入 `pull_request_target:` → `白名单外事件：pull_request_target`；把 `l4-lite` 塞进 `ci.yml` 的聚合 `needs` → `聚合 needs 了真模型档`。
- **门禁与两条 keyless 车道**：`pnpm verify` 全绿；`pnpm test:checks` **311/311**；`pnpm test:spec` **1841 项 / 1840 绿 / 1 红**（唯一红 = 下方 BUG-490 既有项）；`pnpm test:vendor` 8/8。

## Consequences

- **HEAD 既有一红，不在本轮范围**：`tests/run/harness/replay-fixtures.spec.mjs:157` 报 `method-editor: runtime-context 与当前 content/manual.md 漂移`。已核对该 fixture 最后一次重录（`87c16fe8`，2026-11-30）**晚于**手册最后修改（`1487583e`，2026-11-21），所以不是"手册更新后未重录"，指向重录当时的 profile 形态。需要一次真模型档重录做对照实验才能定性 → 立 [BUG-490](../../../_backlog/_archived/fixed_bugs/BUG-490-method-editor-fixture-missing-manual-runtime-context.md)（`排查中`），**未动守卫、未动 fixture**（改断言迁就数据不是修法）。
- **`model-smoke` 启用后的运行前提**：仓库必须配 `DEEPSEEK_API_KEY` secret，否则 master push 会因 preflight 硬失败判红——这是设计内的「未跑 ≠ 通过」；配好之前，真模型证据仍由本地/里程碑档提供。fork PR 在 job 级条件跳过（显示 skipped，不是绿）。
- **覆盖率重估（R4.3，已实测但不足以立门）**：`pnpm test:coverage` 实跑 → `all files 76.15% 语句 / 83.19% 分支 / 74.59% 函数`（1841 项 / 1840 绿 / 1 红 = 下方既有项）。**但这组数不能当门**：它统计的是整条 spec 车道的 import 图（含 `checks/lib`、`tests`、`tools`），没有 `packages/deep-research-pack/src/**` 的 per-file 汇总——`node --test` 的内建 reporter 只在 `all files` 一级聚合。要立 DSH 那种 per-file 门，缺的是**按 `src/**` 收窄的 per-file 报告**（换 reporter 或自写聚合），不是缺一个百分比。这是重估的确切前置，写在这里以免下次又从头量。
- **团队 keyless 回放（R4.1）与快照 sidecar（R4.2）**：本轮未落地。团队回放需要先实测 `spawn_teammate` 产生的会话在 `dsh-llm-replay` 下按什么键绑定（`childFiles` 还是多实例）——`llm-replay/README` 写明「按 first-call 序绑定、假定顺序委派」，并发 fan-out 下会非确定，必须先验证再决定录什么；sidecar 要动录制器（`tools/record/record-role-fixture.mjs`）并重录，属一次独立的基线变更。
- 两项已定性并结卡（2026-11-30）：[团队回放与 fixture sidecar](../../../_backlog/_archived/settled_issues/2026-11-30-team-replay-and-fixture-sidecar.md)——Q2 = 请求面 pin 已落地（[Note](./2026-11-30-snapshot-request-pins.md)）；Q1 = 不做（真 run 并发派发使 first-call 序绑定非确定 + Team 机制归 vendor `agent-team-profile` 层），重议条件入 [triggers](../../../_backlog/triggers.md)。

## Related

> 2026-11-30 ｜ 决定载体：[D62](../../../docs/decisions.md#d62) · [验证宪法](../../../docs/testing.md) · [实施卡](../../../_backlog/_archived/settled_issues/2026-11-30-dsh-test-strategy-gap-closure.md)（已结）
> 对照依据：`_digested/test-strategy` 16 篇（catalog 基线 = `dsh-v0.2.1-rc.5`）× `vendor/dsh/docs/testing.md` × `vendor/dsh/packages/test-support/` 7 件 × 本仓实测
