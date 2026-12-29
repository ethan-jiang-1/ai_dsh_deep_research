---
topic: 8 工具全生命周期与四面一致性契约规格（v1 首交付 + v2 证据扩张 rerun）
intent: 逐行固化 pack/src、checks/lib/gates、mcp/src 与 client 四个面对 8 支窄工具、守卫与重跑链路的完整根因与最小一致修复规格，让 Wave A/B1 零猜测施工
---

# 8 工具全生命周期与四面一致性契约规格（v1 + v2 rerun）

> 取证基线：`HEAD 1bceb60e`。覆盖 4 个面：`packages/deep-research-pack/src/`（8 支窄工具、守卫、Host 核、Client）、`checks/lib/gates/` & `checks/run-gates/`、`mcp/src/`。所有路径、行号与失败序列均已逐行核验。

---

## §1 `protocol_commit` ↔ `protocol-core` / `protocol-audit-core`（3 处实锤失败）

### 1.1 哈希字段分叉
- `packages/deep-research-pack/src/research-tools.ts:143-152`（`coreDesignBodyStringOf`）仅哈希 **6 键**：`{ schema, method, source_scope, effort, output, gates }`（不含 `version` 与 `deviations`）。
- `checks/lib/gates/protocol-core.ts:87-104`（`designBodyOf` / `designSha256`）哈希 **8 键**：额外纳入 `version` 与 `deviations`。

### 1.2 三条可复现红灯路径
1. **RED `[protocol-changed]`（原地追加 `deviations[]`）**：`synthesis/SKILL.md:16` 引导 Lead 追加 `deviations[]`；`research-tools.ts:1226` 放行 `approved` v1 原地改 `deviations`；一旦先跑过 `protocol-audit.ts --write`，再追加即因哈希含 `deviations` 变红（`protocol-audit-core.ts:486`）。
2. **不可恢复 RED `[audit-missing]`（run 内 `bump_version: true`）**：Lead 无 shell 工具，run 内升 `v1 → v2` 时尚无 `protocol-audit.md`；验收首次跑 `protocol-audit.ts <bundle> --write` 时，`checkAudit`（`protocol-audit-core.ts:456-467`）发现 `v1` 快照在场却无 `protocol-audit.md` 历史行 → 报红 `exit 1` 且拒写文件，而 `renderReport`（`protocol-audit.ts:66-70`）又只写 `v${version}` 不回填 `v1..v(N-1)`。
3. **RED `[protocol-status]` / `[method-consistency]` / `[projection-output]`**：
   - `decision_note` 可选（`research-tools.ts:930,1248-1251`），省略后 `question.md §Decisions` 缺 `protocol: vN` → `protocol-audit-core.ts:408` 报红且 `claim-coverage.ts:86` 静默退回 `full`；
   - `protocol_commit` 未对齐 `question.md §研究方法` `- 采用:`（模板默认 `自动采用（quick_factual 默认）` ≠ `事实核查`）→ `protocol-audit-core.ts:342-345` 报红；
   - `approval_basis` 可在 `approved` 状态原地被改写；`output.sections[]` 含 `;`/`；` 会被 `protocol-audit-core.ts:318` 截断；`decision_note` 未校验 `ABS_PATH_RE` / `../drt_`。

### 1.3 最小修复契约
- 将 `designBodyOf` 迁入 `packages/deep-research-pack/src/lib/run/protocol-schema.ts` 作为唯一正本，供 `research-tools.ts` 与 `checks/lib/gates/protocol-core.ts` 同源调用；明确将 `deviations` 置于设计体哈希之外（与 `synthesis/SKILL.md:16` 追加偏离语义一致）。
- `protocol-audit-core.ts:466` + `protocol-audit.ts:66-70`：仅当 `protocol-audit.md` 尚不存在（首次 `--write`）且 `protocol/v1..v(N-1).json` 合法时降级为 `warn` 并由 `renderReport` 一并写出 `v1..vN` 全部指纹（文件已存在却缺/冲突某旧版本行仍报红）。
- `protocol_commit` 在 `status === 'approved'` 且 `gates.hitl1 !== 'none'` 时强制 `question.md §Decisions` 含 `protocol: vN`（缺失且无 `decision_note` 则拒绝），并对 `§研究方法` `- 采用:` 做对齐校验。

