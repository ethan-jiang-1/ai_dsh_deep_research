---
topic: shape-data-and-evals-adoption
intent: 完成 M1.1–M1.4 的源码级深度设计与最终拍板，给出唯一架构路径、防误伤边界、12 处同步面清单与完整先红后绿测试/流程计划
---

# 主线 1 & 2（v2 挖透定性）：智能体左头 Schema、内容绑定、硬守卫与窄 Host 工具

> 对应 `05-shape-data-and-evals` 的 `input-data-and-schema.md`（智能体四类核心 Schema、`git patch-id` 内容绑定）与 `delegation-and-state-schema.md`（`build-the-lever` 与拉停产线）。
> 本稿已对全仓相关源码与 `vendor/dsh`（只读）逐行核验完毕，每项均给出**明确拍板结论 + 精确技术设计 + 完整测试与迁移计划**。

---

## 〇、主线 1 & 2 最终拍板摘要

| 编号 | 子项 | 拍板 | 核心依据 |
|---|---|---|---|
| **M1.1** | `review/readiness.json` 内容哈希绑定 | **✅ 做（唯一路径 β）** | Critic 专属窄工具 `review_submit_readiness` + `readiness.json` v3（`finalSha256`/`finalRef`）+ `[guard:readiness-tool-only]` 禁裸写；`READINESS_BINDING_CONTRACT_DATE` 断代保历史 v2；零改 `content/manual.md` 可 100% keyless 交付 |
| **M1.2(a)** | `ask_user_question` 运行期硬守卫 | **🟡 局部做（4 条零误伤）** | 仅硬拦：①误传 `wait`/`wait_seconds` ②HITL2 缺 `timeout: -1` ③计划卡/HITL2 缺结构化 `id` ④非 `quick_factual` 连 `review.md`+`readiness.json` 全缺发 HITL2；**绝不拦 `FAIL` 3 轮超界升级或 200 字** |
| **M1.2(b)** | `subagent` 派发前置拉停 | **❌ 不做（否决）** | 必炸 `team-preflight.e2e.ts:155-162`、`subagent-team-orchestration.spec.ts:103-112` 并误伤 `quick_factual`/`wave-execution-probe` |
| **M1.2(c)** | `artifactOwnerRestriction` 补齐 | **🟡 局部做** | 仅把 `topics.md`/`plan.md`/`plan/**`/`findings.md`（+ M1.4 协同后的 `journal.md`）并入顶层 `lead`；**不做** `leads.md`/`evidence/*.md` 硬锁（多合法写者且 `critic`/`method-editor` 已 100% 拦死） |
| **M1.2(d)** | `inspectWrittenArtifact` 补齐与口径对齐 | **✅ 全做** | 5 个纯无 IO 校验核下沉 `src/lib/`（拆 `plan-core.ts` 进 `shared`），`checks/lib/gates/*` 直接复用零双份代码 |
| **M1.3** | 4 个候选窄 Host 工具 | **🟡 2 做 / 1 延后 / 1 否决** | **做**：`review_record_verdicts` + `bundle_freeze_delivery`（Lead 专属，净删 ~900 字散文）；**延后**：`bundle_stats`；**否决**：`bundle_append_log` |
| **M1.4** | `journal.md` / `## Decisions` 与 Critic 白名单冲突 | **🟡 局部做（方案 ②）** | 实证非 Lead 零写 `journal.md`、前端零消费、`CRITIC_ALLOWED` 排除是有意安全收口（BUG-569/776）、代码早已全是尾部追加 → 正式定性 `owner: lead` + 统一尾部追加；与 `content/manual.md` 单次改动合批 |

---

## 一、M1.1：`review/readiness.json` 内容哈希绑定（唯一路径 β 完整设计）

