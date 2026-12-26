---
status: 已结
opened: 2026-12-26
---

# 推敲：[1/7] `review/readiness.json` v3 内容哈希绑定与 Critic 窄工具 `review_submit_readiness`（M1.1 路径 β）

> 立卡：2026-12-26 ｜ 状态：已结（2026-12-26 交付闭环全绿） ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [readiness-content-hash-binding Note](../../../notes/implemented/architecture/2026-12-26-readiness-content-hash-binding.md)（业务验收 owner：用户；已同变更归档）

**问题与期望结果：** 现网 `review/readiness.json` v2 闭集无 `finalSha256` / `finalRef`，导致 Critic 签发 `PASS` 后，Lead 原位改 `final.md` 或拷贝篡改版 `final/vN.md` 时，`validateSingleBundlePresent` 与 `node-gate` 门 A 均不会使旧 `PASS` 失效；同时现网 `presets/critic/skills/adversarial-review/SKILL.md:141` 误让无 bash 的 Critic 跑 `date -Iseconds`。期望落地路径 β：Critic 通过专属窄 Host 工具 `review_submit_readiness` 提交评审结果，由 Host 自动计算 `final.md` SHA-256 与 `finalRef`、原子落盘 v3 `review/readiness.json`，同时禁止任何角色裸写该文件，并在 `guards`/`node-gate`/`mcp`/`hitl-answer` 五面闭环核验内容哈希（且历史 v2 归档按契约日期无损兼容）。
**当前情况：** 已完成路径 β 全部实现、五面闭环（`guards`/`node-gate`/`mcp`/`hitl-answer`/`client`）、100% keyless 快照侧车刷新与全档验收（`verify` 68/68、`pnpm test` 431/431 文件 3,634 用例、`typecheck:noemit`、`lint`、`dup`、`snapshot-replay --read-only`、`preset.e2e`、`run-accept.e2e`、`release.entry --install-only` 全绿），设计源见 [agent-schema-and-levers.md §一](../../research/shape-data-and-evals-adoption/2026-12-26-agent-schema-and-levers.md)（研究题：[shape-data-and-evals-adoption](../../research/shape-data-and-evals-adoption/README.md)）。
**未决问题：** 无。
**下一步：** 已关闭归档，推进执行序 2/7。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - `docs/contracts/data-model.md`、`docs/contracts/approval-ux.md`、`notes/implemented/architecture/2026-11-11-provenance-hash-contract.md`（禁止无 bash 角色手算 sha256）；
  - `docs/reference/discipline-matrix.md`（`Model-visible ⟺ logged`，否决 `post-execute` 静默改写原件或写盘外侧车）；
  - `notes/rejected/`：无冲突（不改 `vendor/dsh`、不新增纯元数据 L0 门禁）。
- **排除项：** 不将 `final/readable.md` 纳入 `readiness.json` 哈希（因果上 Critic PASS 在先、`readable.md` 生成在后）；不升 `run.md` `SCHEMA_VERSION`（防止全仓历史 `schema: 2` 归档在 `schema-scan` 集体报红）；本卡保持 `content/manual.md` 零改动以 100% keyless 交付（仅刷新 `critic` 侧车）。

## 方案与取舍