---

## §2 `leads_commit_index` ↔ `artifact-codec` / `leadsGate`（5 处失配）

1. **未校 `topics.md` 覆盖**：`topic` 可选且不读 `topics.md`，漏写 `primary`/`comparison` topic 或填假 `T99` 均通过工具与 `validateLeadsDocument`，却在 `node-gate-run-gates.ts:138` 报红 `覆盖缺口`。
2. **拒 `file://` 且不验 URL 溯源**：`research-tools.ts:1625` 的 `isHttpUrl` 拒掉本地源 `file://`，同时完全不核查 `OwnSessionJournal`，允许幻觉 `https://` URL。
3. **拒收 `source_tier`**：`presets/scout.patch.yml:20` 要求写 `source_tier`，工具 schema 设了 `additionalProperties: false` 却没声明该字段。
4. **覆写抹掉分片与覆盖记录**：不保留 `leads/<shard>.md` 注册与 `## 覆盖记录`，导致 `schema-scan-core.ts:115` 报红 `未登记分片`。
5. **全文件正则 vs 逐节校验**：`artifact-codec.ts:85-103` 不按节校验、不查 `- 支持来源:` 的 A–D 等级、也不做 `maskMarkdownLines`；第 1 条合法则第 2 条缺线索/缺等级/无排除理由/非法状态全部放行，直到 `leadsGate` 报红。

**最小修复契约**：统一逐节 `leads` 校验核（含 A–D 等级与排除理由、代码围栏遮罩）并供 `artifact-codec` 与 `leadsGate` 共用；`leads_commit_index` 增可选 `source_tier`、支持 `file://` 或 `web_fetch` 溯源校验、校验 `topic` 属于 `topics.md` 并告警/校覆盖缺口。

---

## §3 `evidence_write_card` ↔ `evidence-matrix` / `evidence-audit-core`（5 处失配）

1. **`file://` 本地源三连炸**：`evidence_write_card`（`evidence-tool.ts:132-151`）放行 `file://` 却不写 `provenance/<id>.json`（`evidence-audit-core.ts:374,393` 报 MAJOR）；允许绝对路径 `file:///<abs>` 与 `bundleDir` 外工作区文件（分别触发 `schema-scan-core.ts:96` 红与 `provenance.ts:75-78` CRITICAL）；`buildCorpus` 不收 `read` 返回，使 `>=16` 字摘录覆盖率恒 `0.00`（MAJOR `[转写不符]`）。
2. **`mcp__*` 与含 `)` URL 分叉**：`evidence-audit-core.ts:204,249-253` 收 Playwright MCP 结果，而 `evidence-tool.ts:121-152` + `journal-wire.ts:615-651` 仅收 `web_fetch`；`evidence-audit-core.ts:86` 的 `URL_RE` 在 `)` 截断 Wikipedia 类 URL，触发假 MAJOR `[仅域名可溯源]`；`toolResultPlainText` 只收顶层 `text` 块，漏嵌套/spill 块。
3. **`[guard:evidence-format]` 漏校验**：`artifact-codec.ts:128-140` 未查 `isPublisherDomain`、`LENS_IDS`、URL 协议与 `YYYY-MM-DD`。
4. **引文双前缀与正文章节污染**：`formatEvidenceCardMarkdown`（`evidence-matrix.ts:499-506`）不剥前导 `> `，将 `"> x"` 写成 `"> > x"`；不拦 `analysis` 内嵌 `## 原文摘录` 或绝对路径。
5. **`topics.md` 三头解析分叉**：`evidence-tool.ts:280-286` 与 `evidence-audit-core.ts:326` 按**全局并集**校 `lens`，而 `findings-core.ts:144-150` 与 `review-contract.ts:132-135` 按**逐 topic** 校验；`lensScanOf` 扫全文件而 `parseTopicsReport` 只扫 `## T<n>`；`parseTopicsLenses` 支持 `T[A-Za-z0-9_-]+` 与加粗键而 `parseTopicsReport` 仅支持 `T\d+`；`byTopic`（`evidence-audit-core.ts:497-508`）按原始 `fm.supports` 字符串（如 `"[T1, T2]"`）分桶而非逐 topic。

