# Agent Note: Lead 确定性双窄工具与 `journal.md` 尾部追加/单写者口径统一（M1.3 + M1.4）

Status: implemented

## Problem

1. 研究角色无 bash 能力，原流程要求 Lead 手工将多个 Critic child 的最终消息逐字抄进 `review/verdicts-r<N>.json`（历史 BUG-493/504 温床）并口算四值计数，定稿时再手吐 `final/vN.md`、`final/readable-vN.md`（手动修正首段 canonical 指针）与 `final/brief-vN.json`，消耗大量提示词散文且易出错；
2. `content/manual.md` 与 `content/templates/run/question.md`、`state-and-recovery.md`、`run-receipt.ts` 长期写着 `journal.md` “所有角色可写、最新在上”，与 `guards` 的 `CRITIC_ALLOWED_BUNDLE_REL_RE`（BUG-569/776）以及代码侧 `hitl-provenance.ts` / `run-dashboard-core.ts` 实际的尾部追加行为自相矛盾。

## Decision

同批落地两枚 Lead 专属确定性窄 Host 工具（同 diff 精简 ~900 字重复搬运散文）并统一 `journal.md` / `## Decisions` 为 `owner: lead` + 尾部追加，把所有涉及 `content/manual.md` 与 `lead.patch.yml` 的改动收口在单次快照刷新窗口：

1. **新增 Lead 专属子路径插件 [research-tools.ts](../../../packages/deep-research-pack/src/research-tools.ts)**（`dsh-deep-research-pack/research-tools`，**仅挂 [lead.patch.yml](../../../packages/deep-research-pack/presets/lead.patch.yml)**，并与 [review-readiness-tool.ts](../../../packages/deep-research-pack/src/review-readiness-tool.ts) 共用 [bundle-target.ts](../../../packages/deep-research-pack/src/host/bundle-target.ts) 消除重复）：
   - **`review_record_verdicts({ bundle?, round, sessions })`**：顶层 Lead 鉴权 → 经 `ctx.sessionQuery.observeSession(id, { projectionMode: 'none' })` 无损读取各 Critic child 会话 → 核验 `durableAgentPresetOf === 'critic'`、`delegationDepth >= 1`、`parentSession === 当前 Lead 会话`（防跨 run 重放）、零 `VERIFIER_WRITE_TOOLS` 调用与全部 critical claim 覆盖 → 复用 `verdicts-schema` 投影与自检后原子写入不可覆写的 `review/verdicts-r<round>.json`，返回精确四值计数；
   - **`bundle_freeze_delivery({ bundle?, version? })`**：顶层 Lead 鉴权 → 按与 `validatePresentGuard` 同口径的前置验盘（含 HITL2 记账、M1.1 v3 `finalSha256` 绑定、`claims.json` `finalRef`、`readable.md` 门 C 与可选 `brief.json` 校验）→ 自动将 `final/readable.md` 首段 `对应 canonical: final.md` 规范化为 `final/vN.md`，原子冻结写入不可覆写的 `final/vN.md` / `final/readable-vN.md` / `final/brief-vN.json`，返回读者版首位的 `presentFiles`；
   - 同步 12 处接线面：`package.json`、`locale-research-tools/{en,zh}.json`、`tsdown.config.ts`、`tsconfig.host.json`、`shipped-surface.ts`、`package-contract.spec.ts`、`semantic-guardrails.test.ts`、`export-shape.vendor.spec.ts`、`loader-composition.vendor.spec.ts`、`research.overlay.yml`、`type-closure.json`。
2. **精简重复散文并统一 M1.4 `journal.md` 方案 ②**：
   - 精简 [synthesis/SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/synthesis/SKILL.md)、[reader-final/SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/reader-final/SKILL.md) 与 [lead.patch.yml](../../../packages/deep-research-pack/presets/lead.patch.yml) 的手工逐字抄写/口算/手动复制散文，并在 `lead.patch.yml` 补明 `id: "hitl1_plan"` / `id: "hitl2_delivery"`；
   - [manual.md](../../../packages/deep-research-pack/content/manual.md)、[state-and-recovery.md](../../../packages/deep-research-pack/content/generic/state-and-recovery.md)、[question.md](../../../packages/deep-research-pack/content/templates/run/question.md)、[run-receipt.ts](../../../checks/lib/shared/run-receipt.ts) 统一 `journal.md` 为 `owner: lead（+ ops 代答）` 且 `journal.md` / `## Decisions` 统一尾部追加（最新在下；恢复读序注明旧场兼看顶部）；
   - [guards/policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts) 将 `journal.md` 并入 `LEAD_OWNED_DELIVERY_REL_RE` 顶层 Lead 独占写守卫。

## Alternatives considered

- **新增全角色 `bundle_append_log` 工具**：否决——实证非 Lead 角色无写 `journal.md` 需求、前端零消费，全角色挂载会膨胀 6 个 profile 并制造不必要工具面。
- **本期同步新增 `bundle_stats` 工具**：延后——Lead 侧统计已由 `review_record_verdicts` 精确回执覆盖，Critic 侧待 M1.1 实跑后再评估是否需要在 `review_submit_readiness` 内做盘面交叉校验。

## Consequences

- **验证证据**：
  - [research-tools.spec.ts](../../../tests/pack/contract/research-tools.spec.ts) 覆盖全部 11 项负控（鉴权、非 critic child、跨 run `parentSession`、child 写工具、坏 JSON、漏覆盖 critical、覆写轮次/版本、缺 HITL2、哈希失配、门 C 违约、symlink 越界）且实测工具输出直接通过离线 `auditClaimVerdicts` 与 `readerGate`；
  - [loader-composition.vendor.spec.ts](../../../tests/vendor/loader-composition.vendor.spec.ts) 与 [export-shape.vendor.spec.ts](../../../tests/vendor/export-shape.vendor.spec.ts) 覆盖真 Loader 挂载与 dispose 洁净；
  - `pnpm verify`、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`（0 克隆）、`snapshot-replay.entry.ts --read-only --layers a,b`、`DSH_SMOKE_REAL=1 preset.e2e.ts`、`pack.e2e.ts` 与 `release.entry.ts --install-only` 全绿。