### 1.1 现网漏洞与两道硬约束
1. **漏洞实证**：`review-readiness.ts:289` 的 v2 闭集无 `finalSha256`/`finalRef`；`validateSingleBundlePresent`（`guards/policy.ts:654-725`）与 `deliveryGate`（`node-gate-delivery-gate.ts:44-103`）均不校验 `final/vN.md` 是否等于 Critic 过审的 `final.md`；且顺带查出 `presets/critic/skills/adversarial-review/SKILL.md:141` 误让无 bash 的 Critic 先跑 `date -Iseconds`。
2. **因果硬约束（`final/readable.md` 不入绑定哈希）**：`reader-final/SKILL.md:8-15` 与 `lead.patch.yml:27` 锁定 Critic 签发 `PASS` 在先、Lead 生成 `final/readable.md` 在后。读者版防篡改继续归门 C（`node-gate-reader-gate.ts`）+ `delivered.json` + M1.3 `bundle_freeze_delivery`。
3. **断代硬约束（绝不升 `run.md` `SCHEMA_VERSION`）**：`schema-scan-core.ts:28,81` 规定 `schema < SCHEMA_VERSION` 直接判 RED；把 `SCHEMA_VERSION` 从 `2` 升到 `3` 会让全仓历史 `schema: 2` 归档与 `showcase-home` 集体爆红。

### 1.2 三路径对比与拍板
- **路径 α-改原件（`post-execute` 静默回写 `readiness.json`）**：否决——违背 DSH `Model-visible ⟺ logged` 与 `fs-observation-policy`。
- **路径 γ（事件序/mtime 替代内容哈希）**：否决——无法防 `final/vN.md` 拷贝私改、`node-gate` 不扫 Critic 日志、`remote.workspaceFiles` 无 mtime、重启/归档不可移植。
- **路径 α-侧车（`review/.readiness-binding.json`）**：次优否决——`post-execute` 写盘外侧车仍违背 `Model-visible ⟺ logged`，事实撕裂成两文件，且无法顺带根治 Critic 手写 JSON 格式错与 `date -Iseconds` 幻觉。
- **路径 β（唯一采纳：`review_submit_readiness` 窄工具 → `readiness.json` v3）**：单工具同时消灭 5 类故障（审后改稿、`final/vN` 拷贝漂移、假时间戳、手写 JSON 重复键/未知键/BUG-872、与 `review.md` 散文矛盾），完全对齐 `method-library-tool.ts` 范式，且 `snapshots/replay/research-face/critic/session.v4.jsonl` 零 `tool/call`，只需 **keyless** `--refresh-sidecars`。

### 1.3 精确技术设计
1. **纯判据层（`src/lib/review/review-readiness.ts` + `src/domain.ts`，零 `node:*` 导入）**：
   - 保留 v2 解析（历史兼容，禁带 `finalSha256`/`finalRef`）；新增 v3 闭集 `['version','readiness','conditional','round','at','counts','finalSha256','finalRef']`（`PASS` 必填 64 位小写 hex `finalSha256`、`round` 与 `at` 必填，`FAIL` 时 `finalSha256` 可选）；
   - 新增全仓唯一纯核 `verifyReadinessFinalBinding({ declaration, actualFinalSha256, targetLabel?, targetVersion? })` 返回 `bound | not_applicable` 或 `legacy_unbound | final_unreadable | hash_mismatch | version_mismatch`，经 `domain.ts` 统一导出。
2. **Critic 专属窄工具（`src/review-readiness-tool.ts`，仅挂 `presets/critic.patch.yml`）**：
   - 工具名 `review_submit_readiness`，入参 `{ bundle?, readiness: 'PASS'|'FAIL', conditional?, round, counts }`；
   - 写前全验（零脏盘）：`resolveAssemblyCaller` 验 `preset === 'critic'` → `safeWorkspaceFilePath` 拒越界/symlink/hardlink → 读 `review.md` 验存在且不与 `args.readiness` 矛盾 → `PASS` 验 `critical===0 && unverified===0` 与 `final.md` 非空 → Host 算 `final.md` 原始字节 `sha256`、取 `claims.json` `finalRef`、填 `new Date().toISOString()` → `writeWorkspaceFileAtomic` 原子落盘 v3 `review/readiness.json`（带 `presentCall`/`output.render`）。
