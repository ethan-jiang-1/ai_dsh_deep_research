---
status: 已结
opened: 2026-12-27
---

# 推敲：三面散文卫生、评测真尺子与高信噪比治理

> 立卡：2026-12-27 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [2026-12-27-three-plane-prose-and-agent-control-hygiene.md](../../../notes/implemented/process/2026-12-27-three-plane-prose-and-agent-control-hygiene.md)

**问题与期望结果：** 汲取兄弟仓 `ai_dsh_assitant` 三面散文卫生、AI Agent 控制五大流派与“先证有效再动手”框架，面向本仓独有的三面结构（Plane A `pack/src`+`mcp/src` 与豁免账本 / Plane B 5 角色+2 worker+T0 手册+15 技能+8 支独立行为探针 / Plane C 68 道 L0 门禁与预算化治理文档）完成两件事：① **a. 修本仓实锤真问题**；② **b. 用 L1/L2 有牙机制防复犯**。用户已于 2026-12-27 明确授权全量推进 S1 → S2a → S3 → S4（S2b 独立延后登记至 `triggers.md`，`triggers.md` 的 5 行历史观察项保留）。
**当前情况：** 已完成全部 5 份调研材料与二次可落地抽核，进入按切片实施阶段（S1 → S2a → S3 → S4 → 独立对抗复核 → 落 Note 与自归档）。
**未决问题：** 无（S2b 联合字面量扩面已明确延后登记为触发器，待后续专项类型清理轮零豁免收口）。
**下一步：** 按序逐片落地 S1 → S2a → S3 → S4，完成独立对抗复核、落 `implemented/` Note 并同变更自归档本卡与研究目录。

## 已知与未决

- **历史 ADR 与否决边界核对（全仓二步找法）：**
  - [docs/policy.md](../../../docs/policy.md)、[docs/testing.md](../../../docs/testing.md) §2.5/§2.6（已确立 `冻结新增纯文档/元数据 L0 门禁` 与 `LOC(tests+checks)/LOC(src)` 北极星）、[docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md)、[docs/AGENTS.md](../../../docs/AGENTS.md)；
  - 既有 `notes/rejected/process/` 4 篇：[floor-gates](../../../notes/rejected/process/2026-09-24-floor-gates.md)、[frontmatter-caliber-gate](../../../notes/rejected/process/2026-09-24-frontmatter-caliber-gate.md)、[gate-registry](../../../notes/rejected/process/2026-10-23-gate-registry.md)、[guard-ledger-mechanism-key](../../../notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md)（均确认本次不突破门禁冻结与零手写影子账本原则）；
  - 最近相关活 Note：[eval-decontamination-and-noise-floor](../../../notes/implemented/testing/2026-12-26-eval-decontamination-and-noise-floor.md)、[health-audit-gap-remediation](../../../notes/implemented/testing/2026-12-27-health-audit-gap-remediation.md)。
- **调研材料入口（5 份完整收齐）：**
  - [研究题名页](../research/three-plane-prose-and-agent-control/README.md)
  - [材料 1：Plane A 源码、注释与豁免账本审计](../research/three-plane-prose-and-agent-control/2026-12-27-plane-a-code-comments-and-waivers-audit.md)
  - [材料 2：Plane B 运行态内容与行为探针尺子审计](../research/three-plane-prose-and-agent-control/2026-12-27-plane-b-runtime-content-and-probe-rulers-audit.md)
  - [材料 3：Plane C 治理预算、过期面与硬锁地图审计](../research/three-plane-prose-and-agent-control/2026-12-27-plane-c-governance-budgets-and-drift-audit.md)
  - [材料 4：双路红蓝对抗、统计压测与 EVOI 三轨适配](../research/three-plane-prose-and-agent-control/2026-12-27-red-blue-adversarial-and-evoi-adaptation.md)
  - [材料 5：最终 a+b 四切片可落地蓝图](../research/three-plane-prose-and-agent-control/2026-12-27-landability-blueprint.md)

