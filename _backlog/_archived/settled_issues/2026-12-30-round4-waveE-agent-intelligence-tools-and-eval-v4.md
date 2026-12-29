---
status: 已结
opened: 2026-12-30
---

# 推敲：Round 4 Wave E — 智能体认知工具、双语门 C、窄工具闭环、提示词瘦身与诚实 Eval v4

> 立卡：2026-12-30 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Wave E Agent Note](../../../notes/implemented/feature/2026-12-30-round4-waveE-agent-intelligence-tools-and-eval-v4.md)（业务验收 owner：用户；技术证据：本卡验收命令、DeepSeek 实跑报告与 Fresh-Context 双轴审查）
> 来源：承接 [what-and-eval-not-how-round4](../../research/what-and-eval-not-how-round4/README.md) 与 [Pass-2 四路红队核验与可执行蓝图](../../research/what-and-eval-not-how-round4/2026-12-30-red-team-verification-and-deep-blueprint.md)（拍板 `F1=A, F2=A, F5=A, F6=A`）；吸收 [Wave D 后续卡](../../issues/2026-12-29-waveD-followup-eval-and-delivery-gaps.md) 的 3 处评测器边角、HTML-after-PASS 写守卫政策与 336 KB 盲审包替代（跨厂商 `exit 2` 与人类盲审签字仍留该卡）。

**问题与期望结果：** 三场真实大 run 的 80 项 Report Critic 问题中 56.3%（45/80）消耗在半改漂移与公文记账上，而真正的认知硬错（跨年分母通胀、计数/排名不等式、僵尸 TODO）穿透了 3 轮 Critic 进入终稿；同时门 C 死锁 6 个中文 H2 与 4,500 字符上限导致英文交付受阻，三大窄工具缺口妨碍封锁裸写，提示词仍残留过程 HOW、未裁切手册与开发代号，Eval v3 存在 `evidence_excerpt` 泄题、零遥测与 336 KB 不可签字盲审包。本波将实现：双语门 C 与 `plan.md` 6 列极简表、先升级三支窄工具再封锁裸写、`research_calc` / `bundle_preflight` / `render_report_html` 三支确定性认知工具与 PASS 前派生视图守卫、运行态提示词瘦身与 8 支核心技能打磨、以及 Eval v4（7+1 硬题、遥测、4 分类校准与精简盲审简报）。
**当前情况：** `HEAD eb66fdcd`；Pass-2 四路红队核验已完成，全部 6 处施工暗雷（门 C `BUG-468`、英文 `freeze-tool`、6 处窄工具死锁、`plan.md` 6 列兼容等）均已源码证实。
**未决问题：** 非 DeepSeek 跨厂商凭据仍受配额/403 限制，缺 key 一律维持诚实 `exit 2 / NOT-RUN`。
**下一步：** 按 E1→E5 垂直 TDD 切片落地（每片 `<= 25` 文件），经 Fresh-Context 双轴（Spec + Standards + RS7）审查、全量验证与 DeepSeek 实跑后出 Note 归档并无缝转入 Wave F。

## 已知与未决

- **历史 ADR 与否决边界核对：** 核对 `docs/contracts/review-standards.md`（RS1–RS7）、`docs/contracts/approval-ux.md`（零审批 UX）、`notes/rejected/` 与活跃 `notes/implemented/feature/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md`；不改 `vendor/dsh/`、`checks/root-layout.json` 与 `final-target.ts#FINAL_FAMILY_RELATIVE`（避免劫持 V6.1 原生 HTML 预览），不向 `lib/client.js` 引入 Zod。
- **RS7 反 Goodhart 宪章：** 禁靠放宽判分器、喂题面提示或改弱负控凑绿；Eval v4 与 4 分类校准若暴露真缺陷，一律修 pack 根因或如实落账；缺异源凭据禁伪造 Mock 或 `n=1`。

## 方案与取舍

- **E1（F1 + F2b）**：`readable-schema.ts` 双语指针/权威声明/软化 6 节硬锁/按语言区分篇幅上限/双语 `criticalRelapseIssues` 开头窗口；`freeze-tool.ts` 双语 `CANONICAL_HEADER_POINTER_RE`；`plan-validate.ts` 与 `plan-gate.ts` 瘦身为 6 核心列（`id | kind | question | owner_role | deps | task_id`），退役 `budget` 列与强制 `## 剩余工作`（保留向后兼容 12 列旧表）。
- **E2（F2a）**：先升级 `evidence_write_card`（`kind: 'gap'`、同 URL 跨轮覆写、修复误删 HTTP provenance bug、同步 `lens-fanout.js`）、`leads_commit_index`（允许 `research-worker`、`mode: 'merge'`、保留全部非 `## 方向:` 节）、`findings_commit_index`（多行 `note`、`extra_sections`、自动计算/校验 `lens_gaps`）；再封锁裸写（豁免 `evidence/_failed.md`）并将 `artifact-codec.ts` 从 `7 → 4`。
- **E3（F6）**：新增 `research_calc`、`bundle_preflight`、`render_report_html` 并扩充 `research-tools.ts` 模式至 `lead | scout | analyst | critic | worker`；增加 PASS 前写 `final/readable.md` / `final/*.html` 的 Host 守卫与 `present` 伴随 HTML 校验。
- **E4（提示词瘦身）**：扩充 `manual-filter.ts` 覆盖 `scout`/`analyst`/`critic`；迁出 `wave-execution` 至 `workers/skills/`；移除粉红大象禁令、`hashlib/sha256` 禁令与开发代号；统一 `改说法` 口径并打磨 8 支核心技能；刷新 `skill-golden` / `docs:gen` / 快照 pin。
- **E5（F5）**：`judge-calibration.ts` 增查 `evidence_excerpt` 泄题并输出 4 分类精确率；修 Wave D 3 处评测器边角；新增 `tests/fixtures/eval-v4/cases.json`（7+1 题）、`v4-e2e-01`、token/cost/turn 遥测与精简 8–10 题盲审 A/B 简报（`<= 35 KB`），并实跑 DeepSeek 留证。

