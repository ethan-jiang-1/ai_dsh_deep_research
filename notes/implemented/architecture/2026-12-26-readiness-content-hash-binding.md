# Agent Note: `review/readiness.json` v3 内容哈希绑定与 Critic 窄工具 `review_submit_readiness`（M1.1 路径 β）

Status: implemented

## Problem

现网 `review/readiness.json` v2 闭集仅含 `version/readiness/conditional/round/at/counts`，缺少对过审终稿内容的密码学绑定：
1. Critic 签发 `PASS` 后，Lead 原位改 `final.md` 或在拷贝 `final/vN.md` 时私改内容，`guards`（`validateSingleBundlePresent`）与 `node-gate` 门 A（`deliveryGate`）均不会使旧 `PASS` 失效；
2. 无 bash 权限的 Critic 被旧版 `presets/critic/skills/adversarial-review/SKILL.md` 指示运行 `date -Iseconds` 并手写 JSON，持续制造假时间戳、重复键、自创键与 `review.md` 散文矛盾；
3. 历史 `schema: 2` 归档与 `tests/fixtures/showcase-home/` 必须在零破坏前提下继续只读兼容（不能把 `run.md` `SCHEMA_VERSION` 升为 3，否则全仓历史归档在 `schema-scan` 集体报红）。

## Decision

采纳 **路径 β（Critic 专属 Host 窄工具 `review_submit_readiness` + `review/readiness.json` v3 内容哈希绑定）**：

- **纯判据单源（零 `node:*` 导入，Client/Host/Checks/MCP 共用）**：
  - [review-readiness.ts](../../../packages/deep-research-pack/src/lib/review/review-readiness.ts) 保留 v2 历史兼容（禁带 `finalSha256`/`finalRef`），新增 v3 闭集（`round`/`at` 必填，`PASS` 必填 64 位小写 hex `finalSha256`，可选安全整数 `finalRef`），并新增全仓唯一纯核 `verifyReadinessFinalBinding`（返回 `bound`/`not_applicable` 或 `legacy_unbound`/`final_unreadable`/`hash_mismatch`/`version_mismatch`），经 [domain.ts](../../../packages/deep-research-pack/src/domain.ts) 统一透出。
- **Critic 专属窄工具（[review-readiness-tool.ts](../../../packages/deep-research-pack/src/review-readiness-tool.ts)）**：
  - 仅挂载于 [critic.patch.yml](../../../packages/deep-research-pack/presets/critic.patch.yml)（绝不进根 `cordis.patch.yml`，防跨 preset 泄漏），经 `./review-readiness-tool` 导出并补齐 `locale-review-readiness/{en,zh}.json`、`type-closure.json` 与发布白名单；
  - 写前零脏盘全验：`resolveAssemblyCaller` 校验 `preset === 'critic'`、`safeWorkspaceFilePath` 拒越界/symlink/hardlink、`review.md` 存在且与参数无冲突、`PASS => critical===0 && unverified===0` 且 `final.md` 非空，由 Host 计算 `final.md` 原始字节 SHA-256、读取可选 `claims.json` `finalRef`、填 UTC `at` 并经 `writeWorkspaceFileAtomic` 原子落盘 v3；schema:2 非 quick 的 PASS 还须按已批准 `protocol.gates` 的 claim 策略过前置（2026-12-27 加固）；
  - 同 diff 删除 `presets/critic/skills/adversarial-review/SKILL.md` 手写 JSON 模板与错误 `date -Iseconds` 指令，并保持 `content/manual.md` 零改动以实现 100% keyless 交付（仅刷新 `critic` 侧车）。