## 核心主张与 K1–K6 最终裁决

| 编号 | 主张 | 裁决 | 关键边界 |
|---|---|---|---|
| K1 | Plane A 代码/注释/豁免 | **收窄** | 禁剥 670 行 `BUG-NNN` 冷库外键、禁抽 `@silent-catch` helper；精准修 `BriefView.tsx:431` 假理由真 bug、1 孤儿 + 7 非静默 `@silent-catch` 去假豁免标（1 去重 + 6 转常规注释）、`model.ts:65` + `library-fold.ts:374` 隐性空安全与账本 20 过期行号（联合强转扩面 `pack/src` 21 处 / `tests/` 43 处，单列可选 S2b） |
| K2 | Plane B 运行态内容 | **保留并扩面（S4）** | 保 Tool Honesty；修 `research-worker.patch.yml:19` 死胡同、`manual.md:84` 三方矛盾、窄工具与 6 字段对齐、`research-planning`/`question-patterns` 下放，单批合并重录 |
| K3 | Plane B 探针与尺子 | **保留并扩面（S1）** | 修复 10 处确定性尺子缺陷（overlay 预检、纯 fs `pack_content_sha`、幻影工具名、孤儿统计核接线、`critic-calibration` 去掩盖、`transcript-audit` `~/` 与 `multiedit` 等） |
| K4 | Plane C 预算崖边文档 | **保留（含 `_backlog/AGENTS.md`）** | `docs/README.md` 0 B 余量等 6 份文档做语义守恒纯减法，严守硬锁表与 4 条 L2 盲区红线 |
| K5 | Plane C 过期治理面 | **收窄并解耦** | 清 `_backlog/research/README.md` L65–183；分桶治理 `triggers.md`（确定删 `R46`/`R63` 2 行 + 刷新 12 行含 `R27`/`R61` + 5 行旧观察待拍板）；纠偏 `discipline-matrix.md`、`testing.md`、`escape-ledger`；`notes/implemented/` 175 篇拆出另批 |
| K6 | 反膨胀与 EVOI 三轨 | **否决空壳 Note，适配三轨** | 门禁冻结令已在 `docs/testing.md` §2.6 #4；不新建通用反膨胀 `notes/rejected/` Note；Track C 适配为 C0/C1/C2 三层 |

## 方案与取舍

### 明确不做
1. 不剥除 `src/` 或 `tests/` 的 `(BUG-NNN)` 外键，不批清 133+13 行 `D\d+`/`V\d+` 注释；
2. 不抽全局 `@silent-catch` 封装，不往 `reviewing-a-delivery` 混入注释检视；
3. 不新建通用“反膨胀” `notes/rejected/process/` Note，不新增纯文档/元数据 L0 门禁；
4. 不将 `notes/implemented/`（175 篇）按篇数配额归档混入本卡（待独立 `archiving-a-note` 批次）；
5. 不改动被 `method-presets.ts` 解析锁死的 `research-brief/SKILL.md` 表格。

### 拟落地切片（详细设计见[材料 5](../research/three-plane-prose-and-agent-control/2026-12-27-landability-blueprint.md)）