## 判据形状

- **权威事实：** `readable-vN.md` 首段双语 canonical 指针与正文、`plan.md` 6 核心列节点表、Host 窄工具写入的 `evidence/*.md` / `leads.md` / `findings.md`、`review/readiness.json`（v3 PASS 绑定）与 `final/report-vN.html`（零 JS 确定性静态 HTML）。
- **读取方：** `guards/policy.ts`（运行期单调守卫）、`reader-gate-core.ts`、`plan-gate.ts`、`bundle_preflight` 与 `eval-ai.ts`。
- **坏输入：** 自定义中文/英文标题下复现 CRITICAL 驳回表述或英文绝对词 → 红；英文超 12,000 非空白字符 → 红；`[来源:]`/`evidence/`/`drt_/` 泄漏或无依据数字 → 红；裸写 `evidence/*.md`（非 `_failed.md`）/`leads.md`/`findings.md` → 守卫拒写；Critic PASS 前裸写 `final/readable.md` / `final/*.html` → 守卫拒写；`render_report_html` 在未 PASS 或版本已存在时 → 拒写。
- **旧形态：** 兼容 12 列旧 `plan.md` 与历史 `## 剩余工作`；退役 `artifact-codec.ts` 中 3 条重复正则警察；不再依赖 `evidence_excerpt` 剧透与 336 KB 全量复选框导出。
- **反证：** 覆盖双语 `criticalRelapseIssues`、HTTP provenance 保留、`_failed.md` 豁免、`present` 单独提交 HTML 拒收、XSS 转义、`transcript-audit` 正则 pattern、`producer-fidelity` 句内 `非` 否定及 `eval-v4` 泄题自检负控。

## 验收标准

- [x] E1 落地：双语门 C、`freeze-tool` 双语指针与 `plan.md` 6 列瘦身正负控测试全绿（兼容 12 列旧表）（`52eb8647`）。
- [x] E2 落地：3 支窄工具升级完毕并解除 6 处死锁，随后开启裸写守卫（`_failed.md` 豁免），`artifact-codec.ts` 减至 `4` 类（`a59bdd2f`）。
- [x] E3 落地：`research_calc`、`bundle_preflight`、`render_report_html`（零 `<script>`、转义防 XSS）接入对应角色，PASS 前写派生视图被阻断，`present` 支持伴随 `report-vN.html` 且拒收单独 HTML（`d124106a`、`17c0aae5`）。
- [x] E4 落地：`manual-filter.ts` 覆盖全研究角色，`wave-execution` 迁出 `presets/analyst/skills/`，提示词卫生与 8 支核心技能通过 `content-integrity`、`content-disclosure.spec.ts` 与 `replay-pins`（`b2dd0c0c`、`020cd8b3`、`96b45842`）。
- [x] E5 落地：4 分类校准与 `evidence_excerpt` 反泄题守卫生效；Wave D 3 处边角缺陷修复；Eval v4（7+1）、遥测与精简盲审简报（`34,273 B`）落地并完成去剧透 DeepSeek 实跑（`bbffd11b`、`a7c0b2a5`：`eval-v4` `pack=6/8` vs `schema-only=6/8`、`v4-e2e-01` `PASS` `score=1.00, tokens=762,139`、`critic-calibration` `J=1.00` / 4 分类 `18/24=75.0%`；跨厂商凭据缺席维持 `exit 2 / NOT-RUN`）。
- [x] Fresh-Context 并行双轴审查（Spec + Standards/RS7）完成并修复全部确认的 Blocker/Major（`17c0aae5`、`a7c0b2a5`、`96b45842`）；全量 `build`、`verify` 45/45、`test`（410/411 + `test-index` 3/3 = 411/411）、`test:mcp` 5/5 (118/118)、`typecheck` 5/5、`lint:type-aware`、`lint`、`dup`（0 克隆 / 548 文件）、`release:check`、`mutation.e2e` 40/40 KILLED、`run-accept.e2e`、`pack.e2e`、`client-load.entry.ts --seed`、`snapshot-replay.entry.ts --read-only --layers a,b` 全绿；`lib/client.js` `1,947,632 B`（0 `zod`）且 `lib/types/` 零 Wave E `zod` 泄露。
- [x] 每个提交切片 `<= 25` 文件；Wave E Agent Note 落地并同变更归档本卡。

## 关闭条件

全部验收标准满足、Note 落地并完成双轴审查与全量验证后，更新 `status: 已结`、`可关闭：是`、`去向` 换 live link，并用 `git mv` 归档至 `_backlog/_archived/settled_issues/`；同步更新 `_backlog/issues/2026-12-29-waveD-followup-eval-and-delivery-gaps.md` 注明已吸收项。