1. **纯判据单源（`src/lib/review/review-readiness.ts` + `src/domain.ts`，零 `node:*` 导入）**：双版解析 v2（历史兼容）与 v3（新增 `finalSha256` 64-hex、`finalRef` 安全整数；`PASS` 必填 `finalSha256`/`round`/`at`）；新增全仓唯一核验函数 `verifyReadinessFinalBinding`。
2. **Critic 专属窄工具（`src/review-readiness-tool.ts`）**：仿 `method-library-tool.ts` 仅挂 `presets/critic.patch.yml`，导出 `./review-readiness-tool`；工具 `review_submit_readiness` 写前核验 `preset === 'critic'`、`safeWorkspaceFilePath`、`review.md` 存在且不矛盾、`PASS => critical===0 && unverified===0`、`final.md` 非空非 symlink/hardlink，由 Host 算 `final.md` 原始字节 sha256、读 `claims.json` `finalRef`、填 UTC `at`，经 `writeWorkspaceFileAtomic` 原子落盘 v3。
3. **守卫与五面闭环**：
   - `guards/policy.ts` 收窄 `CRITIC_ALLOWED_BUNDLE_REL_RE = /^review\.md$/i`，新增 `READINESS_BARE_WRITE`（`[guard:readiness-tool-only]`）禁止任何角色用 `WRITE_TOOLS` 裸写 `review/readiness.json`；
   - `validateSingleBundlePresent` 接入 `verifyReadinessFinalBinding` 核验 `final/vN.md`（`quick_factual` 无 `readiness.json` 继续豁免，有 v3 但哈希失配仍拦截）；不设 `polishExemption` 后门；
   - `checks/lib/shared/node-gate-contracts.ts` 增 `READINESS_BINDING_CONTRACT_DATE`：v3 永不豁免，v2 按 `epochDateOf(bundleDir)` 断代（早于契约日 `PRE-CONTRACT`，保留 `tests/fixtures/showcase-home/` 为 v2 活样本）；
   - `mcp/src/artifacts.ts` 对 v3 失配降级 `conflict` 阻断 `HitlResolver` 自动定稿；`mcp/src/fake-runner.ts` 输出 v3；`tools/channel/hitl-answer.ts:253` 核 `final.md` 哈希失配自拒；`src/client/` 经 `parseReadinessDeclaration` 零改动兼容。
4. **同 diff 删散文**：删除 `presets/critic/skills/adversarial-review/SKILL.md:125-148` 手写 JSON 块与错误 `date -Iseconds` 指令（净减 ~20 行）。

## 判据形状

- 权威事实：Host 工具 `review_submit_readiness` 原子落盘的 `review/readiness.json` v3（含 `finalSha256` / `finalRef`）与盘上 `final/vN.md` 原始字节 SHA-256。
- 读取方：`guards/policy.ts`、`checks/lib/gates/node-gate-delivery-gate.ts`、`mcp/src/artifacts.ts`、`tools/channel/hitl-answer.ts`、`src/client/`。
- 坏输入：v3 `PASS` 缺/非法 `finalSha256` / 未知键 / 重复键 / `critical>0` → 解析拒收；裸写 `readiness.json` → `READINESS_BARE_WRITE` 红；`final/vN.md` 差 1 字节或 rerun `v2` 未重审 → `hash_mismatch`/`version_mismatch` 红；新 run 写 v2 → 交付门红。
- 旧形态：早于 `READINESS_BINDING_CONTRACT_DATE` 的历史 v2 bundle 在 `node-gate` 判 `PRE-CONTRACT`；驾驶舱无缝读取 v2/v3。
- 反证：`readiness-declaration.spec.ts`、`host-tool-pipeline.spec.ts`、`guards-effect.spec.ts`、`node-gate-delivery.spec.ts`、`mcp/tests/unit/hitl-resolver.spec.ts`、`ask-drive.spec.ts`。

## 验收标准

1. 先红后绿全量用例通过：`readiness-declaration.spec.ts`（v2/v3 与 `verifyReadinessFinalBinding` 六分支）、`host-tool-pipeline.spec.ts`（`review_submit_readiness` 正反例与真 `AgentLoop` V4 事件）、`guards-effect.spec.ts`（裸写必拦、审后改 1 字节必拦、拷贝篡改必拦、polish 重签放行、rerun v2 未重审必拦、quick_factual 双态）、`node-gate-delivery.spec.ts`（v3 永不豁免 + v2 断代双态）、`vendor/{export-shape,loader-composition}.vendor.spec.ts`、`mcp` `hitl-resolver` 与 `ask-drive.spec.ts`。
2. 刷新全部 keyless 生成物与侧车：`pnpm --filter dsh-deep-research-pack build`、`node tools/record/render-overlay.ts`、`pnpm docs:gen`、`node tools/record/record-skill-golden.ts`、`snapshot-replay.entry.ts --scenario critic --refresh-sidecars` 后无 flag 重跑 `--read-only --layers a,b` 全绿。
3. 全量验证全绿：`pnpm verify`、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`、`DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts`、`node checks/smoke/run-accept.e2e.ts`、`node checks/smoke/release.entry.ts --install-only`。

## 关闭条件

上述 3 条验收标准全部满足，同变更落 `notes/implemented/architecture/2026-12-26-readiness-content-hash-binding.md` 并原地挂链至 `docs/contracts/data-model.md`，同步归档本卡并更新研究题 `产出的卡`。
