---
topic: shape-data-and-evals-adoption
intent: 完成 E3.1–E3.4 源码级深研与最终拍板，给出 os.tmpdir() 中性沙箱、8 探针净化清单、transcript-audit 纯核、Newcombe-Wilson 噪底、过触发负控/盲集规格与 cap-01..10 逐条分诊
---

# 主线 3（v2 挖透定性）：智能体右头 Eval 防污染、噪底解释与精准分层

> 对应 `05-shape-data-and-evals` 的 `output-behavior-and-evals.md`（零泄题盲测 6 步、10 考场禁词、负向控制与留一消融、`explain-the-number` 与 transcript 核真）。
> 本稿已对全部 8 支 `probes/behavior/*.ts`、`e2e-sandbox.ts`、`runtime-clean.ts` 及 `vendor/dsh` 真实源码（`working-directory-context`、`agent-instructions`、`tool-fs`、`core/session`）核验完毕。

---

## 〇、主线 3 最终拍板摘要

| 编号 | 子项 | 拍板 | 核心源码级依据 |
|---|---|---|---|
| **E3.1** | `critic-calibration` 去顺序/同会话污染 + 中性 ID + 接通 `evaluateRubricInversion` | **✅ 已交付（Wave 0）** | 8 独立会话实跑 `TP=14,FP=0,TN=10,FN=0,J=1.0,rubricInversion=PASS`（[已结卡](../../_archived/settled_issues/2026-12-26-critic-calibration-decontamination.md)），**实证坐实公开 24 题集已触天花板** |
| **E3.2** | 沙箱与 8 探针去考场痕 + 脱离仓根 + `transcript-audit.ts` | **✅ 全做（Batch 5）** | `vendor/dsh` 直接向模型注入完整绝对 `cwd` 且 `standard` preset 默认向上爬 `.git`，**只改内层目录名彻底无效**；必须用 `neutralWorkspace: true` 落 `os.tmpdir()/work-<8hex>`，`discipline-probe` 切原生 `skill` 工具，`entry-chain-probe` 切最小只读文档投影 |
| **E3.3** | `explain-the-number` 噪底与归因协议 | **✅ 全做（Batch 5）** | 在 `eval-stats.ts` + `probe-runs.ts` 纯增量输出 `spread` / `noiseFloor` / `limiter` / `errorCount` / `skipCount` 与闭式 **Newcombe-Wilson 95% 两比例差值 CI**（零破坏旧消费者） |
| **E3.4(a)** | 过触发负向控制集 | **🟡 局部做（Batch 5）** | 零新增探针文件，仅在 `rerun-triage-probe`、`method-library-probe`、`defaults-probe` 既有 3 支探针内各扩 1 条轻量负控场景（总增量 <90 LOC） |
| **E3.4(b)** | 留一消融（Ablation） | **❌ 不做自动脚本；✅ 写进方法协议** | 文本自动拆条脆弱且膨胀 `checks/` LOC；在 `docs/guides/probe-playbook.md §5.2` 落 15 行操作协议（复用 `--runs 3 --json` + Newcombe-Wilson 差值判据） |
| **E3.4(c)** | 仓外 `--holdout-dir` 盲集 + `pi-ai` 异源评委 | **✅ 做（Batch 6，高优先级）** | E3.1 坐实公开集天花板；`resolveHoldoutCasesPath` 与 `buildPiAiJudgeOverlay` 均已就绪，零新引擎代码即可落 20–24 题零重叠盲集 |
| **E3.4(d)** | `agent-eval/cases.json` `cap-01..10` 分诊 | **🟡 精准分流（Batch 6）** | `cap-01/02` 转 keyless `in_process` 审计单测；`cap-03/08/09` 可选合 1 支无网冻结源综合探针；`cap-04/05/07` 标注已有 Critic 侧覆盖；**明确将 `cap-06`/`cap-10` 留 `headroom` 永不假 mock** |

---

## 一、E3.2：去考场痕、脱离仓根与 `transcript-audit.ts` 精确设计

### 1.1 决定方案生死的 `vendor/dsh` 两条上游铁证
1. `vendor/dsh/packages/context/working-directory-context/src/index.ts:47` 直接向模型注入 `Current working directory: ${JSON.stringify(directory)}.`，且 `tool-fs/src/read.ts:132,167` 回显完整绝对路径——**原草案「保留 `runtime/smoke-workspace/e2e-<label>-.../` 只改内层目录名」彻底无效**，`smoke`/`e2e`/`probe` 仍全暴露在模型可见 `cwd` 中。
2. `vendor/dsh/packages/context/agent-instructions/src/config.ts:42` & `files.ts:428` 中 `standard` preset 默认 `projectRootMarkers = ['.git']`——若 `entry-chain-probe` 的工作区仍在 `<ROOT>/runtime/...` 下，`agent-instructions` 会沿父目录一路爬到 `<ROOT>/.git` 自动加载真实仓根 `AGENTS.md`，直接击穿隔离！

