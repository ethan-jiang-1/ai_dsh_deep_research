# Agent Note: 三面散文卫生、评测真尺子与高信噪比治理

Status: implemented

## Problem

本仓由三类演进面组成，各有不同的失效方式与治理成本：

- **Plane A（源码、注释与豁免账本）**：`packages/deep-research-pack/src/` 与 `mcp/src/` 存在局部假理由 lint 抑制（`BriefView.tsx` 掩盖 stale callback）、孤儿/非静默 `@silent-catch:` 标、`model.ts` `as never` 与 `library-fold.ts` 隐性空安全隐患，以及 `checks/type-escape-baseline.json` 中 18 处过期行号与 9 处失实模板理由。
- **Plane B（运行态内容与行为探针尺子）**：6 支 pack 行为探针未校验 `tools/record/research.overlay.yml` 新鲜度；`probe-runs.ts` 仅读 `.git/HEAD` 无法区分脏树消融；`method-library-probe.ts` / `rerun-triage-probe.ts` / `defaults-probe.ts` / `discipline-probe.ts` / `wave-execution-probe.ts` 含幻影工具名、退役场景词或影子正则；`critic-calibration-probe.ts` 把模型 ID 混入 `eval_set_sha` 且仅看 `perRun.at(-1)`；`transcript-audit.ts` 漏展开 `~/` 与 `multiedit.edits[]`；`eval-stats.ts` 对比核无 CLI 消费者；`artifact-freshness.ts` 漏 3 项 `PACK_INPUTS`；同时运行态存在 `research-worker` / `research-wave` 挂载 `presets/critic/skills` 撞 `ARTIFACT_OWNER_FORBIDDEN`（BUG-857）、`manual.md` 与 `state-and-recovery.md` / `review-readiness.ts` 终局块三方矛盾、窄工具与 6 字段指引漂移，以及两支 Lead 技能逼近 8,192 码点 pruner 截断崖。
- **Plane C（治理预算与过期面）**：`docs/README.md` 贴近 `doc-budgets` 5% 余量下限，根 `AGENTS.md` 与子树 `AGENTS.md` 含重复与段落墙；`_backlog/research/README.md` 保留已归档任务的过期共享上下文；`_backlog/triggers.md` 含 2 行退役项与 12 行过期表述；`docs/reference/discipline-matrix.md`、`docs/testing.md` 与 `tests/fixtures/escape-ledger/ledger.json` 存在事实漂移。

## Decision

按 S1 → S2a → S3 → S4 四个原子切片落地，不新增纯文档/元数据 L0 门禁，不触碰 `vendor/dsh/`：

1. **S1 · 评测尺子修复（commit `7497e88b`）**：
   - 新增纯 fs `checks/lib/shared/overlay-freshness.ts`，重构 `tools/record/render-overlay.ts` 与 `checks/verify/gates/e-workspace.ts`（去除 `spawnSync`），6 支 pack 行为探针启动前执行 `requireFreshOverlay`（过期 `exit 2`）；
   - `checks/lib/shared/artifact-freshness.ts` 补齐 `core.patch.yml`、`locale-review-readiness`、`locale-research-tools`（pack 输入文件 825 → 830）；
   - `checks/lib/probes/probe-runs.ts` 与 `eval-stats.ts` 增加纯 fs `resolvePackContentSha` / `resolveDocTreeContentSha` 与可选 `pack_content_sha` 字段（零子进程，守 `layering.test.ts`），接入全部 7 支 pack/entry 行为探针；
   - 修复 `method-library-probe.ts`、`rerun-triage-probe.ts`、`defaults-probe.ts`、`discipline-probe.ts`、`wave-execution-probe.ts`（复用 `parseEvidenceMeta`，保留 `:186` 嵌套 PTC 所需的 `DSH_PERMISSION_MODE: 'danger-full-access'`）、`critic-calibration-probe.ts`（`EVAL_SET_SHA` 剔除模型 ID、纳入 `LIMIT` 与 `RUBRIC_INVERSION`；输出全轮汇总表并修复 `failures` 矛盾 `ACCEPT`）与 `transcript-audit.ts`（`os.homedir()` 展开 `~/` 与 `multiedit.edits[]`）；
   - 在 `checks/lib/probes/eval-stats.ts` 抽出共享 `newcombeWilsonDiffCi`，新增 `evaluateNonInferiority` 与 `compareEvalSummaries`，并落地薄 keyless CLI `probes/analyze/eval-compare.ts`（同步 `probes/INDEX.generated.md`、`docs/policy.md` §3.3、`checks/README.md` 与 `docs/guides/probe-playbook.md` §5.2 C0/C1/C2 协议，如实标 7/8）；
   - 按 `c8b0ae71` 先例将开发版本自 `0.4.23` 递增至 `0.4.24`（不打 tag），并修复既有的 `checks/smoke/gates.e2e.ts` `runVerify(dir)` 缺少 `node_modules` 符号链接的问题。