3. **运行期与离线闭环**：
   - `guards/policy.ts:375`：`CRITIC_ALLOWED_BUNDLE_REL_RE` 收窄为 `/^review\.md$/i`；新增 `READINESS_BARE_WRITE`（`[guard:readiness-tool-only]`）禁止任何角色裸写 `review/readiness.json`；
   - `validateSingleBundlePresent` 接入 `verifyReadinessFinalBinding` 核验 `final/vN.md`（非 `quick_factual` 任何非 `ok` 含旧 v2 一律拦截；`quick_factual` 无 `readiness.json` 继续豁免，有 v3 但哈希失配则拦截）；
   - **`polish` 与 rerun v2**：绝不开 `polishExemption` 后门；交付前「改说法」改动 `final.md` 须 Critic 轻量复核并重调 `review_submit_readiness(round+1)`；因校验对象是 `final/v<latest>.md`，已交付 `v1` 不受后续草稿编辑误红，rerun `v2` 未重审必命中 `hash_mismatch` + `version_mismatch`；
   - **离线门禁与五面联动**：
     - `checks/lib/shared/node-gate-contracts.ts` 新增 `READINESS_BINDING_CONTRACT_DATE`：v3 永不豁免；旧 v2 按 `epochDateOf(bundleDir)` 断代，早于契约日判 `PRE-CONTRACT`（保历史归档与 `showcase-home`），晚于等于契约日判 RED；
     - `src/client/` 经 `parseReadinessDeclaration` 零改动兼容 v2/v3；
     - `mcp/src/artifacts.ts` 对 v3 PASS 核 `finalFiles.audit` 哈希，失配降级 `'conflict'` 阻断 `HitlResolver` 自动定稿；`mcp/src/fake-runner.ts` 输出 v3；
     - `tools/channel/hitl-answer.ts:253` 交付代答闸加核 `final.md` 哈希，失配自拒。
   - **同 diff 删散文**：删除 `presets/critic/skills/adversarial-review/SKILL.md:125-148` 手写 JSON 规范与错误 `date -Iseconds`（净减 ~20 行），**保持 `content/manual.md` 不动**以 100% keyless 完成交付。

### 1.4 M1.1 完整测试与验证计划
- **先红后绿测试矩阵**：
  1. `tests/run/gates/readiness-declaration.spec.ts`：v3 PASS/FAIL 正反例、64-hex/未知键/重复键/BUG-872 拒收、v2 兼容、`verifyReadinessFinalBinding` 全六分支；
  2. `tests/pack/contract/host-tool-pipeline.spec.ts`（并入现件控文件数）：`review_submit_readiness` 正常签发、非 Critic 拒收、`review.md` 矛盾拒收、`final.md` 缺/symlink 拒收、真 `AgentLoop` V4 事件验证；
  3. `tests/pack/guards/guards-effect.spec.ts`：Critic 裸写 `readiness.json` 必拦（同步更新既有 5 行旧断言）、审后改 1 字节必拦、拷贝篡改 `final/v1.md` 必拦、`polish` 重签后放行、rerun `v2` 未重审必拦、`quick_factual` 双态；
  4. `tests/run/gates/node-gate-delivery.spec.ts`：v3 永不豁免、v2 早于契约日 `PRE-CONTRACT`、v2 晚于等于契约日 `RED`；
  5. `tests/vendor/{export-shape,loader-composition}.vendor.spec.ts`、`mcp/tests/unit/hitl-resolver.spec.ts`、`tests/run/channel/ask-drive.spec.ts`；`tests/fixtures/showcase-home/` 故意保留 v2 作历史断代活样本。
