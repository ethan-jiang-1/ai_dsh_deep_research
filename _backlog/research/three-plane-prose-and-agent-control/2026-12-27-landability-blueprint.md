---
topic: 最终 a（修存量）+ b（防未来）四切片可落地蓝图与门禁防爆清单
intent: 沉淀 S1–S4（含 S2b 可选子项）逐文件改动设计、执行依赖顺序、先红后绿验证方案与不变量防爆清单，确保获批后可一次零意外落地
---

# 最终 `a（修存量）+ b（防未来）` 四切片可落地蓝图

> 性质：可落地实施设计（**尚未获实施授权**，待用户在推敲卡拍板范围后按序执行）。
> 总原则：零新增纯文档/元数据 L0 门禁、零碰 `vendor/dsh/`、零剥源码 `BUG-NNN` 外键、零混入 `notes/implemented/` 175 篇配额式大归档。

## 一、明确不做清单（已证伪或负 ROI）

1. 不剥除 `src/` 或 `tests/` 中任何 `(BUG-NNN)` 冷库外键；不批量扫荡 133+13 行 `D\d+`/`V\d+` 注释；
2. 不抽全局 `@silent-catch` 吞错封装（守住逐点写理由的防腐摩擦）；
3. 不往 `.agents/skills/reviewing-a-delivery/SKILL.md` 混入注释/抑制检视；
4. 不新建通用“反膨胀” `notes/rejected/process/` Note（冻结令已在 `docs/testing.md` §2.6 #4）；
5. 不把 `notes/implemented/`（175 篇）按篇数归档混入本卡（待单独 `archiving-a-note` 批次）；
6. 不改动被 `method-presets.ts` 与 `research-brief-contract.spec.ts` 锁死的 `research-brief/SKILL.md` 内置打法表。

## 二、4 个独立可验证落地切片（S1–S4）

### S1 · 行为探针与评测真尺子修复（零碰生产源码与模型可见文本，最高优先）

- **a. 修存量**：
  1. 抽取纯 fs（零子进程）overlay 渲染与新鲜度校验核至 `checks/lib/shared/`，供 `tools/record/render-overlay.ts`、`checks/verify/gates/e-workspace.ts`（顺手消除 `:156` `spawnSync`）与全部 6 支 pack 行为探针共享，过期即 `exit 2`；
  2. `checks/lib/probes/probe-runs.ts`：用纯 fs `sourceFingerprint`（复用 `artifact-freshness.ts`，严禁引 `node:child_process` 撞 `layering.test.ts`）产出 `pack_content_sha`；`entry-chain-probe` 同步对投射文档树（`AGENTS.md`、`docs/**`）取指纹；
  3. `probes/behavior/method-library-probe.ts:210` 幻影工具名 `lead_method_library_write`/`delete` 改为真实名 `lead_method_library_save`/`set_default`/`remove`；
  4. `probes/behavior/rerun-triage-probe.ts:209` 删已退役 `spawn_teammate` 并补 `bundle_freeze_delivery` / `review_record_verdicts` / `present` / `lead_method_library_*` / `str_replace_editor`（并更新夹具 `run.md` 与 `readiness.json` v3）；`defaults-probe.ts:224` 补 `subagent`/窄工具与 `mustLoadSkills: ['research-brief']`；
  5. `probes/behavior/critic-calibration-probe.ts:485` 将 `EVAL_SET_MODEL_ID` 移出 `eval_set_sha` 并补入 `LIMIT`/`RUBRIC_INVERSION`；`:380,397,634` 改为跨全部 `runs` 聚合报告（不再仅看 `perRun.at(-1)` 掩盖 run 2 失败）；`:602` 失败原因如实反映触发项；
  6. `checks/lib/probes/transcript-audit.ts:81-86,209-211` 补 `~/` home 展开（防绕过 `disallowOutsideCwd`）与 `multiedit` `args.edits[]` 逐路径抽取；
  7. `probes/behavior/discipline-probe.ts:147,162` 修正 `七字段`→`八字段` 与 `wait_agent` 过时前提；`wave-execution-probe.ts:242` 替换影子正则为 `parseEvidenceMeta`（**保留 `:186` 嵌套 PTC 沙箱所需的 `DSH_PERMISSION_MODE: 'danger-full-access'`**，详见文件头 `:13-15`）；
  8. `checks/lib/shared/artifact-freshness.ts:18-23` `PACK_INPUTS` 补齐 `core.patch.yml`、`locale-review-readiness`、`locale-research-tools`；
  9. `docs/guides/probe-playbook.md:81,155` 与 `§5.2` 如实修正（7/8 vs `mcp-sdk-e2e-probe.ts`、索引补全、C0/C1/C2 消融口径与非劣效参数表）。