2. **S2a · Plane A 外科清理（commit `53d6f234`）**：
   - `BriefView.tsx` 用 `useCallback` 稳定受控回调并移除假 `oxlint-disable-next-line react-hooks/exhaustive-deps`，补齐回调切换回归测试；
   - 删除 `mcp/src/sdk-client.ts:222` 孤儿标与 `src/host/bundle-path.ts:45` 重复标，将 6 处非静默 `catch` 的 `@silent-catch:` 转为普通 `//` 理由注释；
   - `library-fold.ts` 导出 `SummaryableLibraryEntry` 并以严格 `=== null || === undefined` 判空，`model.ts` 移除 `as never`，补齐省略 `legacyText` 回归测试；
   - 确定性更新 `checks/type-escape-baseline.json`（移除 `model.ts`，修正 18 处行号与 11 处非 vendor 收窄理由，含 `session-log-fallback.ts:176,234`，total `248 → 247` / src `64 → 63`，不动 `seamCaps` 与 `expiresAt`），并将注释/豁免真实性规则并入 `docs/contracts/code-discipline.md` R7；后续补口加装 `semantic-guardrails.test.ts` 反向 `@silent-catch:` AST 守卫（拦截孤儿/非静默/重复标注，含 4 项虚拟程序对照），同步落入常驻 `packages/deep-research-pack/AGENTS.md`、`mcp/AGENTS.md` 与 `reviewing-a-delivery/SKILL.md` 抑制理由真实性核查；顺手修复 S1 `eval-stats.ts:260` `no-unsafe-assignment`。
3. **S3 · Plane C 减法与 EVOI 内化（commit `05797fa1`）**：
   - 对 6 份预算化常驻文档执行语义守恒纯减法（全部余量提升至 13.9%–48.1%，其中 `docs/README.md` 为 `7,052/8,192 B` = 13.9%），清理 `_backlog/research/README.md` 过期共享上下文；
   - `_backlog/triggers.md` 删除 `R46`/`R63`，保留用户确认的 5 条历史观察项（`R09`/`R11`/`R15`/`R16`/`R17`）及 `团队通路的 keyless 回放（Q1）` / `Tier B 覆盖率门槛`（复核发现 `05797fa1` 误删后已原样恢复，总数据行 `66 → 65`），刷新 12 条过期表述并登记延后的 S2b 触发器；
   - 修正 `docs/reference/discipline-matrix.md`、`docs/testing.md`（`behavior 八支`、拆解编年史段落墙、在 §2.6 #4 内化三面证据分轨 EVOI）与 `tests/fixtures/escape-ledger/ledger.json`（`gate-network-benchmark` 指向 L2 历史），并重跑 `pnpm docs:gen`。