- **五面运行与离线闭环 + 历史断代**：
  - `guards`（[policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts) + [index.ts](../../../packages/deep-research-pack/src/guards/index.ts)）：收窄 `CRITIC_ALLOWED_BUNDLE_REL_RE = /^review\.md$/i`，新增 `READINESS_BARE_WRITE`（`[guard:readiness-tool-only]`）禁止任何角色裸写 `review/readiness.json`；`validateSingleBundlePresent` 接入 `verifyReadinessFinalBinding` 核验 `final/vN.md`（不设 `polishExemption` 后门；`quick_factual` 无声明继续豁免、有 v3 但失配必拦）；
  - `node-gate`（[node-gate-contracts.ts](../../../checks/lib/shared/node-gate-contracts.ts) + [node-gate-delivery-gate.ts](../../../checks/lib/gates/node-gate-delivery-gate.ts)）：新增 `READINESS_BINDING_CONTRACT_DATE = '2026-12-26'` 与 `isPreReadinessBindingContract`（基于 `deliveryDate(bundleDir)`，即 final 文件 mtime 族；`run.md` 的 `created` 不再豁免，见 [交付前 claim 覆盖与 legacy 断代加固](../../archived/bug-fix/2026-12-27-delivery-claim-coverage-and-readiness-legacy-date.md)）——v3 失配永不豁免一律 `RED`，历史 v2 早于契约日判 `PRE-CONTRACT`（保 `showcase-home` 等旧归档）、契约期内判 `RED`；
  - `mcp`（[artifacts.ts](../../../mcp/src/artifacts.ts) + [fake-runner.ts](../../../mcp/src/fake-runner.ts)）：v3 PASS 失配降级 `verdict: 'conflict'` 阻断 `HitlResolver` 自动定稿；
  - `hitl-answer`（[ask-drive.ts](../../../checks/lib/channel/ask-drive.ts) + [hitl-answer.ts](../../../tools/channel/hitl-answer.ts)）：交付代答闸加核 `final.md` SHA-256，失配默认自拒；
  - `src/client/` 经 `parseReadinessDeclaration` 零改动无缝读取 v2/v3。

## Alternatives considered

- **路径 α（`tools/post-execute` 静默改写 `readiness.json` 或写侧车）**：否决——违背 DSH `Model-visible ⟺ logged`，且无法消灭 Critic 手写 JSON 与 `date -Iseconds` 幻觉。
- **路径 γ（依赖事件序或文件 mtime 替代内容哈希）**：否决——无法拦截 `final/vN.md` 拷贝私改、`remote.workspaceFiles` 无 mtime，且跨机归档不可复验。
- **将 `final/readable.md` 纳入 `readiness.json` 哈希或升 `run.md` `SCHEMA_VERSION` 至 3**：否决——因果上 Critic PASS 在先、`readable.md` 生成在后（读者版由门 C 与 `delivered.json` 守卫）；升 `SCHEMA_VERSION` 会击穿 `schema-scan-core.ts` 历史归档兼容。

## Consequences

- **全档 keyless 实证全部绿灯**：
  - 单元与契约回归：`pnpm test` 431/431 文件、3,634/3,634 用例全绿（覆盖 v3 解析与 `verifyReadinessFinalBinding` 六分支、`review_submit_readiness` 拒收/真 `AgentLoop` V4 事件、`READINESS_BARE_WRITE`、1 字节篡改/拷贝篡改/polish 重签/rerun v2/`quick_factual` 双态、`deliveryGate` 断代、`mcp` conflict 阻断与 `hitl-answer` 自拒）；
  - 静态与结构门禁：`pnpm verify` 68/68、`pnpm typecheck:noemit` 全 6 份 tsconfig、`pnpm lint`、`pnpm dup`（0 克隆）全绿；
  - 快照与真挂载冒烟：`snapshot-replay.entry.ts --read-only --layers a,b` 5/5 场景全绿、`DSH_SMOKE_REAL=1 preset.e2e.ts` 全绿、`run-accept.e2e.ts` 全绿（并现场揪出 case ⑦ 写后改稿真漏洞）、`release.entry.ts --install-only` 干净室双检全绿。
- **后续耦合**：`polish` 改稿后须由 Critic 轻量复核并重调 `review_submit_readiness(round+1)`；`content/manual.md` 仍保持零改动，留待 M1.3+M1.4 单次重录窗口合批更新。