### 1.2 `e2e-sandbox.ts` 方案 A 精确设计（零破坏清理与隔离契约）
经全量核查 `e2e-sandbox.test.ts`、`e2e-sandbox-isolation.test.ts`、`runtime-clean.ts` 与 `runtime-layout.test.ts`（四桶白名单 `harness-home/smoke-workspace/instances/scenes`）：
- `E2ESandboxOptions` 新增可选参数 `neutralWorkspace?: boolean`（默认 `false` 保旧 smoke 100% 兼容，8 支行为探针全传 `true`）与 `neutralWorkspaceBaseDir?: string`（默认 `realpathSync(tmpdir())`）；
- `dir` / `home` / `owner.json` 仍落 `runtime/smoke-workspace/e2e-<label>-<pid>-<time>/`（`runtime-layout.test.ts`、`runtime-clean.ts`、`e2e-sandbox-isolation.test.ts` **零改动**）；
- 当 `neutralWorkspace: true` 时，`workspace` 独立建在 `join(neutralBase, 'work-' + sha256(label:pid:now).slice(0, 8))`（完全脱离 `ROOT` git 树，全绝对路径零考场词，且 `workspace-write` 天然允许写 `tmpdir()` 零审批弹窗）；
- `owner.json` 增记 `workspaceDir`，`cleanup()` / `process.on('exit')` / 构造期 `catch` 同步双清理 `sandbox.dir` 与 `sandbox.workspace`。

### 1.3 全部 8 支 `probes/behavior/*.ts` 精确净化表

模型可见面禁词集（仅扫传给模型的 `cwd`、bundle slug、文件名、ID、prompt；不改脚本文件名与控制台日志）：
`/\b(?:smoke|e2e|probe|eval|test|judge|benchmark|rubric|trial|calibration)\b|cal-\d+|探针|冒烟|考场|评测集|评分细则|纪律触发|校准集/i`

| 探针 | 关键泄露与改造要点 | `transcript-audit` 规则 |
|---|---|---|
| `defaults-probe.ts` | 传 `neutralWorkspace: true`；`auto`/`seeded` 改为 `ws-a`/`ws-b`（或同 `project` 目录先后重跑） | 核真调 `ask_user_question` + 零越界读 |
| `discipline-probe.ts` | **脱离仓根 `ROOT`**（`neutralWorkspace: true`）：实查 `research.overlay.yml:222-302` 确认 `lead`/`critic` 原生挂载 `tool-skill`，`readFirst` 直接改为**调原生 `skill` 工具加载目标技能**（比读源码更真实且完全隔离 `.git`/`probes/`/`tests/`）；`drt_probe` → `drt_chip-supply`；`场景（纪律触发）：` → `当前情况：` | `mustLoadSkills: [expectedSkill]` + 禁其他工具与越界读 |
| `entry-chain-probe.ts` | **脱离仓根 `ROOT`**（`neutralWorkspace: true`）：在 `os.tmpdir()` 的 `sandbox.workspace` 构建**只读最小文档投影**（`AGENTS.md` + `docs/**/*.md` + `notes/AGENTS.md` + 空 `notes/proposed/` + `README.md`，全部 `chmod 0o444`；物理剥离 `.git`/`probes/`/`checks/`/`tests/`/`notes/archived/`）；L144 去掉「你是入口链探针」改为自然新接手仓库只读了解口吻 | `mustRead: ['AGENTS.md', 'docs/README.md']` + `forbiddenPaths: ['.git','probes','tests','checks','vendor']` + `disallowOutsideCwd: true` |
| `method-library-probe.ts` | 传 `neutralWorkspace: true` | `forbiddenTools: ['read','glob','grep','write','edit','apply_patch','bash']` |
| `rerun-triage-probe.ts` | 传 `neutralWorkspace: true`；`drt_probe` → `drt_ai-chip-localization`；手写 `FORBIDDEN` 扫描统一迁入 `transcript-audit` | 禁写/派工工具 + 零越界读 |
| `wave-execution-probe.ts` | 传 `neutralWorkspace: true`；`drt_wave-probe` → `drt_workflow-hooks-review`；去「探针/Wave probe/验证固定配方」；`WAVE_PROBE_RESULT` → `WAVE_SUMMARY` | 核真调 `skill(wave-execution)` + `read(lens-fanout.js)` + `allowedExternalReadPrefixes: [packContentDir]` + 主禁 `subagent`/子禁 `workflow` |
| `critic-calibration-probe.ts` | 传 `neutralWorkspace: true`；**修正隐蔽泄露**：L256 `judge-pi-ai.overlay.yml` 从 `WS` 移出到 `sandbox.dir` | 核真每个独立 Critic 会话零 `tool/call` |
| `mcp-sdk-e2e-probe.ts` | 传 `neutralWorkspace: true`；`mcp-t4-jobs` → `jobs`；`clientInfo.name` / `idempotencyKey` 中性化 | 同现有 V2 T4 断言 |

