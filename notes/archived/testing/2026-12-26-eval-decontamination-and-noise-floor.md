# Agent Note: 行为探针去考场痕、自动化 Transcript 核真、`explain-the-number` 噪底、过触发负控与 `cap-01/02` 离线回归（E3.2 + E3.3 + E3.4a/b/d）

Status: implemented
Archived: 2026-12-30

> 现行合同落点：[docs/testing.md](../../../docs/testing.md) · [docs/guides/probe-playbook.md](../../../docs/guides/probe-playbook.md)（§5.1 / §5.2）

## Problem

源码级核查暴露 4 类行为评测可信度缺口：
1. `vendor/dsh` 直接把完整绝对 `cwd` 注入模型，且 `standard` preset 默认向上爬 `.git`，导致 8 支 `probes/behavior/*.ts` 的模型可见路径均暴露 `smoke`/`e2e`/`probe`，`discipline-probe` 与 `entry-chain-probe` 甚至把仓根 `ROOT` 当 `cwd`，`critic-calibration-probe` 把 `judge-pi-ai.overlay.yml` 写进模型 `cwd`；
2. 行为探针只用正则查回复文本，不核 `tool/call` 是否真加载了技能/读取了正本，也抓不到偷窥禁区；
3. `probe-runs.ts` 缺 `spread`/`noiseFloor`/`limiter` 与两比例差值置信区间（`2/3 → 3/3` 落入噪底易被误判为有效改进），且未强锁 `SKIP ≠ PASS`；
4. 缺少“不该触发时不乱触发”的轻负控、留一消融方法协议与 `cap-01/02` 无网离线回归。

## Decision

1. **中性沙箱 `os.tmpdir()`（[e2e-sandbox.ts](../../../checks/lib/harness/e2e-sandbox.ts)）**：新增可选 `neutralWorkspace?: boolean`（默认 `false` 保既有 `checks/smoke/*` 100% 兼容）与 `neutralWorkspaceBaseDir?: string`（默认 `realpathSync(tmpdir())`）。开启时 `workspace` 建在 `work-<8hex>`（物理脱离仓根 `.git` 树且全绝对路径零考场词），`owner.json` 记录 `workspaceDir`，`cleanup()` / 进程退出 / 构造期异常同步双清理 `dir` 与 `workspace`。
2. **自动化 Transcript 核真纯核（[transcript-audit.ts](../../../checks/lib/probes/transcript-audit.ts)）**：零 IO 解析 DSH V4 JSONL 的 `session.cwd`、`tool/call` 与配对 `tool/result`，强制 `mustRead` / `mustLoadSkills` 须 `hasResult && isError === false`，`forbiddenPaths` / `outsideCwdHits` / `forbiddenTools` 企图即红（覆盖 `.git/HEAD`、`../probes`、`glob(pattern)`、`grep(path)`、`apply_patch` 写外部、`bash git log` 与坏 JSON 参数字符串回退扫查）。
3. **8 支行为探针全面净化 + 3 条原地过触发负控**：全部 8 支 `probes/behavior/*.ts` 传 `neutralWorkspace: true` 且 `bootWeb` 固定使用 `cwd: ROOT`（保证 `tsx/esm` 解析稳定）；`discipline-probe` 脱离仓根改调原生 `skill` 工具、`entry-chain-probe` 脱离仓根改用 `os.tmpdir()` 只读最小文档投影、`critic-calibration-probe` 把 `judge-pi-ai.overlay.yml` 迁出模型 `cwd` 到 `sandbox.dir`；在 `defaults-probe`、`method-library-probe`、`rerun-triage-probe` 原地各补 1 条过触发负控，全部接入 `transcript-audit`。
4. **`explain-the-number` 噪底与留一消融协议（[eval-stats.ts](../../../checks/lib/probes/eval-stats.ts) / [probe-runs.ts](../../../checks/lib/probes/probe-runs.ts)）**：新增 `computeNoiseFloor(n, c)` 与闭式 Newcombe-Wilson 95% 两比例差值 CI `compareRatesWithNoiseFloor(base, cand)`（`2/3 → 3/3` 判 `INCONCLUSIVE`）；`runMultiTrialProbe` 纯增量输出 `spread`/`noiseFloor`/`limiter`/`errorCount`/`skipCount` 并强制 `SKIP ≠ PASS`；`docs/guides/probe-playbook.md` 落地 §5.1 汇报口径与 §5.2 留一消融 15 行操作协议。
5. **`cap-01/02` 离线回归与 `cap-01..10` 分诊（[agent-eval.spec.ts](../../../tests/run/probes/agent-eval.spec.ts) / [cases.json](../../../tests/fixtures/agent-eval/cases.json)）**：补齐 `cap-01`（搜索摘要 URL 未 `web_fetch`）与 `cap-02`（父域名 ≠ 深层 PDF URL）对 `evidence-audit-core.ts` 的 keyless V4 JSONL 回归（`execution`: `in_process=14, probe=2, headroom=8`），标注 `cap-04/05/07` 已有 Critic 校准孪生题，保留 `cap-06`/`cap-10` 永驻 `headroom` 不假 mock。

## Alternatives considered

- **保留 `runtime/smoke-workspace/e2e-...` 只改内层目录名**：被上游源码证伪——`vendor/dsh` 直接向模型注入完整绝对 `cwd` 且 `standard` preset 默认向上爬 `.git`，只有将模型可见工作区物理迁出仓根至 `os.tmpdir()/work-<8hex>` 才能彻底阻断考场路径泄露与 `.git` 爬升。
- **新建自动化消融脚本或额外过触发探针文件**：正则拆条脚本易碎且膨胀维护代码；过触发负控原地挂在既有 3 支探针内零新增端口与启动骨架（净增 <100 LOC），15 行方法协议足以借 `--runs 3 --json` + `compareRatesWithNoiseFloor` 完成审校。

## Consequences

- **Keyless 先红后绿**：`e2e-sandbox.test.ts`、`transcript-audit.spec.ts`、`eval-stats.spec.ts`（新 R2 反考场词守卫先红于旧 8 探针，净化后全绿）、`agent-eval.spec.ts`（`cap-01/02` 离线回归）、`e2e-sandbox-isolation.test.ts`、`navigability-contract.test.ts`、`probe-collateral-wiring.spec.ts` 全绿；`pnpm verify` 68/68、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`（0 clones）全绿。
- **真模型实跑**：5 支净化探针在真实 DeepSeek 模型下全部实跑 ALL PASS——`discipline-probe`（6/6 原生 `skill` 工具 + `transcript-audit`）、`entry-chain-probe`（只读文档投影 + `transcript-audit` 曾现场拦截一次跨目录 `bash/glob` 偷窥，收紧只读 cwd 提示后全绿）、`defaults-probe`（3 场景含口头禅负控 + 3× `transcript-audit`）、`method-library-probe`（含无关条目负控 + 2× `transcript-audit`）、`rerun-triage-probe`（含已验收事实提问负控 + 2× `transcript-audit`）。
- **向后兼容**：`checks/smoke/*.e2e.ts` 默认 `neutralWorkspace: false` 不变，`runtime-layout.test.ts` 与 `runtime-clean.ts` 零破坏，既有 `--baseline` JSON 字段 100% 保留。