4. **S4 · Plane B 运行态矛盾收口与截断崖下放**：
   - `workers/research-worker.patch.yml`、`workers/research-wave.patch.yml` 移除 `presets/critic/skills` 挂载与 `adversarial-review` 指引，`tests/pack/contract/workers.spec.ts` 同步收窄至 `['scout', 'analyst']` 并断言两个 worker 均不挂载 `critic/skills`；
   - 对齐 `content/manual.md`、`content/generic/state-and-recovery.md` 与 `review-readiness.ts:238-250` 终局块规则（`review/readiness.json` via `review_submit_readiness` 为权威，跨核对 `review.md` 无轮次取末行、有轮次取最大轮且同轮取末位），并补齐 `review_record_verdicts`、`bundle_freeze_delivery` 与方法库 6 字段指引（`lead.patch.yml`、`method-editor.patch.yml`、`team-assembly`、`synthesis`、`reader-final`）；
   - 将 `question-patterns` P1–P8 种子来源下放至 `references/growth-protocol.md`，将 `research-planning` §6–§7 下放至新建 `references/plan-rewriting.md`（不动 `research-brief/SKILL.md`），并以单批 keyless 刷新 overlay、skill-golden、snapshot sidecars、dist 与生成参考文档。
5. **明确延后与保留项**：
   - **S2b（联合字面量强转扩面）** 延后至独立零豁免类型清理轮（触发器已登记 `_backlog/triggers.md`）；
   - 保留 `src/` 与 `tests/` 中全部 `(BUG-NNN)` 注释（L1/L2 `backlog:history` 外键）、`wave-execution-probe.ts:186` `danger-full-access`（嵌套 PTC 沙箱有意要求）、`triggers.md` 5 条历史观察项及既有 `notes/implemented/` 存量（另批 `archiving-a-note` 代谢）。

## Alternatives considered

- **新建通用“反膨胀” `notes/rejected/process/` Note 或新纯文档 L0 门禁**：否决。`docs/testing.md` §2.6 #4 已确立冻结纯文档/元数据 L0 门禁，新增门禁只会抬高验证资产膨胀比。
- **在 `probe-runs.ts` 内调用 `git status` 子进程计算脏树 SHA**：否决。`eval-stats.spec.ts` 导入 `probe-runs.ts` 受 `layering.test.ts` 禁 `node:child_process` 约束；纯 fs 内容指纹同时满足 keyless 与零子进程。
- **批量剥除 `(BUG-NNN)` 注释或将 `triggers.md` 5 条旧观察项一并删除**：否决。前者破坏 `backlog:history` 可追溯外键；后者按用户明确拍板保留。
- **在 S4 中同步改动 `research-brief/SKILL.md` 表格以进一步压低码点**：否决。该表格结构被 `method-presets.ts` 解析契约锁定，收益低于破坏风险。
- **在本批次顺手做 S2b `isTypeEscapeAs` 扩面**：否决。现有棘轮禁止新增豁免与抬高 `seamCaps`，`pack/src` 21 处与 `tests/` 43 处需独立类型清理轮零豁免收口。

## Consequences

- **正面**：评测探针不再静默跑旧 overlay 或被脏树/末轮掩盖；消融对比有可执行 keyless CLI（`eval-compare.ts`）与明确 C0/C1/C2 门槛；`BriefView.tsx` 消除真实 stale-callback 缺陷；`research-worker` / `research-wave` 不再引导撞 `ARTIFACT_OWNER_FORBIDDEN`；6 份常驻文档均远离 5% 预算崖边；两支 Lead 技能远离 8,192 码点截断崖。
- **约束与成本**：版本递增至 `0.4.24` 并完成 `release-check --handoff` 锚定；S4 刷新了 `research.overlay.yml`、`tests/fixtures/skill-golden/` 与 `snapshots/replay/` 侧车，并按 `330047fb` 先例以 keyless 方式将 `snapshots/replay/research-face/` 四份 `session.v4.jsonl` 内嵌的 `manual.md` runtime-context 正文确定性同步到当前文案（assistant 回复、tool-call spine 与 `source` 元数据均未改动）。
- **后续非阻塞建议（本次未扩改）**：`docs/contracts/roles.md`、`docs/contracts/methodology-mapping.md` 与 `method-editor/skills/{method-from-run,method-interview}/SKILL.md` 仍沿用「四字段」表述（可随下轮方法库文档刷新对齐）；`tests/run/probes/eval-stats.spec.ts` 中 `S1 探针尺子接线` 仍使用源码正则断言（后续抽纯函数替换）；`overlay-freshness.ts` 两处 `#` 注释过滤存在前导空格微不对称。
- **边界**：keyless 路径已全量验证；需要 `DEEPSEEK_API_KEY` 的真模型行为探针（C1/C2 实跑）仍待有 key 环境运行，不得以 keyless 绿灯替代。

