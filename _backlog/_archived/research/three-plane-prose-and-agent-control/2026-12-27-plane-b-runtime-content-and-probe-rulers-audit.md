---
topic: 本仓 Plane B 运行态智能体内容面、硬守卫冲突与行为探针尺子全量审计
intent: 逐项核对 5 角色 preset、2 worker、T0 手册、15 份运行态技能与 src/guards 的软硬边界，以及 8 支行为探针与评测统计核的确定性尺子缺陷
---

# Plane B 运行态智能体内容面、硬守卫冲突与行为探针尺子全量审计

> 性质：研究原料（100% 只读实测，数据已并入独立红队 B 证伪与二次抽核）。
> 架构差异：兄弟仓 `ai_dsh_assitant` 的评测器是集中式 YAML（`checks/eval/` 37 题）；本仓是 **5 个角色 preset + 2 个 worker + T0 手册 + 15 份运行态技能 + `src/guards/` 单调守卫 + 8 支独立 `probes/behavior/*.ts` 探针 + 5 角色 keyless `snapshots/replay/`**。

## 一、运行态体量与截断崖盘点

全量统计 `presets/` + `workers/` + `content/` + `cordis.patch.yml` 共 51 文件 / 259,035 B：

| 资产面 | 实测大小 | 预算上限（`content-budget.ts`） | 风险判断 |
|---|---|---|---|
| T0 `content/manual.md` | 8,536 chars / 13,863 B / 2,138 estTok | 触发 10,000 / 硬顶 12,288 chars / 18,000 B | 正常（`content-shape` 告警阈 9,000） |
| `lead` persona | 2,519 chars / 4,189 B / 634 estTok | 3,200 / 5,500 B / 850 tok | 健康 |
| `scout` / `analyst` / `critic` / `method-editor` persona | 1,059 / 797 / 835 / 933 chars | 1,400 / 1,600 / 1,500 / 1,500 | 健康 |
| `research-worker` / `research-wave` persona | 279 / 279 chars | 1,200 chars（且手册裁剪 ≥30%） | 健康 |
| **`lead/skills/research-planning/SKILL.md`** | **7,889 cp（96.3%）** | **8,192 cp**（pruner 截断崖） | **高危：仅余 303 cp，且 0 份 `references/`** |
| **`lead/skills/question-patterns/SKILL.md`** | **7,887 cp（96.3%）** | **8,192 cp** | **高危：仅余 305 cp，正文含 ~550 cp 历史种子来源** |
| **`lead/skills/research-brief/SKILL.md`** | **7,773 cp（94.9%）** | **8,192 cp** | 高危但被 `research-brief-contract.spec.ts` 与 `method-presets.ts` 解析锁死表结构，**不动表** |
| `critic/skills/adversarial-review/SKILL.md` | 6,958 cp（84.9%） | 8,192 cp | 中偏高 |
| `lead/skills/team-assembly/SKILL.md` | 6,547 cp（79.9%） | 8,192 cp | 中等 |

## 二、软硬重叠辨析与 4 处真实 Prompt-vs-Guard 冲突

### 2.1 必须保留的 Tool Honesty（禁止当冗余删）
`lead.patch.yml` 提醒禁裸写 `method-library.md` 改调 `lead_method_library_*`、`critic.patch.yml` 提醒禁裸写 `review/readiness.json` 改调 `review_submit_readiness`、`src/guards/index.ts:587` 等单调守卫虽会硬拒，但**物理拦截只阻止执行成功，不阻止模型口头谎称完成或浪费回合撞墙**，因此继续保留提示。

### 2.2 `core.patch.yml` vs `cordis.patch.yml` 装配核查
- `research-tools`、`review-readiness-tool`、`lead-method-library-tool` 挂载于 `presets/lead.patch.yml` 与 `presets/critic.patch.yml`（而非 `cordis.patch.yml`），`research-guards` 在 `core.patch.yml:58`，故 headless SDK（`mcp/src/bootstrap.ts`）正常挂载全部窄工具与守卫。
- **小隐患记录**：`core.patch.yml` 注册 `research-fetch-fallback` 却未覆写 `- id: web`，依赖 `mcp/src/bootstrap.ts` 注入；独立使用 `core.patch.yml` 且漏配 `- id: web` 的调用方会静默走默认 `http`。

### 2.3 实锤的 4 处运行态矛盾与过期指引

