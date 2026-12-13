---
status: 已结
opened: 2026-12-13
---

# 推敲：端口 flake 与路径归一混用——TOCTOU 窗口 6 处、`port-exclusive` 门禁对该类问题零检出、2 处归一不一致

> 立卡：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — `notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md`；业务验收：用户

**问题与期望结果：** 「先 listen(0) 探测、立刻 close、把端口号交出去」的 TOCTOU 窗口在仓内 6 处存在，其中 4 处没有 `bootOnFreePort` 兜底；`port-exclusive` 门禁是**纯静态源码文本扫描**，对 TOCTOU 与并行抢端口**零检出能力**，且有 8 项覆盖面盲区；另有 2 处路径归一方式不一致的断言。期望结果：端口分配不再自相碰撞；门禁能真正拦住该类问题；归一不一致的断言要么同归一、要么不再做跨形态比较。

**当前情况：** 全部经本机只读复核与 keyless 实测。

### 1. TOCTOU「探测后关闭再交出」——成立 6 处

| 位置 | 形态 | 兜底 |
|---|---|---|
| `checks/lib/harness/port-reclaim.ts:145-156` `pickFreePort()` | `listen(0)` → 读 `address().port` → `close()` → 返回 | 经 `bootOnFreePort` 有界重选 |
| `checks/lib/harness/port-reclaim.ts:115-126` `allocateEphemeralPort()` | 同型（`prepareProbePort` 回落用） | **无重试** |
| `tools/channel/demo-showcase.ts:100-112` → `:281` 取端口 → `:291` 直接 spawn `--port` | 同型 | **无 EADDRINUSE 重试** |
| `checks/smoke/channel-start.e2e.ts:133-147` `port()` → `:239` 写 `DSH_RUN_PORT` 起通道 | 同型 | **无重试** |
| `checks/smoke/cockpit-locale.entry.ts:257` `pickFreePort()` → `:262` 直接 `bootWeb` | 同型 | **未接 `bootOnFreePort`** |
| `checks/lib/harness/exploratory-session.ts:218-224` | 同型（pick + 预收割后返回） | **未接 `bootOnFreePort`** |

**实测**（keyless，进程内直接调本仓 `pickFreePort`）：

```
sequential pickFreePort: 63366 63367   same? false
parallel pickFreePort:   [63368, 63369, 63370]
port 63371 re-bound by another server right after pickFreePort => TOCTOU window confirmed
```

连续/并行调用**不返回同一端口**（与「同进程连续调用返回同一端口」那种形态不同型），但「先关再交出」的窗口真实存在。

缓解侧证据（说明作者已知）：`checks/lib/shared/boot-port.ts:20-22` 注释原文「检查与 bind 之间的窗口不可能靠预留消除，只能兜住」；`:33-45` 遇 `EADDRINUSE` 重选最多 3 次，显式端口只试一次（`:31`）；消费方 `client-load.entry.ts:296`、`cold-start.entry.ts:108-114`、`snapshot-replay.entry.ts:337`；回归 `tests/run/harness/port-reclaim.spec.ts:37-44,47-73,76-82`。

### 2. 固定端口：16 处被门禁认领，8 处启动前不查占用

门禁认领的 16 处（实测复现扫描）：`preset.e2e.ts:56`(3099)、`release.entry.ts:90`(3100)、`l4-lite.e2e.ts:25`(3101)、`team-preflight.e2e.ts:30`(3102)、`discipline-probe.ts:57`(3104)、`record-role-fixture.ts:38`(3105)、`client-hitl.entry.ts:81`(3113)、`entry-chain-probe.ts:39`(3114)、`cdp-ask.entry.ts:39`(3115)、`method-library-probe.ts:37`(3116)、`session-replay.ts:61`(3117)、`rerun-triage-probe.ts:34`(3118)、`wave-execution-probe.ts:47`(3120)、`defaults-probe.ts:35`(3124)、`critic-calibration-probe.ts:135`(3125)、`product-boot.entry.ts:28`(3137)。

**有启动前占用预检**：`product-boot.entry.ts:178-179`（`listenersOn`）、`snapshot-replay.entry.ts:167-175`（lsof）、`client-load.entry.ts:278-279`（`reclaimPort`）、`cold-start.entry.ts:106`。
**无启动前预检**（只在收尾收割）：`preset.e2e.ts:179,392`、`release.entry.ts:423`、`l4-lite.e2e.ts:172-177`、`team-preflight.e2e.ts:283`、`client-hitl.entry.ts:339`、`cdp-ask.entry.ts:268-270`、`record-role-fixture.ts:116-117`、`session-replay.ts:275-277` → 两进程同号即 `EADDRINUSE` **硬红**（不静默），但会 flake。