## Verification

- **提交链**：`98099639`（推敲卡与调研入库）→ `7497e88b`（S1 + dev `0.4.24` + `gates.e2e.ts` 符号链接修复）→ `53d6f234`（S2a + `eval-stats.ts:260` `no-unsafe-assignment`）→ `05797fa1`（S3）→ 本收尾提交（S4 + 独立复核 6 项 blocker 修复 + Note + 自归档）。
- **独立上下文对抗复核（`reviewing-a-delivery`）**：fresh-context `research` 子代理对 `9e370204..工作树` 首轮判 `BLOCK`，抓出 6 项实锤 blocker，均已修复：
  1. `probes/behavior/rerun-triage-probe.ts:115` `finalRef: 'final/v1.md'` → `finalRef: 1`（直通 `parseReadinessDeclaration` 回归）；
  2. `checks/lib/probes/eval-stats.ts` `extractPerCaseFromSummary` 改为跨全轮次聚合（任一轮失败即记失败，消末轮掩盖），非法计数/`case_id` 失配收口 `exitCode: 2`（并补单侧缺 `pack_content_sha` 告警、去重复 `computeConditionalNfr` 调用、`ZERO_DENOMINATOR`）；
  3. `_backlog/triggers.md` 恢复 `05797fa1` 误删的 `团队通路的 keyless 回放（Q1）` 与 `Tier B 覆盖率门槛` 两行；
  4. `checks/lib/probes/transcript-audit.ts` 修复 `effectiveCwd === null` 时 `~/` 逃逸与 `~\\` 识别；
  5. `checks/smoke/gates.e2e.ts` `runVerify(dir)` 用 `try/catch` + `lstatSync` 防止异常路径 symlink 泄漏；
  6. 同步本 Note 实测余量、`## Verification` 与推敲卡/研究目录同变更自归档。
- **已跑绿证据（keyless）**：
  - `node tools/record/record-asset-ledger.ts`：`417 assets`（`canonical:230, structured:106, external:43, self-referential:38`）；
  - `vitest run tests/run/probes/eval-stats.spec.ts tests/run/probes/transcript-audit.spec.ts tests/checks/test-infra/asset-ledger.test.ts tests/checks/repo/semantic-guardrails.test.ts`：`4/4 files, 28/28 tests PASS`；
  - `node probes/analyze/eval-compare.ts` 真实 CLI：`pass => exit 0 (NON_INFERIOR)` / `masked => exit 1 (REGRESSED)` / `bad-counts => exit 2 (INVALID_COUNTS)`；
  - `node checks/smoke/gates.e2e.ts --gate=overlay-fresh`：全绿（2 个注入案例）；
  - `node checks/smoke/snapshot-replay.entry.ts --read-only --layers a,b`：5 角色 A/B 全绿；
  - `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts`：5 角色 + 2 worker 真会话挂载与技能隔离全绿；
  - 最终提交前执行 `pnpm verify && pnpm test && pnpm typecheck && pnpm lint:type-aware && pnpm lint && pnpm dup && pnpm release:check` 与 `git diff 9e370204..HEAD -- vendor/dsh` 空校验。
- **显式未跑与复核局限**：
  - 需要 `DEEPSEEK_API_KEY` 的 7 支真模型行为探针（C1/C2 实跑）未执行；S4 提示词/技能/`manual.md`/下放 `references/` 的真实模型遵守率属**值级不可证**（keyless 绿 ≠ 模型遵守）；
  - 独立复核子代理与实现会话属同一模型厂商家族（存在同源盲点），不替代异源模型或人类最终验收；
  - **S2b（联合字面量强转扩面）** 按计划延后，触发条件已登记 `_backlog/triggers.md`。