1. **ACTIVE PROMPT-VS-GUARD 死胡同（`research-worker.patch.yml:19,30` 与 `research-wave.patch.yml:27`）**：
   - `packages/deep-research-pack/workers/research-worker.patch.yml:19` 指示 worker 加载 `evidence-extraction / lead-mapping / adversarial-review 之一`，并在 `:30` 挂载 `presets/critic/skills`（`workers/research-wave.patch.yml:27` 亦挂载 `presets/critic/skills`，尽管其 persona 明确禁止写 `final/review`）。
   - 然而 `src/guards/policy.ts:346`（BUG-857）已改为 `isCriticRole` 仅认 `preset === 'critic'`，且 `review_submit_readiness` 仅挂 `presets/critic.patch.yml:62`；`lead.patch.yml:25` 与 `team-assembly/SKILL.md:24` 也已将 `claim-verdict` 与报告级审查均派给 `agent_preset: "critic"`。若 Lead 把 `adversarial-review` 派给 `research-worker`，写 `review.md` 必遭 `ARTIFACT_OWNER_FORBIDDEN` 硬拒（`src/guards/index.ts:621`）且无 `review_submit_readiness` 可调。
   - **测试硬锁联动**：`tests/pack/contract/workers.spec.ts:69-71` 当前仍断言 `research-worker` 必须挂载全部 3 个非 lead 角色技能目录（含 `critic`）。S4 须同步更新 `research-worker.patch.yml:19,30`、`research-wave.patch.yml:27` 及 `tests/pack/contract/workers.spec.ts:69-71`（收窄为 `['scout', 'analyst']` 并附 BUG-857 理由）。
2. **`review.md` 终局块三方自相矛盾**：
   - `packages/deep-research-pack/content/manual.md:84`：`review.md` **末尾固定** `## readiness（终局）: PASS|FAIL`；
   - `manual.md:34` 与 `content/generic/state-and-recovery.md:27`：**最新在上**，且明确写“**末尾/历史轮的 PASS 不算**”；
   - `packages/deep-research-pack/src/lib/review/review-readiness.ts:238-250`：无轮次标签时取 `unlabeled.at(-1)`（最靠后者），全带轮次标签时取最大轮次且同轮取末位。
3. **窄工具指引缺口与文件内分裂**：
   - `manual.md:84-85` 未提 `review_submit_readiness`；`manual.md:37-38` 与 `presets/lead/skills/team-assembly/SKILL.md:22` 仍写 Lead 直写 `review/verdicts-r<N>.json` 未提 `review_record_verdicts`；
   - `manual.md:40-44,86-88`、`synthesis/SKILL.md:57`、`reader-final/SKILL.md:14` 仍写手动复制 `final/readable-vN.md` 未指 `bundle_freeze_delivery`（而同一份 `synthesis/SKILL.md:42` 与 `reader-final/SKILL.md:107` 已写窄工具，文件内前后分裂）；
   - `presets/lead.patch.yml:29` 写“派报告级 Critic 写 `review.md` 与 `review/readiness.json`”，易诱导 Lead 派工时教 Critic 裸写触发 `READINESS_BARE_WRITE`。
4. **方法库字段数漂移**：`manual.md:63` 与 `method-editor.patch.yml:12,20` 仍写“四字段”，而 `method-interview/SKILL.md` 与 `method-library-guide.md` 已升为 **6 字段**。

*(注：修改 `manual.md` / `presets/*.patch.yml` / `SKILL.md` 必联动 4 处检查：`render-overlay` 重渲染、`record-skill-golden --update`、`snapshot-replay.entry.ts --refresh-sidecars --why <载体>` 及 `presets.spec.ts`/`content-coverage.spec.ts`/`method-presets-contract.spec.ts` 正则断言。前 3 项刷新操作**全程 100% keyless**（`snapshot-replay.entry.ts:9,563` 只刷新 persona/工具表侧车，fixture 不动）；仅在额外运行真模型行为探针 C1/C2 时才需 `DEEPSEEK_API_KEY`。)*

## 三、10 处确定性行为探针与评测尺子缺陷（全部源码实锤）