**门禁面外的固定端口（盲区）**：`checks/smoke/workspace-isolation.entry.ts:88` `instance('a', 3151)` / `instance('b', 3152)`；3083 族（`tools/channel/boot-run-body.sh:28`、`run-kickoff.ts:32`、`hitl-answer.ts:110`、`run-driver.ts:72`、`start-channel.ts:240`，全含 `DSH_RUN_PORT` → 被门禁豁免）；workflow 里 `nightly.yml:82` `--port 3109`、`:158` `DSH_RUN_PORT=3199`、`:161` `--port 3110`、`client-ui.yml:104` `--port 3109`。

**无 pid 取模**（全仓 `process.pid %` 只用于临时目录名）。最接近的同类是**名字哈希取模**：`checks/lib/channel/run-e2e.ts:54-58` `basePortOf(name) = 3200 + (h % 700)`；CLI 侧 `tools/channel/run-e2e.ts:108-113` 用 `listenersOn` 递增 20 次规避。两个问题：检查与使用之间仍是 TOCTOU；**fail-open**——`listenersOn` 在 lsof 缺席/报错时返回 `null`（`port-reclaim.ts:62`），而 `run-e2e.ts:110,113,201` 用 `?? []` 把它当「空闲」。实测：真实占用 45311 时 `listenersOn` 返回 `["25471"]`；lsof 不可用（`spawnSync` ENOENT）时走 `:62` 的 `return null` 分支 → 判为未占用。

### 3. `port-exclusive` 门禁对该类问题零检出

实现 `checks/verify/gates/f-repo.ts:356-393`（登记：`checks/verify/context.ts:48`、`verify.ts:55`）。**纯静态源码文本扫描，不是运行时探测**（无 listen / lsof / 子进程端口操作）。判据原文：

> 「tracked checks/、probes/ 与 tools/ 的 .ts/.sh 中，端口缺省声明（`port =` / `PORT=` 赋值行）同一端口号至多一个文件认领；取值引用 DSH_RUN_PORT … 的声明 … 豁免；注释行的用法示例 … 不是声明，不认领。防空语料：0 个声明被检查即红」

代码要点：`git ls-files checks probes tools`（`:365`，tracked-only）→ 只收 `.ts|.sh`（`:370`）→ 跳注释行（`:375`）→ 必须匹配 `/\bport\b\s*[:=]/i`（`:376`）→ 含 `DSH_RUN_PORT` 整行豁免（`:377`）→ 取行内**第一个** 4-5 位数字（`:378`）→ 计数 0 即红（`:387`）→ 同号被 **>1 个文件**认领即红（`:388-391`）。实测复现：`checked=16`，16 个端口全部单文件认领 → 门禁绿。

**盲区**：① 找不到 TOCTOU、找不到并行抢端口（不 bind、不探测）；② 覆盖面只有 `checks/ probes/ tools/` 的 `.ts|.sh`，`.github/`、`packages/`、`tests/`、`docs/`、`*.mjs/*.cjs/*.yml` 全在面外；③ 只认 `port =` 形态（`instance('a', 3151)`、`3200 + (h % 700)`、`--port 3109` 都不认）；④ 3083 族因 `DSH_RUN_PORT` 豁免零覆盖；⑤ **同文件内重复认领不判**（`:389` 先按文件去重再比 `files.length > 1`）；⑥ 只比同号跨文件，不判端口段语义重叠（3200–3899 vs 3101–3137）；⑦ 行内取第一个 4-5 位数字，同行多号会误认；⑧ 自测案例只有一条「跨文件同号」（`checks/lib/harness/gates-cases.ts:786-792`）。

### 4. 多 vitest 进程并行抢端口——不成立

`vitest.config.ts`：三个 project（`spec` `:63-77`、`checks` `:78-91`、`vendor` `:92-104`）全部 `pool: 'forks'`（`:64/:78/:92`）；本地 `maxWorkers: Math.min(availableParallelism(), 6)`（`:11`），CI 不设；**未设 `fileParallelism`** → 默认 true。`pnpm test` = `test:spec && test:checks`（串行）。