| 切片 | a. 修存量 | b. 防未来（L1/L2 优先） | 改动面 |
|---|---|---|---|
| **S1 · 探针与评测真尺子修复**（推荐首批） | 修 10 处确定性尺子缺陷：共享纯 fs overlay 预检、`pack_content_sha`、幻影工具名 `lead_method_library_write`/`delete`、`spawn_teammate`、`critic-calibration` `eval_set_sha` 与末轮掩盖、`transcript-audit` `~/` 与 `multiedit`、`discipline-probe` `七字段`/`wait_agent`、`wave-execution-probe` 影子正则（保留 `:186` 嵌套 PTC 所需的 `danger-full-access`）、`artifact-freshness` 漏 3 项、`probe-playbook.md` 7/8 如实化 | 纯 fs `overlay-freshness` 预检（过期 `exit 2`）+ `pack_content_sha` 脏树可辨（零子进程守 `layering`）+ `evaluateNonInferiority()` 与薄 CLI 对比器 `probes/analyze/eval-compare.ts`（同步 `probes/INDEX.generated.md` 与 `docs/policy.md` §3.3）消灭孤儿统计核 | `checks/lib/shared/`、`checks/lib/probes/`、`checks/verify/gates/e-workspace.ts`、`tools/record/render-overlay.ts`、`probes/behavior/`、`probes/analyze/eval-compare.ts`、`probes/INDEX.generated.md`、`docs/policy.md`、`checks/README.md`、`docs/guides/probe-playbook.md`、`tests/run/probes/` |
| **S2a · Plane A 精准外科清理**（推荐首批） | 修 `BriefView.tsx:431` 真实 stale-callback 缺陷并去假理由抑制；删 `mcp/src/sdk-client.ts:222` 孤儿 + `bundle-path.ts:45` 重复注，其余 6 处非静默 `@silent-catch` 转常规 `//` 理由注释；清 `model.ts:65` `entry as never` 并同步修 `library-fold.ts:374` 隐性空安全；校 `type-escape-baseline.json` 20 处过期 `line` 与模板理由 | 回归覆盖受控父回调更新与 `library-fold` 缺省 `legacyText`；`@silent-catch:` 与账本理由真实化 | `BriefView.tsx`、7 处 `@silent-catch` 文件、`model.ts`、`library-fold.ts`、`checks/type-escape-baseline.json`、`tests/cockpit/client/research-final/brief-view.spec.ts`、`tests/cockpit/client/method-library/method-library-model.spec.ts` |
| **S2b · 类型逃逸联合字面量扩面**（可选） | 梳理真实 AST **`pack/src` 21 处（含 `dsh-seam.ts:67,80`）**（`tests/` 另有 43 处，建议排除） | `type-escape-ledger.ts:44` `isTypeEscapeAs()` 覆盖 `UnionType` 内的 `TypeLiteralNode`；棘轮禁增豁免与抬高 `seamCaps`，须同提交零豁免收口 | `checks/lib/repo/type-escape-ledger.ts`、`pack/src` 21 处（13 文件）、`tests/checks/repo/` |
| **S3 · Plane C 减法与纠偏**（推荐首批） | 瘦身 6 份常驻文档（`docs/README.md` 摆脱 0 B 崖边、含 `_backlog/AGENTS.md` 与根 `AGENTS.md` 4 堵段落墙）；清 `_backlog/research/README.md` L65–183；分桶治理 `triggers.md`（确定删 `R46`/`R63` 2 行 + 原地刷新 12 行含 `R27`/`R61` + 5 行旧观察 `R09`/`R11`/`R15`/`R16`/`R17` 待拍板去留）；纠偏 `discipline-matrix.md`、`testing.md`（`六支`→八支 + 去编年史墙）、`escape-ledger` | 语义守恒对账表 + 每件受预算文档留 ≥8–10% 安全缓冲 + 严守硬锁表 | `AGENTS.md`、`docs/README.md`、`docs/AGENTS.md`、`checks/AGENTS.md`、`_backlog/AGENTS.md`、`tests/AGENTS.md`、`_backlog/research/README.md`、`_backlog/triggers.md`、`checks/archived-note-pointers.json`、`docs/reference/discipline-matrix.md`、`docs/testing.md`、`tests/fixtures/escape-ledger/ledger.json`、`docs/reference/escape-rate-ledger.md` |
| **S4 · Plane B 矛盾收口与截断崖下放**（建议 S1 后单批） | 同步改 `research-worker.patch.yml:19,30`、`research-wave.patch.yml:27`、`workers.spec.ts:69-71` 消 `adversarial-review` 死胡同；统一 `manual.md:84` 终局块三方矛盾、窄工具与 6 字段指引；`research-planning` 与 `question-patterns` 下放 `references/`（零撞正则锁） | 单批合并 `render-overlay` + `record-skill-golden --update` + `snapshot-replay --refresh-sidecars`（全程 keyless；仅追加真模型探针需 `DEEPSEEK_API_KEY`） | `packages/deep-research-pack/{workers,presets,content}/`、`tools/record/research.overlay.yml`、`tests/fixtures/skill-golden/`、`snapshots/replay/`、`tests/pack/contract/workers.spec.ts` |