**最小修复契约**：`file://` 仅限 `bundleDir` 内相对路径并原子写出 `provenance/<id>.json`；统一 `topics.md` 解析器并全链路按逐 topic `lens` 校验；`[guard:evidence-format]` 补全 `isPublisherDomain` / `LENS_IDS` / URL / 日期；`formatEvidenceCardMarkdown` 幂等剥前导 `> `；修复 `URL_RE` 括号与 `byTopic` 拆分；`evidence-tool` 兼容 `mcp__*` 或明确文档化回退。

---

## §4 `findings_commit_index` ↔ `artifact-codec` / `findings-core`（4 处硬伤）

1. **全空 `evidence: []` 自拒崩溃**：`research-tools.ts:1515` 允许 `gap !== 'supported'` 时 `evidence: []`（渲染 `- 支撑证据: 无`），随即调用的 `validateFindingsDocument`（`artifact-codec.ts:118`）强制全文必含 `evidence/[^\s/]+\.md` → 抛 `[RT_FINDINGS_SCHEMA_FAILED]`。
2. **`lens_gaps` 差集未校**：省略 `lens_gaps` 渲染为 `无`，通过工具后被 `findings-core.ts:150-152` 报红。
3. **缺口卡与 `_failed.md` 混过 `supported`**：未调 `isEvidenceCardName` / `isGapCardText`，导致 `findings-core.ts:115-116`（BUG-1188）报红。
4. **`validateFindingsDocument` 与 `findings-core` 严重失配**：放行 `### F1:` 与 `## F0:`（`findings-core.ts:50` 只认 `## F<n>:`）、未调 `maskMarkdownLines`、不查重复 `F#` / 逐块 `gap` / 逐块 `supported` 证据 / `lens_gaps: []`、不用 `scalarOf` 解析带引号 `gap`、不查 `ABS_PATH_RE`。

**最小修复契约**：将 `parseFindingsOf` 下沉至 `packages/deep-research-pack/src/lib/run/findings-schema.ts` 作为唯一正本，供 `artifact-codec`、`findings_commit_index` 与 `checks/lib/gates/findings-core.ts` 共用；允许 `gap !== 'supported'` 时 `evidence: []`；工具侧自动校验 `isEvidenceCardName`、拒缺口卡与计算/校对 `lens_gaps`。

---

## §5 v1 首交付与 v2 证据扩张 rerun 全链路追踪（5 处死锁/漏放）

### 5.1 `claims_submit` 死锁（v1 与 v2 同中）
- `research-tools.ts:1386-1389` 硬读 `final/v${finalRef}.md`，缺则抛 `[RT_CLAIMS_FINAL_MISSING]`。但 `final/vN.md` 只能由 HITL2 之后的 `bundle_freeze_delivery` 生成——形成严格闭环死锁（`tests/pack/contract/index-commit-tools.spec.ts:78-81` 人为预埋了 `final/v1.md` 才未暴露）。
- 另：`claims_submit` 允许 `findings.md` / `evidence/_failed.md`（与 `verdict-audit.ts:173` 只认 `isEvidenceCardName` 冲突），允许 `evidence: []`（与 `artifact-codec.ts:211` 冲突），不核验 claim URL 是否出现在引用证据卡 `source_url` 中。
- **最小修复**：若 `final/v${finalRef}.md` 已冻结则校它，否则校验工作稿 `final.md` 且强制 `finalRef === maxFrozenVersion + 1`；限定 `evidence[]` 为 `evidence/<isEvidenceCardName>`；强制 claim URL 逐字见于所引证据卡 `source_url`；对齐 `evidence: []` 规则；活跃版本 `verdicts-r*.json` 已引用某 `claim_id` 时禁删改该 ID（升新 `finalRef` 除外）。