- **验证梯队（100% keyless）**：`pnpm --filter dsh-deep-research-pack build` → `render-overlay` → `pnpm docs:gen` → `record-skill-golden` → `snapshot-replay.entry.ts --scenario critic --refresh-sidecars` → `pnpm verify && pnpm test && pnpm typecheck && pnpm dup` → `DSH_SMOKE_REAL=1 preset.e2e.ts` → `run-accept.e2e.ts` → `release.entry.ts --install-only`。

---

## 二、M1.2：运行期硬守卫前移与口径对齐（精确防误伤方案）

### 2.1 M1.2(d) `inspectWrittenArtifact` 补齐 5 类工件（全做，单源下沉）
下沉 5 个零 IO / 零 `node:crypto` 纯核至 `packages/deep-research-pack/src/lib/`（`faces.json` 全记 `shared`），`checks/lib/gates/*` 直接复用消除双份代码：
1. `src/lib/run/protocol-schema.ts`（自 `protocol-core.ts` 迁 `validateProtocol`）：`policy.ts` 仅对 `level === 'red'` 发 `[guard:protocol-schema]`；`protocol-fold.ts#decodeProtocol` 保留宽读面给驾驶舱兼容旧场。
2. `src/lib/run/verdicts-schema.ts`（自 `verdict-audit-core.ts` 迁 `parseVerdicts`/`parseRawVerdicts` 及 `raw↔verdicts` 一致性核）：校验 `r<N>` 与 `round` 一致、`round <= 2`、`batches[].preset === 'critic'`，发 `[guard:verdicts-schema]`。
3. `src/lib/run/readable-schema.ts`（自 `node-gate-reader-gate.ts` 迁门 C 六节/4500 字/180 行/禁 `[来源:`/`evidence/`/`drt_/`/首段指针校验）：区分 `readable.md`（指 `final.md`）vs `readable-vN.md`（指 `final/vN.md`），发 `[guard:readable-format]`。
4. `src/lib/run/topics-schema.ts`（自 `findings-core.ts` 迁 `parseTopicsReport`）：校验 `scope_role`/`lens`/`must_answer`/`depends_on` 环，发 `[guard:topics-format]`。
5. `src/lib/plan/plan-core.ts` + `plan-validate.ts`（**关键发现**：原 `plan-index.ts` 引了 client-only `i18n.ts`，须先抽无 i18n 纯核 `plan-core.ts` 进 `shared` 与 `tsconfig.host.json`，再迁 `plan-gate.ts` 无 fs 校验）：初写 `task_id: —` 合法放行，只纠表畸形/环/悬空 dep/非法 `kind`/`depth`/缺图版本/缺 `## 剩余工作`，发 `[guard:plan-format]`。

### 2.2 M1.2(a) `ask_user_question` 硬守卫（局部做，仅 4 条零误伤）
核查 `vendor/dsh/packages/interaction/tool-ask-user/src/timed.ts:13-154` 真实 Schema（仅 `questions` 与 `timeout`，无 `wait`）及 `mcp/src/hitl-resolver.ts:119-125`（只认结构化 `question.id`）：
- **硬拦 4 条（`ASK_USER_GUARD_DENIED`）**：①顶层含 `wait`/`wait_seconds`；②`classifyHitlCard === 'hitl2_delivery'` 且 `timeout !== -1`；③`hitl1_plan` 缺 `id: "hitl1_plan"` 或 `hitl2_delivery` 缺 `id: "hitl2_delivery"`（同 diff 在 `lead.patch.yml:40` 与 `synthesis/SKILL.md:33` 补明）；④`hitl2_delivery` 在唯一可定位的单 bundle、非 `quick_factual` 且 `review.md` 与 `readiness.json` **两者全缺**时硬拦（多 bundle 未绑定时 fail-open 放行）。
- **绝不硬拦**：`readiness: FAIL` 发 HITL2（3 轮超界升级与 `unverifiable` 合法升级必需）、200 字卡面限制、`clarification` / `hitl1_intake` 问数（兼容 `client-hitl.entry` 与 `defaults-probe`）。