- **b. 防未来（L1/L2）**：
  - 在 `checks/lib/probes/eval-stats.ts` 补 `evaluateNonInferiority()`（单侧 $\alpha=0.05$ Newcombe-Wilson、最低样本门槛、0 负翻转校验），并新增薄 CLI 对比器 `probes/analyze/eval-compare.ts`（keyless，不进 `REAL_MODEL`；消费两份 `--json` 摘要，校验三元组同模型/同题集/异 `pack_content_sha` 后调用 `compareRatesWithNoiseFloor` + `computeConditionalNfr` + `evaluateNonInferiority`），消灭孤儿库函数；
  - `probes/analyze/eval-compare.ts` 须在前 16 行带齐必填头注六字段，同 diff 跑 `node probes/_index.ts --write` 更新 `probes/INDEX.generated.md` 并登记进 `docs/policy.md` §3.3 `probes/analyze/*` 行；验证保持与 `.github/workflows/model-smoke.yml` 调用参数（`--runs 3 --rubric-inversion --json ... --report ...`）100% 兼容；
  - 同步更新 `checks/README.md` lib 双向消费表与 `tests/checks/test-infra/test-surface.test.ts` 可达覆盖；
  - `tests/run/probes/` 新增先红后绿负例单测覆盖上述全部 10 项修复。
- **验证**：`node checks/verify/verify.ts` + `vitest run tests/run/probes/ tests/checks/test-infra/layering.test.ts tests/checks/repo/navigability-contract.test.ts tests/checks/test-infra/test-surface.test.ts` + `pnpm typecheck:noemit`。

### S2 · Plane A 精准外科清理（S2a 必做 + S2b 可选独立提交）

- **S2a（小而确定，零破坏面）**：
  1. `packages/deep-research-pack/src/client/research-final/BriefView.tsx:163-171,431`：修复受控父回调更新时 `keydown` 捕获旧闭包的真实 bug（使用最新回调 ref 或 `useCallback` + 完整 deps），移除假理由 `oxlint-disable-next-line`；
  2. 清理 `mcp/src/sdk-client.ts:222` 脱钩孤儿 `@silent-catch`；删除与 `:44` 重复的 `src/host/bundle-path.ts:45`；将其余 6 处非静默 `@silent-catch:` 标（`mcp/src/artifacts.ts:494`、`ResearchEvidenceTab.tsx:101`、`StartCard.tsx:362`、`useEvidencePreview.ts:87`、`src/host/bundle-path.ts:67`、`src/session-log-fallback.ts:163`）转为常规 `//` 理由注释（保留人类可读原因，剔除假豁免标）；
  3. 清理 `src/client/method-library/model.ts:61-65` 局部 `entry as never`，同步修复 `src/lib/method-library/library-fold.ts:369-374`（放宽 `summaryOfEntry` 入参为 `Pick<LibraryEntry, 'meta' | 'sections'> & { readonly legacyText?: string | null }` 并将 `entry.legacyText === null` 改为 `entry.legacyText == null`，保 `method-library-model.spec.ts:104-108` 编译通过且消除隐性 `TypeError`），并更新 `checks/type-escape-baseline.json` 中 20 处过期 `line` 与失实 boilerplate reason。
- **S2b（可选独立子切片：收口类型逃逸守卫盲区）**：
  - 扩展 `checks/lib/repo/type-escape-ledger.ts:44` `isTypeEscapeAs()` 覆盖 `UnionType` 内的 `TypeLiteralNode`（`as { ... } | undefined|null`）。真实 AST 扫描共 **`pack/src` 21 处（13 文件，含 `src/host/dsh-seam.ts:67,80`）+ `tests/` 43 处**（`mcp/src` 0 处）；因 `tools/hooks/type-escape-ratchet.ts` 禁增豁免且禁抬高 `seamCaps`（两 seam 文件均已满顶 5/5、6/6），**不可登记新增豁免**，必须同提交全部重构至零新增豁免。建议范围仅限生产 `pack/src`（21 处），将 `tests/`（43 处）排除在外，配 `tests/checks/repo/` 负例矩阵。
- **验证**：`node checks/verify/verify.ts` + `vitest run tests/cockpit/client/research-final/brief-view.spec.ts tests/cockpit/client/method-library/method-library-model.spec.ts tests/checks/repo/semantic-guardrails.test.ts` + `pnpm typecheck:noemit` + `pnpm lint:type-aware`（S2a 需同步更新 `brief-view` 验证受控回调更新场景）。

### S3 · Plane C 常驻文档纯减法与参考层纠偏（零碰生产源码）