## 判据形状（S1 尺子改动与可选 S2b 守卫）

- **权威事实：**
  - overlay 新鲜度：盘上 `packages/deep-research-pack/{presets,workers,cordis.patch.yml}` 经纯 fs 共享核渲染结果 vs `tools/record/research.overlay.yml` 字节；
  - `pack_content_sha`：纯 fs `sourceFingerprint` 对 pack 运行输入目录（及 `entry-chain-probe` 投射文档树）计算的确定性 SHA-256 摘要；
  - 非劣效/优效 CLI 对比器：两份 `--json` 探针摘要中的 `triplet`（`model_snapshot_id`、`eval_set_sha`、`pack_content_sha`）与 `perRun` 逐题/逐场景结果；
  - `transcript-audit` 路径边界：会话 `cwd`、`os.homedir()` 展开后的 `~/` 绝对路径与 `multiedit.edits[]` 全量路径；
  - （S2b 可选）`type-escape-ledger`：`ts.TypeChecker`/AST 解析 `AsExpression` 中 `TypeLiteralNode` 及 `UnionType` 成员 `TypeLiteralNode`。
- **读取方：** `e-workspace.ts`（`overlay-fresh`）、6 支 pack 行为探针启动预检、CLI 对比器、`tests/run/probes/`、`tests/checks/repo/`。
- **坏输入：**
  - 缺 overlay / 空文件 / 字节失配 → 门禁红 / 探针 `exit 2`（不静默跑旧配置）；
  - 三元组缺字段 / 跨模型混比 / 题集 SHA 不等 / 样本量低于最低门槛 → CLI 拒判 `fail-closed`（非零退出）；
  - `~/` 越界或 `multiedit.edits[]` 命中禁区 → `transcript-audit` 判 `ok: false`；
  - （S2b）未登记的 `as { ... } | undefined|null` → `semantic-guardrails` 报红（棘轮禁增豁免与抬高 `seamCaps`，必须零新增豁免收口）。
- **旧形态：** 移除 `e-workspace.ts:156` 的 `spawnSync` 渲染调用、替换 `method-library-probe.ts:210` 幻影工具名、移除 `rerun-triage-probe.ts:209` 退役 `spawn_teammate`、替代 `critic-calibration-probe.ts` 仅看 `perRun.at(-1)` 的报告读法。
- **反证：** 每项判据配先红后绿单测（过期 overlay、脏树变更内容不改 HEAD、`lead_method_library_save` 过触发、`~/` 逃逸与 `multiedit` 越界、Run 2 失败 Run 3 通过、`n=10 δ=0.20` 离散陷阱与低样本拒判、`as { a: string } | undefined`）。

## 验收标准