### 2.3 M1.2(b) & M1.2(c) 裁决
- **M1.2(b) `subagent` 前置拉停 → 否决**：会直接炸掉 `team-preflight.e2e.ts:155-162`、`subagent-team-orchestration.spec.ts:103-112`、`quick_factual`、`wave-execution-probe.ts:102-115` 与 depth-2 worker。
- **M1.2(c) `artifactOwnerRestriction` → 局部做**：仅把 `topics.md`/`plan.md`/`plan/**`/`findings.md`（以及 M1.4 落地后的 `journal.md`）并入顶层 `lead` 独占（同 diff 修正 `guards-effect.spec.ts:688,1832` 两处旧单测 actor，复用 `isTopLevelLead` 不触发 `role-list-sync`）；不锁 `leads.md`（`research-worker` 合法写）与 `evidence/*.md`（多合法写者且 `critic`/`method-editor` 已全拦）。

---

## 三、M1.3（窄 Host 工具）与 M1.4（`journal.md` 冲突）最终拍板

### 3.1 M1.3 4 个候选工具逐一裁决
采用独立子路径 `dsh-deep-research-pack/research-tools`（**仅挂 `presets/lead.patch.yml`**，零跨角色泄漏）：
1. **`review_record_verdicts` → ✅ 做（Batch 4）**：复用 `ctx.sessionQuery.observeSession(sessionId, { projectionMode: 'none' })`（live/cold 统一读面，`src/index.ts:243` 已在用）→ 核验 `durableAgentPresetOf === 'critic'`、`delegationDepth >= 1`、`parentSession === exec.agent.session.id`（防跨 run 重放）、零写工具调用 → 无损提取 `batches[].raw` 并 `parseRawVerdicts` 拆解计数 → 原子写不可覆写的 `review/verdicts-r<round>.json`。同 diff 删 `synthesis/SKILL.md:25-32` ~550 字散文。
2. **`bundle_freeze_delivery` → ✅ 做（Batch 4）**：~150 LOC 零新依赖；按 `validatePresentGuard` 同口径前置验盘 → 原子复制不可变 `final/vN.md` → 自动修正 `final/readable.md` 首段 `对应 canonical: final/vN.md` 并过门 C 后写 `final/readable-vN.md` → 校验并复制 `final/brief-vN.json` → 返回排好序的 `presentFiles`（读者版首位）。同 diff 删 `reader-final/SKILL.md` 与 `synthesis/SKILL.md` ~350 字散文。
3. **`bundle_stats` → ⏸ 延后（Wave 2 之后再评）**：Lead 侧统计已被工具 1 覆盖，Critic 侧痛点已归 M1.1 `review_submit_readiness`。
4. **`bundle_append_log` → ❌ 否决**：两路独立核查交叉证伪——非 Lead 角色无写 `journal.md` 指令、前端零消费 `journal.md`、全角色挂工具会膨胀 6 个 profile 并迫使 4 角色重录 `snapshot-replay`。

**M1.3 必须同步的 12 处接线清单**：① `package.json` `exports`+`files`；② `locale-research-tools/{en,zh}.json`；③ `checks/lib/repo/shipped-surface.ts:276` `ALLOWED_TOP_LEVEL`；④ `tests/pack/contract/package-contract.spec.ts:78` `metaTargets.length`（随新增导出数同步）；⑤ `tools/record/record-type-closure.ts` 刷新 `type-closure.json`；⑥ `tsdown.config.ts` + `tsconfig.host.json`；⑦ `tests/{pack/contract,vendor}/export-shape*.spec.ts`；⑧ `export-jsdoc`（入口只导 `name/inject/apply`）；⑨ `tools/record/research.overlay.yml`；⑩ `snapshots/replay/research-face/lead/` 侧车刷新；⑪ `pack-lint` / `pack-deps` / `faces.json`；⑫ `defineTool` 的 `presentCall` 走 `card: 'generic'`。