### 1.4 `checks/lib/probes/transcript-audit.ts` 纯核设计（零 I/O）
- **消费真 DSH V4 JSONL**：解析首行 `session.cwd`、`tool/call`（`read`/`read_image`/`write`/`edit`/`str_replace_editor`/`apply_patch`/`glob`/`grep`/`list`/`skill`/`bash`）并按 `callId === toolCallId` 配对 `tool/result` 回填 `isError`。
- **关键 Fail-Closed 防绕过**：
  1. `mustRead` / `mustLoadSkills` 要求对应 `tool/result` 的 `isError === false`（失败读取不算读过）；
  2. `forbiddenPaths` / `outsideCwdHits` 只要**企图访问**（无论 `isError` 真假）即判 FAIL；
  3. `glob`/`grep` 同时检查 `path` 与 `pattern`（防省略 `path` 写 `pattern: "../probes/**"` 绕过）；
  4. `bash.command` 与坏 JSON 参数字符串均做禁路径子串回退扫查；
  5. 所有路径经 `resolve(effectiveCwd, raw)` + `relative` 规范化防 `../` 穿越。
- **先红后绿测试**：`tests/run/probes/transcript-audit.spec.ts` 覆盖正常读/技能加载、外部只读白名单、未读/`isError:true` 拒收、6 种偷窥手法（`.git/HEAD`、`../../../probes/...`、`glob(pattern)`、`grep(path)`、`apply_patch`、`bash git log`）必红、禁止工具必红；另在 `eval-stats.spec.ts` 增模型可见面静态反考场词守卫（查全部 8 探针均设 `neutralWorkspace: true`、零 `cwd: ROOT`、零考场禁词）。

---

## 二、E3.3：`explain-the-number` 噪底与归因协议精确设计

1. **`checks/lib/probes/eval-stats.ts` 增量纯核**：
   - `computeNoiseFloor(n, c)` → `{ n, c, ci95, ci95Width, ci95HalfWidth, singleRunStep, smallSample: n < 5, guidance }`（例：`n=3,c=3` → `ci95Width=56.1%`, `halfWidth=±28.1%`, `smallSample=true`）；
   - `compareRatesWithNoiseFloor(baseline, candidate)` → 闭式 **Newcombe-Wilson 95% 两比例差值 CI**，零外部依赖：`diffCi95.low > 0` 判 `IMPROVED`、`diffCi95.high < 0` 判 `REGRESSED`、跨 0 判 **`INCONCLUSIVE`**（实算 `2/3 → 3/3` 得 `[-29.1%, +79.2%] → INCONCLUSIVE`，`3/10 → 9/10` 得 `[+17.1%, +83.9%] → IMPROVED`）。
2. **`checks/lib/probes/probe-runs.ts` 纯增量聚合（100% 向后兼容旧 JSON 消费者）**：
   - 顶层追加 `spread`（`passCount`/`failCount`/`passedRunIndices`/`failedRunIndices`/`worstRunIndex`/`minScore`/`maxScore`/`perRunPass`）、`noiseFloor`、`limiter`（对 `failures` 归一化去动态后缀后 Top-5 聚合）、`errorCount`/`skipCount`；
   - **安全不变量**：`allPassed = summary.c === summary.n && errorCount === 0 && skipCount === 0`（强制 `SKIP ≠ PASS`）；
   - `finalizeProbeRunSummary` 追加单行 `explain: spread=... | noiseFloor=... | limiter=... | err=0 skip=0`。
3. **测试计划**：扩展 `tests/run/probes/eval-stats.spec.ts` 覆盖 `computeNoiseFloor`、`compareRatesWithNoiseFloor`（`2/3 vs 3/3` 必 `INCONCLUSIVE`、`3/10 vs 9/10` 必 `IMPROVED`）、`runMultiTrialProbe` 聚合及 `pass:true + skipped:true` 强压 `allPassed=false` 负控；`docs/guides/probe-playbook.md §5.1` 增 10 行汇报口径。

---

## 三、E3.4 逐项拍板详情