### 5.2 v2 Rerun Verdict 彻底死锁（`MAX_ROUNDS = 2` + 无版本隔离）
- `review/verdicts-r1.json` 与 `r2.json` 没有版本作用域，`round` 上限 `MAX_ROUNDS = 2`（`verdicts-schema.ts:15`），且已存在则抛 `[RT_VERDICTS_EXISTS]`。若 v1 用满 2 轮，v2 **100% 无法记录任何裁决**；即便 v1 只用 1 轮，`verdict-audit-core.ts:269-297` 与 `claimVerdictCoverageProblems` 仍拿 v1 `verdicts-r1.json` 校验 v2 `claims.json`（触发 `[verdict-orphan]` / 缺 `rechecked_urls` / `mergeVerdictsDocuments` 跨版串台）。
- **最小干净修复（零破坏向后兼容）**：当 `claims_submit` 发现 `finalRef` 从 `old` 升至 `old + 1` 且 `final/v<old>.md` 已冻结时，**原子归档**旧版 `review/claims.json` 与 `review/verdicts-r*.json` 至 `review/v<old>/`，使新版 `review/verdicts-r1..2.json` 干净归零并完整保留审计谱系（`run-receipt.ts:404` 已纳管 `review/` 下任意文件）。

### 5.3 8 支窄工具对 `writeBundleSlugsOf` 隐身
- `journal-wire.ts:440-457` 的 `WRITE_TOOLS` 不包含任何窄工具。仅使用窄工具的续接/回溯 Lead 会话 `leadSlugs` 为空 → `review_record_verdicts` 抛 `[RT_NOT_BUNDLE_LEAD]`，`verdict-audit-core` 报红 `[session-owner]`，`validateAskUserGuard` 误判歧义 bundle，`status-scan.ts:77` 漏重扫。
- **最小修复**：在 `journal-wire.ts` 定义 `RESEARCH_WRITE_TOOLS`（读取窄工具 `args.bundle` / `result.path`），接入 `writeBundleSlugsOf`、`latestWriteBundleSlugOf`、`research-projection` 与 `status-scan.ts`。

### 5.4 v2 守卫漏放与 MCP 错返旧 v1
- `delivery-prereq.ts:104-110` 匹配 `§Decisions` 里任意 HITL2 行，v1 旧拍板即可放行 v2 冻结与 `present` → **`targetVersion >= 2` 时须显式命中 `v${targetVersion}`**（对齐 `node-gate-run-gates.ts:171`）。
- `guards/policy.ts:937-949,1027`（`hasAskGuardReviewArtifact`）不核 v3 `finalSha256` → 旧 v1 PASS 可提前解锁 v2 HITL2 → **须校验 `readiness.json` 哈希等于当前 `final.md`**。
- `mcp/src/artifacts.ts:504` + `sdk-runner.ts:469-541`：v2 过审但未冻结时，`selectPreferredFinalFiles` 仍返旧 `final/v1.md`，导致 `sdk-runner` 把旧 v1 当作 `delivered, verified: true` 返回 → **`readiness.finalRef > latestFinalVersion` 时按未冻结草稿态处理，不将旧 v1 标记为本轮交付**。同时修复 `readOptionalSafe`（512 KB 顶）与 `readShaCheck`（无顶）不一致。

### 5.5 冻结后原地 `改说法` 死锁
- `rerun-triage/SKILL.md:23` 允许冻结后原地改 `final.md` 不升版本号，会直接击穿 `final/v1.md` 与 `readiness.json` 的 SHA-256 不可变性（详归决策 D1：推荐冻结后任何改稿一律升 `v(N+1)`）。