决定性证据：`tests/` 里 **0 处** `createServer` / `.listen(` / server 启动（grep 计数 = 0），且回归层机械禁网禁进程：`tests/checks/test-infra/layering.test.ts:61-63`（`node:child_process` / playwright / 密钥名）、`:78-86`（解析级 `spawn/exec/fetch`）、`:89-109`（import 闭包零禁物）；禁物集合 `checks/lib/test-infra/keyless-imports.ts:17-19` = `child_process, http, https, net, dgram` + `spawn/spawnSync/execSync/execFile/execFileSync/fork/fetch` → `port-reclaim.ts`（`node:net` + `spawnSync`）**根本进不了 tests 的 import 闭包**。真正起监听的 29 处调用点全在 `checks/` `probes/` `tools/`（smoke/probe 车道）。

### 5. 路径归一混用——成立 2 处

**(a) `checks/smoke/release.entry.ts:328 / 336-339`（realpath vs 词法 resolve 混用后做 `===`/`startsWith` 比较）**

```
328: const normRoot = realpathSync(ROOT)
336: try { resolvedTarget = realpathSync(full) } catch {
337:   resolvedTarget = resolve(dirname(full), readlinkSync(full))   ← 词法归一
339: if (resolvedTarget === normRoot || resolvedTarget.startsWith(normRoot + sep)) { … }
```

触发条件 = 悬空 symlink（realpath 抛）**且** ROOT 自身经 symlink（如 macOS `/var`→`/private/var`）→ 越界 symlink 可能**漏检**（假绿方向），不会假红。风险低。

**(b) `checks/lib/shared/path-hygiene.ts:64-87` `portableBundlePath` 相对/绝对两分支归一方式不一致（实测）**

相对分支用词法 `basename(resolve(bundleDir))`（`:73`）；绝对分支用 realpath `basename(realOrResolve(bundleDir))`（`:82,87`）。实测（bundleDir 为指向 `drt_x` 的 symlink `link-x`）：

```
relative via symlink : link-x/final/v1.md
absolute realpath    : drt_x/final/v1.md
absolute via symlink : drt_x/final/v1.md
```

同一文件得到两个不同「可移植标签」。下游把标签当判据比较/写盘：`checks/lib/shared/run-receipt.ts:295,395`、`checks/lib/shared/node-gate-session-gates.ts:167,695`（`target.test(label)`，正则 `^drt_<slug>/final…$` 见 `:126`）→ 相对 + symlink bundleDir 形态下会**失配假红**。既有测试只覆盖绝对 realpath 形态（`tests/run/gates/path-hygiene.spec.ts:78-90`）。风险中（是否真 flake 取决于 bundleDir 是否经 symlink）。

**两侧同归一（不成立）**：`checks/lib/shared/cli-entry.ts:13`（两侧 `realpathSync`，测试 `tests/checks/shared/cli-entry.test.ts:11-22`）、`checks/lib/harness/clean-room-policy.ts:12,16,38-42`（`realOrResolve` 两侧同）、`checks/lib/gates/run-source-node.ts:53-58`、`checks/lib/harness/port-reclaim.ts:70-72` `canonicalDir`、`packages/deep-research-pack/src/startup/settings.ts:161-171` `inside()`。

### 6. 零信号断言面——基本不成立

workflow 层 `continue-on-error` / `|| true` / `passWithNoTests` / `if: false` = **0 处**。`if: always()` 只出现在三个聚合 job（`ci.yml:172`、`client-ui.yml:121`、`nightly.yml:295`），下一步对 `failure|cancelled|skipped` 显式 `exit 1`（`ci.yml:176-180` 等）——**nightly 连 `skipped` 都判红**。step 级 `if` 只有两类良性（vendor cache 命中跳过构建、`if: failure()` 上传现场）。job 级 `if` 只有 `model-smoke.yml:32`（fork PR → skipped，非 success；同仓缺 key → preflight `exit 1` 硬失败；机械背书 `tests/checks/test-infra/model-workflow.test.ts:60-73`）。

`tests/` 内 `.skip/.only/.todo/skipIf` = **0 处**，且 `tests/checks/shared/test-lanes.test.ts:115-134` 把它们一律判红。唯一实测零信号入口是手敲 `vitest -t <不存在的名字>`（`83 skipped / 401 skipped / exit=0`），但 `pnpm test*` 脚本均不带 `-t`，且 `tools/test/run-silent.ts` 包装器把 `executed_tests=0` / `skipped>0` 判红（`checks/lib/test-infra/run-silent-core.ts:216-232`）→ 日常口无暴露。