### 3.2 M1.4 `journal.md` / `## Decisions` 冲突（局部做：方案 ②）
- **实证真相**：① 全仓仅 Lead 与 ops（HITL 挂起期，互斥）写 `journal.md`，非 Lead 零写指令，`src/client/` 零消费；② `CRITIC_ALLOWED_BUNDLE_REL_RE` 排除 `journal.md` 是 BUG-569/776 有意安全设计；③ 代码侧 `hitl-provenance.ts:125,187,199` 与 `run-dashboard-core.ts:328` 早已全是**尾部追加**，唯独手册文案写着「最新在上 / 顶部 3–5 条」。
- **精确外科修改（与 Batch 4 合并做单次 `content/manual.md` 快照重录）**：
  1. `content/manual.md:23,52,106-116`：`journal.md` 正式定性 `owner: lead（+ ops 代答）`，`journal.md` 与 `## Decisions` 统一为「尾部追加（最新在下）」，补进 `§事实的 owner` 表；
  2. `content/generic/state-and-recovery.md:18,21`、`checks/lib/shared/run-receipt.ts:123`、`tests/run/gates/run-receipt.spec.ts:254`、`content/templates/run/question.md:74`、`presets/lead.patch.yml:19`、`synthesis/SKILL.md:45` 同步改为「尾部追加 / 尾部 3–5 条（旧场兼看顶部）」；
  3. 同步将 `journal.md` 并入 `LEAD_OWNED_DELIVERY_REL_RE`（同步更新 `guards-effect.spec.ts:1833`）。

---

## 四、推荐分卡实施与测试总览

| 批次 | 推荐 Issue 切片 | 核心测试与验收 | 快照影响 |
|---|---|---|---|
| **Batch 1** | **Issue #3：M1.1 路径 β**（`review_submit_readiness` + v3 哈希绑定 + 断代 + 5 面联动） | §1.4 全部 7 组先红后绿 + `preset.e2e` + `run-accept.e2e` + `release.entry --install-only` | 仅 `critic` **keyless** `--refresh-sidecars` |
| **Batch 2** | **Issue #4：M1.2(d)**（5 纯核下沉 `src/lib/` + 写后纠偏口径对齐） | `guards-effect.spec.ts` + `host-tool-pipeline.spec.ts` 覆盖 5 工件红/绿 + 模板豁免负控 | 零影响 |
| **Batch 3** | **Issue #5：M1.2(a+c)**（`ask_user_question` 4 条硬守卫 + Lead 独占 4 类文件） | 红例 5 条 + 绿例 4 条（含 `FAIL` 超界升级、`quick_factual`、`client-hitl`、`defaults-probe` 防误伤） | 零影响（`lead.patch.yml` 文案留 Batch 4 一起改） |
| **Batch 4** | **Issue #6：M1.3 双工具 + M1.4 方案 ②**（`review_record_verdicts` + `bundle_freeze_delivery` + 删 ~900 字散文 + `journal.md` 口径统一） | 新增 `research-tools.spec.ts`（11 项负控 + 真 `auditClaimVerdicts`/`readerGate` 绿）+ `preset.e2e` + `pack.e2e` | `content/manual.md` 单次窗口重录 5 角色 + 刷新 `lead` 侧车 |

## 五、什么会改变本结论

- 若 Batch 4 上线 2 枚 Lead 窄工具后，在真实 run 中发现工具选择首次命中率下降（`first-attempt.ts` 退化），应立刻回退 `bundle_freeze_delivery` 并仅保留收益最高的 `review_record_verdicts` 与 `review_submit_readiness`；
- 若 M1.1 落地后 Critic 仍频繁写错 `counts` 四值（且 `review_submit_readiness` 未自动从 `verdicts-r<N>.json` 回填），应在 `review_submit_readiness` 内增加盘上 `verdicts` 计数一致性交叉校验，而不是另起独立 `bundle_stats` 工具。