1. **S1（尺子修复）：** 新增先红后绿单测覆盖全部 10 项尺子修复与薄 CLI `probes/analyze/eval-compare.ts`（含 `probes/INDEX.generated.md` 与 `docs/policy.md` §3.3 登记、`layering.test.ts` 零 `child_process` 泄漏、`navigability-contract.test.ts` lib 双向表、`test-surface.test.ts` 可达覆盖，且保留 `wave-execution-probe.ts:186` 嵌套 PTC `danger-full-access` 并兼容 `.github/workflows/model-smoke.yml`）；`node checks/verify/verify.ts`、`pnpm typecheck:noemit` 与相关 Vitest 套件全绿；`docs/guides/probe-playbook.md` 如实反映 7/8 与 C0/C1/C2 口径。
2. **S2a（Plane A 外科清理）：** `BriefView.tsx` 受控回调更新测试先红后绿且零假理由抑制；`mcp/src/sdk-client.ts:222` 孤儿与 `bundle-path.ts:45` 重复注清理、其余 6 处非静默 `@silent-catch` 转常规 `//` 理由注释后 `semantic-guardrails.test.ts` 全绿；`model.ts:65` 消除 `as never` 并同步修复 `library-fold.ts:374` 空安全（`method-library-model.spec.ts` 全绿）且 `checks/type-escape-baseline.json` 20 处过期行号与失实模板理由修正完毕；`pnpm lint:type-aware` 与 `pnpm typecheck:noemit` 全绿。
3. **S2b（可选）：** `type-escape-ledger.ts` 拦截 `as { ... } | undefined|null` 负例先红后绿；因棘轮禁增豁免与抬高 `seamCaps`，纳入范围的 `pack/src` 21 处（13 文件，推荐排除 `tests/` 43 处）同提交零新增豁免收口。
4. **S3（Plane C 减法纠偏）：** 提交说明附语义守恒对账表，6 份受预算文档每件留 ≥8–10% 余量且全部硬锁字面与 4 条 L2 盲区红线完好；`_backlog/research/README.md` L65–183 清理完毕；`triggers.md` 确定删 2 行（`R46`/`R63`）+ 原地刷新 12 行（含 `R27`/`R61`）+ 5 行旧观察按用户裁决处置且删带归档链接行必同 diff 清 `checks/archived-note-pointers.json`；`discipline-matrix.md` 与 `testing.md` 失真修正且 13 个 `#anchor` 零断；`escape-ledger` 路径修正并重跑 `pnpm docs:gen` 同步。
5. **S4（Plane B 运行态收口）：** `research-worker.patch.yml:19,30`、`research-wave.patch.yml:27` 与 `workers.spec.ts:69-71` 同步收窄消除死胡同；`manual.md`/`state-and-recovery.md`/`review-readiness.ts` 终局块口径一致；三组窄工具与 6 字段指引对齐；`research-planning` 与 `question-patterns` 脱离 96% 截断崖；单批 keyless 完成 `render-overlay`、`record-skill-golden --update`、`snapshot-replay.entry.ts --refresh-sidecars` 与 `preset.e2e.ts` 验证。
6. **全仓地板：** 每个获批切片独立原子提交，均过 `node checks/verify/verify.ts` + `pnpm test` + `pnpm typecheck:noemit`；`git diff` 零触碰 `vendor/dsh/`，零新增纯文档/元数据 L0 门禁；交付后按规定同变更落 `implemented/` Note 并归档本卡与研究目录。

## 关闭条件

- 用户明确拍板落地切片范围（推荐 S1+S2a+S3，或全量 S1–S4）→ 翻 `待落地`、补 `去向：implemented — ...`、按序逐片落地验绿并同变更自归档本卡与研究目录；
- 若用户决定暂不实施任何切片 → 翻 `叫停` 或选去向 `none` 归档。

## 交付与审查记录

- **已交付切片**：S1（`7497e88b`，含开发版本 `0.4.24` 无 tag 与 `gates.e2e.ts` 符号链接修复）、S2a（`53d6f234`）、S3（`05797fa1`，6 份预算文档余量 13.9%–48.1%）、S4 + 独立对抗复核 6 项 blocker 修复 + 决策 Note + 同变更自归档（见 [决策 Note](../../../notes/implemented/process/2026-12-27-three-plane-prose-and-agent-control-hygiene.md)）；
- **延后与保留**：S2b 联合字面量扩面已登记至 `_backlog/triggers.md`；`triggers.md` 5 条历史观察项（`R09`/`R11`/`R15`/`R16`/`R17`）、`wave-execution-probe.ts:186` `danger-full-access` 与 `(BUG-NNN)` 冷库外键均按拍板保留；
- **独立复核**：fresh-context `research` 子代理首轮判 `BLOCK`（6 项实锤 blocker），已逐项修复并复测（同厂商模型局限已记录于 Note `## Verification`）；真模型档 C1/C2（需 `DEEPSEEK_API_KEY`）未跑。