仓内唯一实质 `|| true`：`checks/smoke/snapshot-replay.entry.ts:170`（lsof 预检 fail-open）→ lsof 缺席则继续用显式 3110 → boot `EADDRINUSE`，显式端口不重试（`boot-port.ts:31`）→ 抛错未被捕获 → 进程非 0（红）。**不伪装绿**，只是把「未跑」报成「红」。

平台面：10 个 job 全部 `runs-on: ubuntu-latest`，无 macOS / windows runner，无 Windows canary。3 处 `process.platform !== 'win32'` 门控断言（`tests/pack/defaults/defaults-command.spec.ts:227`、`tests/pack/startup/startup.spec.ts:170,184`）在 ubuntu CI 与 macOS 本机**都会跑**。darwin-only 能力探测（`checks/lib/shared/sandbox-capability.ts:17`、`tools/channel/start-channel.ts:23`）使**真沙箱行为在 CI 永不执行**（判据测试用注入 platform，非零信号）；`install-anchor` 的 win32 分支零覆盖（测试只注入 `platform: 'linux'`，`tests/pack/scripts/install-anchor.spec.ts:61-63,127-140`）——性质是「未覆盖」而非「跳过伪装绿」。

**未决问题：**

1. 4 处无兜底的 TOCTOU 是否真会 flake：`cockpit-locale.entry.ts` / `demo-showcase.ts` / `channel-start.e2e.ts` / `exploratory-session.ts` 各自的车道（dev-only？CI？）与并发场景决定严重度；`registry.json:25-27` 标 channel-start 为 dev-only。
2. `port-exclusive` 该不该升级为能检出 TOCTOU / 端口段重叠的门禁，还是接受它只是「跨文件同号」这一条判据、把 TOCTOU 归给 `boot-port.ts` 的兜底契约（注释已写明「窗口不可能靠预留消除，只能兜住」）。
3. 8 处无启动前预检的固定端口件，是否该统一走 `reclaimPort` / `listenersOn` 预检（成本与收益：预检本身也有 TOCTOU）。
4. `listenersOn` 的 fail-open（`port-reclaim.ts:62` 返回 `null` → `run-e2e.ts` 用 `?? []` 当空闲）是否该改 fail-closed。
5. `path-hygiene.ts` 的相对/绝对两分支归一不一致：bundleDir 经 symlink 在真实 run 形态里是否会出现（研究工作区是否允许 symlink 布局）？这决定是「修归一」还是「文档化禁止 symlink bundleDir」。

**下一步：** 已全量落地，见 [研发流程尾部治理 Note](../../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)。

## 已知与未决

- **历史 ADR 与否决边界核对：** 受影响合同页 [docs/testing.md](../../../docs/testing.md) · [docs/guides/probe-playbook.md](../../../docs/guides/probe-playbook.md) · [docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md) 已读；`checks/lib/shared/boot-port.ts:20-22` 的「窗口不可能靠预留消除，只能兜住」是仓内已有的设计判断，本卡在其外补全全部调用点兜底与 `listenersOn` fail-closed，不推翻原判据。

## 方案与取舍

① `port-reclaim.ts` `allocateEphemeralPort` 委托 `pickFreePort`；`cockpit-locale.entry.ts`、`exploratory-overlay.ts`/`exploratory-session.ts` 与 `tools/channel/demo-showcase.ts` 接入 `bootOnFreePort`；`workspace-isolation.entry.ts` 以逐行 `port:` 认领 `3151`/`3152` 进 `port-exclusive`；`checks/lib/channel/run-e2e.ts` 新增 `selectRunE2ePort` 将 `listenersOn === null` 改为 fail-closed。② `path-hygiene.ts` 新增 `canonicalPathBestEffort` 统一 `portableBundlePath` 相对/绝对 `realpath` 基名，`release.entry.ts` 悬空 symlink 改用同一规范化。

## 判据形状

更新 `port-reclaim.spec.ts`、`exploratory-overlay.spec.ts`、`run-e2e.spec.ts`、`path-hygiene.spec.ts` 并保持 `layering.test.ts` 零网络/子进程污染。

## 验收标准

4 支 spec + `layering.test.ts` 与 `verify --only=port-exclusive` 全绿。

## 关闭条件

已满足关闭条件：决定与单测证明归档至 [研发流程尾部治理 Note](../../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)，随卡结案。
