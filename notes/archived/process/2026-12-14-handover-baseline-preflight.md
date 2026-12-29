# Agent Note: 接管体检的三处补口——四底线预检、归档硬顶、去手抄尺寸

Status: implemented
Archived: 2026-12-30

## Problem

2026-12-14 的 L1 接手体检（12 维打分，视角 A · 新人源码接手）确认了三处「绿得没有咬合力」的面，全部属同一类：
**证据在 CI 里成立，但接手者在本地没有可判定的入口**。

1. **挂载预检绿 ≠ 能挂载**。`node checks/smoke/preset.e2e.ts` 的 keyless 档只断言包内文件形状（patch 在、
   skills 非空），vendor 构建产物与 native addon 的自检只在 `DSH_SMOKE_REAL=1` 的真会话分支里跑。
   于是未构建的树同样打印「预检绿」，而作者把绿读成「可以挂载」；真会话档一旦红，报错点又在 boot 之后
   （vendor `docs/postmortem` 0002 的失败类）。
2. **②③④ 三条承重证据没有「能不能跑」的判定面**。缺 vendor 产物 / 缺 Chromium / 缺 `_dist` tgz 时，
   各入口各自 exit 2 报一行，接手者要先知道该跑哪个入口、再逐个撞红才知道缺什么。四底线互不顶替
   （`docs/testing.md` §1），却在「开始跑之前」没有统一入口。
3. **归档区软窗只 note**。`_backlog/_archived/` 规模越过 260 / 120 时 `backlog-liveness` 只打印一条
   **非阻塞 note**，实测 272 文件 / 100 fixed_bugs 仍全绿；没人读就永续增长，检索噪声反噬「历史可查」。
   GC 机制（`pnpm backlog:gc`）齐备，缺的是「不跑就会被咬」的闸。
4. `packages/deep-research-pack/README.md` 的 Model Experience 段手抄「17 KB research manual」，
   而 `content/manual.md` 实际 13,824 B（R1 瘦身后未同步）——自指事实的手抄副本，正是 `count-free`
   门禁要根除的类（该门禁只收计数名词，尺寸不在其词表内）。

## Decision

- **新增 `checks/lib/harness/baseline-preflight.ts`**（纯只读，不启服务/不联网/不写盘）：把
  ①静态 / ②真挂载 / ③真浏览器 / ④干净室安装四条底线的硬前置收成稳定 4 行，每行给
  `runnable + missing（逐件点名）+ remedy（可执行动作）+ command（怎么跑）`；
  `_dist` tgz 名由 pack `version` 派生（写死 = 换版本后假绿），Chromium 走
  `PLAYWRIGHT_BROWSERS_PATH` 优先的跨平台缓存根探测。CLI：`node checks/lib/harness/baseline-preflight.ts`
  （exit 0 = 四底线全可跑，2 = 有承重证据不可跑）。
- **两处消费**：`preset.e2e` 的 keyless 档拿 ② 行当前置，缺件 = `exit 2`（与「没 source env」同档，
  verdict 契约），不是断言红——预检绿从此蕴含「这台机器能起真挂载」；`tools/build/bootstrap.sh --check`
  的内嵌 ④d 段打印全表，缺件记 `warn` 不记 `FAIL`（③ 缺 Chromium 属机器态，不拦 prepare）。
- **归档硬顶**：`HARD_CAPACITY_LIMITS = 软窗 × 1.1`（286 / 132），越顶即 `fail` 并点名
  `pnpm backlog:gc --apply`（先 `--dry-run`）；软窗仍只 note。抬顶不是处置序。
- **去手抄尺寸**：README 与 `src/content/manual-filter.ts` 的注释不再写手册字节数（指 `research:manual`
  与 T0 段）。尺寸的正本是 `content/manual.md` + `content-budget.ts` 的预算，不在散文里复制。
- **冷账本改「按批一行」排版**：`formatBacklogLedger` 不再 `JSON.stringify(x, null, 2)`——那会把 739 条
  8 位指纹逐条缩进成 739 行。新形状 = 顶层四键各一行、`permanentGuards` 每条一行、**每个 epoch 恰一行**
  （区间/指纹/slug 全内联）：35,650 B / 1,096 行 → 26,480 B / 155 行（−26%），`format → parse` 无损往返，
  `grep '"712"'` 仍可定位单条。语义零变化，账本仍是单调只增真相源。

## Consequences

- `preset.e2e` 的 keyless 档在有 vendor 产物的树上多判一次 `existsSync`（7 个代表产物 + CLI 基线），
  开销可忽略；**行为变化**：未构建的树上它由「exit 0 预检绿」变成「exit 2 缺件点名」——这是本决定的目的。
- `bootstrap.sh --check` 多 6 行输出；退出码仍只由硬缺件决定（③ 的 Chromium 缺席不改退出码）。
- 归档区越过 286 文件 / 132 张 fixed_bugs 会让 `pnpm verify` 红（此前只有 note）；GC 的 fail-closed
  跳过项（provenance/hard link 消费方）不受影响。
