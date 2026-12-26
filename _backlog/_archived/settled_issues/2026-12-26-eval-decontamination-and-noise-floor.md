---
status: 已结
opened: 2026-12-26
---

# 推敲：[5/7] 行为探针全面去考场痕、自动化 Transcript 核真、`explain-the-number` 噪底、过触发负控与 `cap-01/02` 离线回归（E3.2 + E3.3 + E3.4a/b/d）

> 立卡：2026-12-26 ｜ 状态：已结（2026-12-26 已落地并经 5 支真模型实跑与全量门禁验绿） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/testing/2026-12-26-eval-decontamination-and-noise-floor.md)（业务验收 owner：用户）

**问题与期望结果：** 源码深研暴露 4 类 Eval 可信度缺陷：① `vendor/dsh` 直接把完整绝对 `cwd` 注入模型，且 `standard` preset 默认向上爬 `.git`，导致 8 支 `probes/behavior/*.ts` 的模型可见路径全部暴露 `smoke`/`e2e`/`probe`，`discipline-probe`/`entry-chain-probe` 甚至把仓根 `ROOT` 当 `cwd`，`critic-calibration-probe` 把 `judge-pi-ai.overlay.yml` 写进模型 `cwd`；② 探针只正则查回复文本，不核 `tool/call` 是否真读了技能/文档或偷看禁区；③ `probe-runs.ts` 缺 `spread`/`noiseFloor`/`limiter` 与两比例差值置信区间（如 `2/3→3/3` 落在噪底内易被误判为有效改进）；④ 缺“不该触发时不乱触发”的轻负控、留一消融方法协议与 `cap-01/02` 无网离线回归。期望一次性修清全部 4 类缺陷，且零破坏 `runtime-clean.ts`/`e2e-sandbox-isolation`/`runtime-layout` 契约。
**当前情况：** `vendor/dsh` 注入机制、8 探针逐行改写清单、Newcombe-Wilson 闭式公式与 `cap-01..10` 逐条分诊已全部定性，见 [eval-anti-contamination.md](../../research/shape-data-and-evals-adoption/2026-12-26-eval-anti-contamination.md)（研究题：[shape-data-and-evals-adoption](../../research/shape-data-and-evals-adoption/README.md)）。
**未决问题：** 无。
**下一步：** 执行序 **5/7**（独立于 Batch 1–4，可在 Batch 4 之后立即推进）→ 先落 keyless 纯核与沙箱，再净化 8 探针并做真模型抽验。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - `docs/testing.md §2.4–§2.5`、`docs/contracts/runtime-layout.md`（四桶白名单不变）；
  - 本轮研究明确否决自动化消融脚本（改写 15 行方法协议入 `probe-playbook.md`）、否决新建额外过触发探针文件（原地挂进 3 支既有探针），并明确 `cap-06`/`cap-10` 永久留在 `headroom` 绝不假 mock；
  - 仓外 `~/.dsh-eval-holdout/critic-v1` 盲集构建 + `pi-ai` 异源实跑（E3.4c）属本机私有资产运营动作，不混入本仓代码卡。
- **排除项：** 不改 `checks/smoke/*.e2e.ts` 默认 `neutralWorkspace: false` 行为（向后兼容）；不新建 `probes/behavior/` 新文件（保持 8 支不变）。

## 方案与取舍