---

## §6 硬写守卫策略矩阵（`guards/{index,policy}.ts`）

| 工件 | 现状 | Wave D 目标硬策略 |
|---|---|---|
| `method-library.md` / `research-defaults.json` / `review/readiness.json` | 已全角色封禁裸写 | 维持封禁 |
| `delivered.json` / `audit.md` / `node-gate.md` / `acceptance.md` / `manifest.json` / `protocol-audit.md` | **顶层 Lead 可裸写伪造** | **全角色硬封禁**（`OPS_ARTIFACT_BARE_WRITE`） |
| `review/verdicts-r*.json` | Lead 可绕工具伪造 | **全角色硬封禁**（`VERDICTS_BARE_WRITE`） |
| `final/vN.md` / `final/readable-vN.md` / `final/brief-vN.json` | Lead 可覆写冻结件 | **全角色硬封禁**（`FROZEN_FINAL_BARE_WRITE`；工作稿 `final.md` 等保留可写） |
| `protocol.json` / `protocol/v*.json` | `protocol/v*.json` 连 Lead 专属集都漏了 | 修复 §1 后**全角色硬封禁**（`PROTOCOL_BARE_WRITE`） |
| `review/claims.json` | 仅写后正则提示 | 修复 §5.1 后**全角色硬封禁**（`CLAIMS_BARE_WRITE`） |
| `run.md` | 未入 `LEAD_OWNED_DELIVERY_REL_RE` | 并入顶层 Lead 专属；补齐 `CRITIC_RESTRICTED_BARE_REL_RE` 漏掉的 `review/verdicts.*` 与 `protocol/.*` |
| `findings.md` / `leads.md` / `evidence/*.md` | 允许写 + 写后提示 | **保留裸写**（承接自由散文、`leads/<shard>.md`、`# 缺口卡`、`_failed.md`），升级写后校验至逐块 masked 同源 |

*(注：同步在 `presets/lead.patch.yml:16` 与 `validateAskUserGuard` 补齐 `id: "research_type"`，消除无头 MCP `auto_all` 对 HITL1 挂死。)*

---

## §7 MCP 单源修复面与构建硬约束

1. **`mcp/src/bootstrap.ts:33-47` 漏拷 `4` 项**（`locale-review-readiness`、`locale-research-tools`、`locale-evidence-tool`、`icon.svg`）且 `mcp/src/doctor.ts:106-127` 仅手查 4 项陈旧清单 → 从 `dsh-deep-research-pack/domain` 导出 `requiredInstalledFilesOf(pkg)`（复用 `doctor-core.ts:29-55`），供 `bootstrap.ts` 与 `doctor.ts` 同源读取 `package.json`。
2. **`mcp/src/artifacts.ts`** → 从 `/domain` 导出同步 `verifyReadinessBundleBinding`（消掉 33 行影子拷贝并补 `legacy_unbound` 断代）、统一 `DRT_BUNDLE_DIR_RE`、清理死正则 `EVIDENCE_ID_RE`。
3. **`mcp/src/hitl-resolver.ts`** → `L436` 自动选中的 `确认`/`交付` 会被 `node-gate-session-gates.ts:218#approvalLabelOf` 判红 → 从 `/hitl` 或 `/domain` 导出唯一 `approvalLabelOf` 与 `STANDARD_HITL1_INTAKE_IDS`。
4. **改仓必核 4 项构建约束**：① `packages/deep-research-pack/src/lib/faces.json`（新增 `src/lib/` 文件必登记 `host`/`shared`/`client`）；② `tsconfig.host.json#include`（新增 `host`/`shared` 文件必加）；③ `package.json#exports` + `pnpm build` + `pack.e2e`（新导出面编译验证）；④ `checks/lib/test-infra/mutation-core.ts`（**40 个策展变异体**精确 `find` 锚点，重构命中文件须同 diff 维护并跑 `mutation.e2e.ts --file=...`）。