- 新增测试资产 `tests/checks/harness/baseline-preflight.test.ts`（6 例，checks 车道）+ 1 个注入案例
  `backlog-liveness-hard-cap`；`tests/INDEX.generated.md` 与 `tests/fixtures/asset-ledger/ledger.json`
  已由生成器刷新。
- 冷账本的 diff 粒度从「逐条」变成「逐批」：一次 GC 仍是一行，但改单条指纹/单条 slug 时整行变更——
  账本是机器产物（禁止手改），复核走 `pnpm backlog:history` 与 GC 报告，不走逐行 code review。
- 未新增门禁名：`verify/context.ts` 的 gates 数组不变，`docs/reference/gates-ledger.generated.md` 不新增行
  （`backlog-liveness` 的断言摘要与案例列由 `docs:gen` 刷新）。

## Alternatives considered

- **在 `preset.e2e` 里复制 vendor 自检**（不建共享模块）：`assertVendorArtifacts` 已在十余个 boot 入口复用，
  再抄一份必然漂移；且 ③④ 仍无判定面。输给共享 lib。
- **把预检做成新门禁（`verify/context.ts` 加一个 gate）**：门禁面是「仓库结构不变量」，而 vendor 产物 /
  Chromium 是**机器态**——L0 刻意不依赖构建产物（`vendor-artifacts.ts` 头注），加门禁会让新 clone 的 L0 红。
  输给非门禁的独立 CLI + 两处消费。
- **把 Chromium 缺失也算 FAIL**：③ 是机器态而非仓库缺件；`bootstrap --check` 的既有语义是「缺件=未就绪但可继续」，
  且 CI 由 `client-ui.yml` 自己装浏览器。输给 warn。
- **软窗越界直接红（不留 10% 缓冲）**：会让「刚好 261 文件」的一次无关 PR 红，噪声大于收益；1.1 倍硬顶
  给了一次 GC 的缓冲窗口。输给软窗 + 硬顶两档。
- **给 README 的手抄尺寸加新鲜度门禁**：为一个数字造门禁属假门禁（尺寸会随每次下放变化）；`count-free`
  的既有判据是「改成查正本」，删掉数字即根除。输给删。

## Evidence

- 红（预检消费面）：临时把 `preset.e2e` 的 `baselinePreflight(ROOT)` 换成 `{ fileExists: () => false }` →
  `preset.e2e: 挂载前置未齐——缺 vendor/dsh/apps/cli/src/bin.ts` + remedy，`exit 2`；还原 → 预检绿 `exit 0`。
- 红（判定核）：`tests/checks/harness/baseline-preflight.test.ts` 的「全缺」「tgz 派生」两例，
  在把 vendor 缺件从 `missing` 滤掉 / 把 tgz 名写死时红；还原 → 5 例全绿。
- 红（硬顶）：`node checks/smoke/gates.e2e.ts --gate=backlog-liveness` 的 `backlog-liveness-hard-cap`
  把容量常量压到 1，真归档区越顶，门禁点名红；还原 → 30 个注入案例 + 5 个对照全绿。
- 绿（现状）：`node tools/clean/backlog-gc.ts --apply` 出树 42 件（fixed_bugs 40 + settled_issues 2）、
  清 4 条 `archived-note-pointers`，归档区回到软窗内。
- 绿（四底线真证据，2026-12-14 本机）：`node checks/lib/harness/baseline-preflight.ts` 四行全 `ok`；
  `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts` → 5 角色 + 2 worker 全部真挂载（roster / session-create /
  skills 隔离 / client 模块表行 served）ALL PASS；`node checks/smoke/release.entry.ts --install-only` →
  干净室装 tarball + 安装域挂载子集 + `plugin remove` 无残留 + 端口释放 ALL PASS；
  `node checks/smoke/lifecycle.entry.ts` → 显示面/数据面/treeHash 零写入/假 token 不泄漏/卸载后工作区用户文件保留
  ALL PASS；`client-load.entry`（Chromium 装在 `runtime/pw-browsers` + `PLAYWRIGHT_BROWSERS_PATH`）→
  真浏览器装配、写盘往返、480px 窄屏、WS 断连恢复、零 pageerror ALL PASS。
- 绿（账本排版）：`formatBacklogLedger` 新形状 26,480 B / 155 行、`format → parse` 幂等；
  `tests/checks/repo/backlog-archive-ledger.test.ts` 新增形状断言（一 epoch 一行 / 行数不随指纹条数爆炸 /
  无损往返），`node checks/smoke/gates.e2e.ts --gate=backlog-liveness` 全绿。
- 绿（全量收尾）：`node checks/verify/verify.ts`、`node_modules/.bin/vitest run --project spec`、
  `--project checks`、`node tools/record/render-docs-reference.ts --check` 全绿。