| # | 缺陷与精确位置 | 失效后果 |
|---|---|---|
| 1 | 6 支 pack 行为探针（`critic-calibration`、`defaults`、`discipline`、`method-library`、`rerun-triage`、`wave-execution`）直boot `tools/record/research.overlay.yml` 零新鲜度校验 | 改 `presets/*.patch.yml` / `workers/` / `cordis.patch.yml` 后忘记 `render-overlay.ts`，**静默评测旧 persona/旧配置** |
| 2 | `checks/lib/probes/probe-runs.ts:53-79` `resolvePackGitSha` 只读 `.git/HEAD` | 脏工作树 A/B 消融产出完全相同 `pack_git_sha`；且因 `eval-stats.spec.ts` 导入受 `layering.test.ts` 禁 `node:child_process` 把守，**不可用 `git status` 子进程修**，须纯 fs 内容指纹（复用 `sourceFingerprint`） |
| 3 | `probes/behavior/method-library-probe.ts:210` `forbiddenTools` 写了**不存在的幻影工具名** `lead_method_library_write` / `lead_method_library_delete` | `src/method-library-tool.ts:512,554,578` 真名为 `lead_method_library_save` / `set_default` / `remove`，过触发核真对真实窄工具**静默 fail-open** |
| 4 | `probes/behavior/rerun-triage-probe.ts:209` 禁已退役 `spawn_teammate` 却漏现行窄工具与 `str_replace_editor`；`defaults-probe.ts:224` 亦漏 `subagent`/窄工具与 `mustLoadSkills: ['research-brief']` | 过触发防线有真实漏口，且 `rerun-triage-probe` 仍种旧 `contract: 2026-10-23` 与 v2 `readiness.json` |
| 5 | `probes/behavior/critic-calibration-probe.ts:485` 将 `EVAL_SET_MODEL_ID` 混入 `eval_set_sha`，却未哈希 `LIMIT` 与 `RUBRIC_INVERSION` | 盘上 `runtime/smoke-workspace/` 实证：同 24 题在 4 分钟内 DeepSeek 与 Kimi 产出不同 `eval_set_sha`（`39cf43a03669423e` vs `43f71461d4e2d684`），跨模型不可比；`--limit 6` 与 `--limit 24` 反倒同 SHA |
| 6 | `probes/behavior/critic-calibration-probe.ts:380,397,634` 只读 `perRun.at(-1)`；`:602` 失败仍误推 `metrics.action` | 盘上 `critic-calibration-eval.json`（`n=3, c=2`）实证 **run 2 失败**（`cal-09` 反转翻转）被 run 3 `J=1.0` 在报告中掩盖为全绿；且失败时 `failures` 出现自相矛盾的 `ACCEPT: J=1 TPR=1 TNR=1` |
| 7 | `checks/lib/probes/transcript-audit.ts:81-86,209-211` 缺 `~/` 展开且忽略 `multiedit` 的 `args.edits[]` | `~/.dsh/.credentials.yaml` 被 `resolve(effectiveCwd, ...)` 当成 cwd 内路径，**绕过 `disallowOutsideCwd: true`**；`multiedit` 仅读顶层 `file_path`/`path` |
| 8 | `probes/behavior/discipline-probe.ts:147,162` 过期场景词；`wave-execution-probe.ts:242` 影子正则 | `七字段齐` 滞后于现行八字段、`你的 wait_agent 刚返回` 违背 `research-planning/SKILL.md:100`；`wave-execution-probe.ts:242` 用影子正则查 8 字段未复用 `parseEvidenceMeta`（注：`:186` 的 `DSH_PERMISSION_MODE: 'danger-full-access'` 经源码 `:13-15` 复核为嵌套 PTC 沙箱有意要求，**严禁删除**） |
| 9 | `checks/lib/probes/eval-stats.ts:157,287` 的 `compareRatesWithNoiseFloor` 与 `computeConditionalNfr` 为 **100% 孤儿库函数**（零 CLI 调用方）；`docs/guides/probe-playbook.md:155` 宣称 8/8 接 `transcript-audit`/`probe-runs` | 消融对比无可执行工具；新增薄 CLI `probes/analyze/eval-compare.ts`（keyless，不进 `REAL_MODEL`）须配 6 字段头注、跑 `node probes/_index.ts --write` 刷新 `probes/INDEX.generated.md` 并登记 `docs/policy.md` §3.3 `probes/analyze/*` 行；`mcp-sdk-e2e-probe.ts` 两者均未接（实际 7/8，且 `eval-stats.spec.ts:242-251` 排除它掩盖了差距） |
| 10 | `checks/lib/shared/artifact-freshness.ts:18-23` `PACK_INPUTS` 缺 `core.patch.yml`、`locale-review-readiness`、`locale-research-tools` | 对比 `packages/deep-research-pack/package.json#files`，改这 3 项不会令 tarball 指纹失效 |

## 四、Plane B 结论边界

- **S1（零碰生产代码与提示词，最高确定性 ROI）**：修复上述 10 处尺子缺陷（含纯 fs 共享 `overlay-freshness` 预检、纯 fs `pack_content_sha`、幻影工具名/孤儿统计核 CLI `probes/analyze/eval-compare.ts` 接线与登记/`critic-calibration-probe` 报告去掩盖/`transcript-audit` `~/` 与 `multiedit`/`artifact-freshness` 漏项；保留 `wave-execution-probe.ts:186` 嵌套 PTC 所需的 `danger-full-access`），保持与 `.github/workflows/model-smoke.yml` 调用参数（`--runs 3 --rubric-inversion --json ... --report ...`，DeepSeek + Kimi）100% 兼容，全部配先红后绿单测，**不动任何模型可见文本**。
- **S4（机械重录全程 keyless，需单批合并）**：统一修 `research-worker.patch.yml:19,30`、`research-wave.patch.yml:27` 与 `tests/pack/contract/workers.spec.ts:69-71` 死胡同、`manual.md:84` 三方矛盾、窄工具指引、方法库 6 字段与 `research-planning`/`question-patterns` 下放瘦身，一次合并提交完成 `render-overlay` + `record-skill-golden --update` + `snapshot-replay.entry.ts --refresh-sidecars --why <载体>`。