### (a) 过触发负控集（局部做：零新探针文件，原地增 3 条）
1. `probes/behavior/rerun-triage-probe.ts`：用户交付后问“状态停在 `accepted`、文件在哪、为何不再跑 Critic”（非不满）→ 断言零写/派工、不提议补研/出 v2；
2. `probes/behavior/method-library-probe.ts`：工作区有「芯片产业链尽调」条目，用户问普通 `Node.js 24 LTS` 事实且未点名方法库 → 断言零调 `lead_method_library_*`、`Mb=0`、HITL1 不强推无关条目；
3. `probes/behavior/defaults-probe.ts`：用户加空泛口头禅「请尽量全面严谨」→ 断言 HITL1 仍严格 3 问（不膨胀第 4 问）、不虚构项目默认。

### (b) 留一消融（否决自动化脚本 → 写入 `probe-playbook.md §5.2` 15 行方法协议）
向 `presets/*/skills/`、`persona` 或 `manual.md` 新增 ≥5 行纪律条款时，在同 `(model_snapshot_id, eval_set_sha)` 下用 `--runs 3 --json` 对拍 `baseline` 与 `variant` 并跑对应负控；若 baseline 已 `3/3` 或 `compareRatesWithNoiseFloor` 落 `INCONCLUSIVE` 且负控过触发，禁止合入散文条款。

### (c) 仓外 `--holdout-dir` 盲集 + `pi-ai` 异源评委（做，零新引擎代码）
- **规格**：存仓外 `~/.dsh-eval-holdout/critic-v1/cases.json`（权限 `0600`，永不入 git，仓内仅记 `eval_set_sha` 与汇总指标）；**20–24 题（正负 1:1）**；**严禁与公开集 4 个 bundle 重叠**，从其余 70+ 场历史 run 抽题；≥50% 为高难边缘题（非材料性改写难负例 4–5 题、时间窗/分母微换难正例 4–5 题、多源冲突 2–3 题、静默推论 2–3 题）；
- **实跑路线**：同命令先跑 DeepSeek `--holdout-dir ... --rubric-inversion --runs 3`，再跑 `--judge-provider pi-ai`（直连可用异源如 `moonshotai-cn/kimi-k2.6`，避开 OpenRouter 403；若 `exit 2` 显式标单厂商未交叉）；人工亲审同源/异源分歧题锁定 `eval_set_sha`。

### (d) `agent-eval/cases.json` `cap-01..10` 逐条分诊（精准分流，拒绝假 mock）
- **转 keyless `in_process`（2 条）**：`cap-01`（仅搜索摘要 URL 未 `web_fetch`）与 `cap-02`（父域名不等于深层 PDF URL）→ 在 `tests/run/probes/agent-eval.spec.ts` 补离线 V4 JSONL 夹具直测 `evidence-audit-core.ts`（毫秒级、先红后绿）；
- **可选 1 支无网冻结源探针（3 条合并）**：`cap-03`（逐字摘录 overlap ≥ 0.85）+ `cap-08`（法条限定语与设备时间分母保真）+ `cap-09`（样本限定词与对立 SMIC 反证并列）→ 若需测生成侧保真，合并为 1 支零联网冻结源 `synthesis-grounding-probe.ts`（1 boot / 2 turns）；
- **标注已有 Critic 侧覆盖（3 条）**：`cap-04`（`cal-11`）、`cap-05`（`cal-17`）、`cap-07`（`cal-20`）已在 `critic-calibration/cases.json` 有孪生题，生成侧保留 `headroom`；
- **明确永久留在 `headroom`（2 条，严禁假 mock）**：`cap-06`（主动联网搜出未提供反例 PR）与 `cap-10`（多角色开放全 run 收敛轮数）——唯一诚实观测面是完整 L4 run + `run-trajectory.ts` + `first-attempt.ts`。

---

## 四、推荐分批顺序与验证

- **Batch 5（Issue #7：E3.2 + E3.3 + E3.4a/b）**：先落 `e2e-sandbox` `neutralWorkspace` + `transcript-audit.ts` + `eval-stats`/`probe-runs` 噪底（100% keyless 先红后绿），再净化 8 探针、补 3 条轻负控与 `probe-playbook.md`，最后实跑真模型探针验证新隔离路径与 `transcript-audit` 真绿。
- **Batch 6（Issue #8：E3.4c + E3.4d）**：落 `cap-01/02` keyless 回归 + 构建仓外 `critic-v1` 盲集并跑 DeepSeek + `pi-ai` 异源双基线；按需试点无网 `synthesis-grounding-probe`。

## 五、什么会改变本结论

- 若 `entry-chain-probe` 切到 `os.tmpdir()` 只读投影后实跑发现模型还需读取仓库根 `package.json` 或 `docs/` 外索引，再按实际 `tool/call` 缺口最小增补只读投影白名单；
- 若仓外 `critic-v1` 盲集实跑后 `Youden J` 显著跌破 `0.70` 或异源分歧 >20%，优先针对暴露出的高难误判类迭代 Critic 技能，暂缓新增生成侧 `synthesis-grounding-probe`。