1. **中性沙箱 `os.tmpdir()`（`checks/lib/harness/e2e-sandbox.ts`）**：增可选 `neutralWorkspace?: boolean`（默认 `false`）与 `neutralWorkspaceBaseDir?: string`（默认 `realpathSync(tmpdir())`）；开启时 `workspace` 建在 `work-<8hex>`（物理脱离 `ROOT` `.git` 树，全绝对路径零考场词），`owner.json` 记 `workspaceDir`，`cleanup()` / 退出 / 构造失败双清理 `dir` 与 `workspace`。
2. **纯核 `checks/lib/probes/transcript-audit.ts`（零 I/O）**：解析 DSH V4 JSONL 的 `session.cwd`、`tool/call`（含 `read`/`write`/`edit`/`apply_patch`/`glob`/`grep`/`skill`/`bash`）并配对 `tool/result` 回填 `isError`；核真 `mustRead`/`mustLoadSkills`（必 `!isError`）、`forbiddenPaths`/`outsideCwdHits`（企图即 FAIL，`glob`/`grep` 同时检 `path` 与 `pattern`）、`forbiddenTools`。
3. **`explain-the-number` 噪底纯核（`eval-stats.ts` + `probe-runs.ts`）**：新增 `computeNoiseFloor(n, c)` 与闭式 Newcombe-Wilson 95% 两比例差值 CI `compareRatesWithNoiseFloor(base, cand)`；`runMultiTrialProbe` 纯增量输出 `spread`、`noiseFloor`、`limiter`、`errorCount`、`skipCount`（强不变量 `allPassed` 要求 `errorCount===0 && skipCount===0`）与 `explain:` 行。
4. **8 支行为探针净化 + 3 条原地过触发负控 + 消融协议 + `cap-01/02`**：
   - 8 支探针全传 `neutralWorkspace: true`，按研究表逐行清考场词；`critic-calibration-probe.ts:256` 把 `judge-pi-ai.overlay.yml` 移到 `sandbox.dir`；`discipline-probe.ts` 脱离 `ROOT` 改为调原生 `skill` 工具；`entry-chain-probe.ts` 脱离 `ROOT` 改用 `os.tmpdir()` 只读最小文档投影（`AGENTS.md` + `docs/**/*.md` + `notes/AGENTS.md` + 空 `notes/proposed/` + `README.md`）；全部接入 `transcript-audit.ts`；
   - 在 `rerun-triage-probe`、`method-library-probe`、`defaults-probe` 内各补 1 条轻量过触发负控场景；
   - `docs/guides/probe-playbook.md` 增 §5.1 `explain-the-number` 口径与 §5.2 留一消融 15 行操作协议；
   - `tests/run/probes/agent-eval.spec.ts` 补 `cap-01`（未抓摘要 URL）与 `cap-02`（父域名 ≠ 深层 PDF URL）对 `evidence-audit-core.ts` 的 keyless 离线回归，并在 `tests/fixtures/agent-eval/cases.json` 同步标注 `cap-01/02` 执行面与 `cap-04/05/07` Critic 侧关联。

## 判据形状

- 权威事实：`e2e-sandbox.ts` 路径生成器、`transcript-audit.ts`、`eval-stats.ts` Newcombe-Wilson 比较核与 `evidence-audit-core.ts`。
- 读取方：8 支 `probes/behavior/*.ts`、`tests/run/probes/{transcript-audit,eval-stats,agent-eval}.spec.ts`、`tests/checks/harness/e2e-sandbox.test.ts`。
- 坏输入：6 种偷窥禁区手法（`.git`/`../probes`/`glob(pattern)`/`grep`/`apply_patch`/`bash git log`）与未读/`isError:true` 必红；8 探针模型可见面命中考场禁词或 `cwd: ROOT` 静态守卫必红；`2/3 → 3/3` 必判 `INCONCLUSIVE`；`pass:true + skipped:true` 必压 `allPassed=false`；未抓 URL 与域级错配在 `evidence-audit-core` 必报红。
- 旧形态：`e2e-sandbox` 默认行为与既有 `--baseline` JSON 字段 100% 向下兼容。
- 反证：`e2e-sandbox.test.ts`、`transcript-audit.spec.ts`、`eval-stats.spec.ts`、`agent-eval.spec.ts` + 真模型实跑抽验。

## 验收标准

1. 先红后绿 keyless 套件全绿：`e2e-sandbox.test.ts`（`neutralWorkspace` 双清理与无考场词）、`transcript-audit.spec.ts`（正例 + 未读 + 6 种偷窥 + 禁工具负控）、`eval-stats.spec.ts`（Newcombe-Wilson 噪底 + `spread`/`limiter`/`skip` 负控 + 8 探针反考场词静态守卫）、`agent-eval.spec.ts`（`cap-01/02` 离线审计回归）、`e2e-sandbox-isolation.test.ts` 与 `runtime-layout.test.ts`。
2. `pnpm verify`、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup` 全绿。
3. 真模型实跑验证新隔离路径与 `transcript-audit` 真绿：跑通 `discipline-probe`、`entry-chain-probe`、`defaults-probe`、`rerun-triage-probe`、`method-library-probe`（本地凭据在场）。

## 关闭条件

上述验收标准全部满足，同变更落 `notes/implemented/testing/2026-12-26-eval-decontamination-and-noise-floor.md` 并原地挂链至 `docs/testing.md`，归档本卡并更新研究题 `产出的卡`。