- **改动范围（全部走轨道 A 语义守恒纯减法 + 附逐条对账表）**：
  1. 预算瘦身（每件至少留 ≥8–10% 安全缓冲，严守硬锁表）：
     - `docs/README.md`（7,782 → ≤7,300 B，摆脱 0 B 崖边）；
     - `docs/AGENTS.md`（7,749 → ≤7,200 B）、`checks/AGENTS.md`（6,757 → ≤6,300 B）、`_backlog/AGENTS.md`（5,770 → ≤5,500 B）、`tests/AGENTS.md`（7,601 → ≤7,100 B）；
     - 根 `AGENTS.md`（14,895 → ≤13,000 B，拆 4 堵 >350 字段落墙、去 6 组重复，硬保 4 条 L2 盲区红线与 7 条 1 跳直链）；
  2. 清理 `_backlog/research/README.md` L65–L183（12.6 KB 过期共享上下文，留索引与说明）；
  3. `_backlog/triggers.md` 分桶清理：确定删除已解决的 2 行（`R46`/`R63`）；原地刷新 12 行活触发事实（含 `R27` 448 行未超 500 行线、`R61` 553 行）；5 行历史观察项（`R09`/`R11`/`R15`/`R16`/`R17`）待人拍板去留（删任一带归档链接行必**同 diff** 清 `checks/archived-note-pointers.json` 对应条）；保留其余 ~47 行；
  4. 修复 `docs/reference/discipline-matrix.md` 事实失真（`L94` hash manifest、`L90` `## Alternatives considered`、`L43`、`L50`、`L29/232/233`），严保 `MIN_NA_ROWS >= 10` 与 `MIN_ROWS >= 60`；
  5. 瘦身 `docs/testing.md`（修 `L324` `behavior 六支`→八支、去 `§2.8–§2.11` 编年史腔与段落墙，100% 保 13 个 `#anchor` 与全部契约测试 tokens）；
  6. 修正 `tests/fixtures/escape-ledger/ledger.json` 失效路径表述（注明已出树至 `epoch-009-2026-12-23`），运行 `pnpm docs:gen` 同步 `docs/reference/escape-rate-ledger.md`；提示在 `2027-01-15` 前另补 `2026-12` 月度窗口。
- **验证**：`node checks/verify/verify.ts` + `vitest run tests/checks/repo/docs-consistency.test.ts tests/checks/repo/navigability-contract.test.ts tests/checks/repo/escape-ledger.test.ts tests/checks/repo/docs-reference.test.ts tests/checks/test-infra/layering.test.ts`（并按 `dev-loop.md` 路由标注是否加跑 `entry-chain-probe` 真模型档）。

### S4 · Plane B 运行态矛盾收口与截断崖下放（单批合并重录）

- **依赖**：建议在 **S1 完成之后** 执行（让新修好的 `overlay-freshness`、`pack_content_sha` 与 CLI 对比器直接护航本批改动）。
- **改动清单**：
  1. 同步更新 `workers/research-worker.patch.yml:19,30`、`workers/research-wave.patch.yml:27` 与 `tests/pack/contract/workers.spec.ts:69-71`（循环收窄为 `['scout', 'analyst']` 并附 BUG-857 理由），消除 `adversarial-review` 写 `review.md` 死胡同（审查统一走 `agent_preset: "critic"`）；
  2. 统一 `content/manual.md:84` 与 `:34` / `content/generic/state-and-recovery.md:27` / `review-readiness.ts:238-250` 关于终局块位置的权威陈述；
  3. 同步 `manual.md:37-38,40-44,84-88`、`presets/lead.patch.yml:29`、`team-assembly/SKILL.md:22`、`synthesis/SKILL.md:57`、`reader-final/SKILL.md:14` 的三组窄工具指引，以及 `manual.md:63` / `method-editor.patch.yml:12,20` 的 6 字段口径；
  4. 将 `research-planning/SKILL.md` §6（~900 cp）与 §7（~350 cp）拆入新建 `references/plan-rewriting.md`，将 `question-patterns/SKILL.md` ~550 cp 历史种子来源移入 `references/growth-protocol.md`（已核验该两段零命中 `template-contract.spec.ts` / `content-coverage.spec.ts` / `wave-contract.spec.ts` 的锁定正则，全部锁定 token 留在 §2–§5 / P1–P8 / 8-lens 表内；不动 `research-brief/SKILL.md` 表格）；
  5. **同一批单次重录/同步（全程 100% keyless）**：`node tools/record/render-overlay.ts` + `tools/record/record-skill-golden.ts --update` + `snapshot-replay.entry.ts --refresh-sidecars --why <implemented-note>`（`snapshot-replay.entry.ts:9,563` 仅刷新 sidecar，不动 fixture；仅在额外跑真模型行为探针 C1/C2 时才需 `DEEPSEEK_API_KEY`）。
- **验证**：`node checks/verify/verify.ts` + `pnpm test` + `checks/smoke/snapshot-replay.entry.ts`（A/B 层）+ `preset.e2e.ts`。

## 三、推荐分批授权顺序

1. **第一批（零模型重录、最高确定性 ROI）**：**S1 → S3 → S2a**（每片独立原子提交，各自先红后绿）；
2. **第二批（按需决定）**：**S2b**（类型逃逸守卫联合字面量收口）+ **S4**（模型可见面一次性合并重录与 C0/C1 验证）。
