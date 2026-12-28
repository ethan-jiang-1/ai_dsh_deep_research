---
topic: 第二轮三路只读源码深挖实证与三批垂直推进计划
intent: 用 HEAD 0.4.27 精确 file:line 证据区分真缝隙与伪重构，记录 test-surface 直连锁点，并冻结三批高置信垂直交付顺序
---

# 第二轮三路只读源码深挖实证与三批垂直推进计划

> 取证基线：HEAD `9c98196a`（tag `0.4.27`，2026-12-28）。三路只读子代理分别审视跨树 Seam 与 `checks/lib`、客户端高频返工热点、运行态提示词与 Layer-3 模型评测面，以下结论均经源码行号复核。

---

## §1 明确排除的伪重构（淘汰项）

在动手前先过 Deletion Test 与现有契约边界，避免把力气花在搬家或撞红线上：

| 候选 | 裁决 | 实证依据 |
|---|---|---|
| 拆散 `packages/deep-research-pack/src/domain.ts`（1,120 L / 71 导出） | **不做** | `tsdown.config.ts` 刻意输出单文件 `lib/types/domain.d.ts` 作为 `mcp/src/` 零泄漏类型边界；仅适合后续把少数独有业务逻辑下沉到 `src/lib/` |
| 把 `guards/policy.ts`（1,313 L）碎拆成微文件 | **不做** | 仅 `guards/index.ts` 与测试消费，纯拆文件只搬家具；只抽跨调用方的 `host/delivery-prereq.ts` |
| 把 `client/apply.ts`（681 L）拆成子注册器 | **不做** | 约 85% 为平铺 `scoped.effect` 装配根，拆子函数只会造出浅透传 |
| 强改 `tests/cockpit/lib/` 等纯函数单测走公开入口 | **不做** | 属合法纯折算/蜕变/上游 parity 单测；真正危险的是 `tests/cockpit/client/` 的 248 条内部组件直连、手传 `stubAs`（36 文件 / 18,599 L）与 21 个源码 `readFileSync` 正则测试 |
| 在仓根新建 `CODING_STANDARDS.md` | **改落位** | 会撞 `root-layout` 根目录准入冻结红线；改落 `docs/contracts/review-standards.md`（审查期按需加载，不进实现期常驻上下文） |
| 为 `plan.md` / `findings.md` / `leads.md` / `topics.md` / `final/brief.json` / `journal.md` 建 JSON 工具 | **不做** | 多 KB 分析性散文塞入 JSON 参数增加转义错误与每轮工具 schema 税，现有写后守卫已覆盖枚举/路径漂移；`journal.md` 已有否决决定 |
| 为 `cap-06`（主动反搜）/ `cap-10`（多轮收敛）造假离线搜索 | **不做** | 违背 verify the world，保留在真模型/live 评测面 |

**复核纠偏（避免误删活代码）**：第二轮初查将 `guards/policy.ts:157` 的 `resolveRealThroughAncestors` 标为死代码，实查 `guards/policy.ts:298`（`isRepoScaffoldPath`）仍在调用，故 Batch 1 **保留该函数不动**。

---

## §2 实锤真缝隙与关键机制锁

### 2.1 跨树深缝层活缺陷（Batch 1 靶点）

- **会话写绑定四头分裂**：
  - `packages/deep-research-pack/src/lib/events/journal-wire.ts:301`（`latestWriteBundleSlugOf`）：配对 `tool/result` 且传 `sessionHeader`；
  - `journal-wire.ts:334`（`writeBundleSlugsOf`）：未配对失败写、未传 `sessionHeader`；同时 `src/research-tools.ts:218-226` 丢弃 `observation.header`，使 seeded/forked Lead 会话在 `review_record_verdicts` 绕过 `ownSessionEventsOf`；
  - `src/lib/run/bundle-bind.ts:66`（`sessionBindingOf`）：未过滤失败写 `tool/result`；
  - `checks/lib/shared/node-gate-session-gates.ts:260`（`boundSlugsOf`）与 `checks/lib/gates/verdict-audit-core.ts:116-155`（`parseSessionFacts`）：均手写重复写绑定逻辑，未过滤失败写（注意：`parseSessionFacts` 仍须保留 Critic 的全部 `toolNames` 尝试记录，不得误过滤违规写企图）。
- **交付前置双份实现 + MCP v3 冻结后盲区**：
  - `guards/policy.ts:674-818`（`validateSingleBundlePresent`）与 `src/research-tools.ts:559-667`（`bundle_freeze_delivery`）重复 7 步前置检查且发生漂移（后者缺 `isPreReadinessBindingContract` 断代豁免，且两处均用宽松 `decodeClaims` 而 `claim-coverage.ts` 用严格 `parseClaims`）；
  - `mcp/src/artifacts.ts:499-515` 始终对 `final.md` 算 SHA-256（且双读文件），导致已冻结 `final/v1.md` 被篡改后 MCP 仍报 `verified/pass`。
- **3 处 `checks/lib` 影子解析器活缺陷**：
  - `checks/lib/gates/schema-scan-core.ts:220-224,270`：局部 `hasReadinessVerdict` 正则漏认带轮次或 `readiness（终局）:` 变体；
  - `checks/lib/gates/node-gate-run-gates.ts:133-159`：`leadsGate` 未经 Markdown 遮罩解析 `topics.md`，fenced 代码块内 `## T9` 会制造假覆盖缺口；
  - `checks/lib/shared/plan-card.ts:37-75`：硬编码 `'按计划开跑'`，漏认结构化 `id: 'hitl1_plan'` 与英文计划确认卡。

### 2.2 客观锁死内部穿透测试的既有机制锁

- `tests/checks/test-infra/test-surface.test.ts:129-144` 至今保留「`packages/deep-research-pack/src/lib/*.ts` 每个纯件须被至少一个测试直接 import」，即便同文件 `L183-229` 已具备传递静态可达性守卫。后续推动公开 Seam 测试收敛时须同步复议该旧条款。

### 2.3 客户端高频热点与 AI 评测真缺口（Batch 2 / Batch 3 靶点）

- **Batch 2（客户端热点 + 源码正则测试退役）**：
  - `useStatusFeed.ts:127-128,244,595`（返回原始 `trust` 漏一帧、`revealStatusTab` 孤儿 dep 重启流）、`status-state.ts:113-128`（`unsettled-trust` 不重置 `scanStarted` 卡死 loading、死 `rows` 状态）、`ResearchStatusTab.tsx` 缺 `!finalMissing` 判断、`useStatusFeed` / `ResearchHeaderPill` / `runs-catalog` 三向不一致的 receipt-dangling 与重复 v3 哈希校验；
  - `research-final/` 重复 `loadEpoch`、死 `reloading` 字段、单行透传 wrappers、`showTocToggle` 漏排 HTML iframe（`ResearchFinalTab.tsx:433,450`）；
  - `final-target.ts`（773 L / 40 导出）混装 7 个域，含 4 个零消费运行期导出与 `callId === ''` 语义分裂；
  - `tests/cockpit/` 中 21 个 `readFileSync` 源码正则测试（如 `status-feed.spec.ts`、`prefill.spec.ts`）。
- **Batch 3（Layer-3 离线冻结真模型评测 + 窄工具 + 运行态 Prompt 瘦身）**：
  - `tests/fixtures/critic-calibration/cases.json` 其实已在 Critic 端覆盖 `cap-06/08/09`，真正空白在 **Producer 端**（Analyst 摘录与防错实体 `cap-03/04`、Lead 综合与限定词 `cap-05/07/08/09`）及零探针覆盖的 Scout / Analyst / Method-Editor 三角色；
  - 上述 6 题（`cap-03,04,05,07,08,09`）可基于冻结网页/证据卡夹具 100% 离线实测（零外网波动）并挂 `createE2ESandbox({ neutralWorkspace: true })` + `probe-runs.ts` + `transcript-audit.ts`，配盲抽验包与 `eval-compare.ts`；
  - 以尺子护航后，优先评估 `protocol_commit`（Lead 独占，消 4 文件手工同步）与 `evidence_write_card`（Analyst/worker/wave，写入期核 `web_fetch` 命中直击 60/75 簇），并对逼近 8,192 cp 截断崖的 `research-brief/SKILL.md`（7,773 cp）及 `lead.patch.yml` / `manual.md` / `adversarial-review` 批量清理重复护栏散文、历史日记与粉红大象禁令（同步更新 `presets.spec.ts` / `rerun-triage-contract.spec.ts` / `skill-golden.test.ts` / snapshot 侧车）。

---

## §3 三批高置信垂直推进队列

1. **Batch 1（本轮落地）**：
   - 流程与审查底座：`docs/contracts/review-standards.md`（审查期加载）+ `docs/README.md` 登记 + `.agents/skills/reviewing-a-delivery/SKILL.md` 并行双轴 Fresh-Context 审查 + `docs/guides/dev-loop.md` §1.3 左端 Behavioral What 与 2 秒必红环 + `docs/reference/glossary.md` 双节领域模型词表；
   - 硬功夫深缝层：统一写绑定缝层（`journal-wire.ts` / `research-tools.ts` / `bundle-bind.ts` / `node-gate-session-gates.ts` / `verdict-audit-core.ts`）、共享 `host/delivery-prereq.ts` + MCP v3 冻结后防篡改（`mcp/src/artifacts.ts`）、退役 3 处 `checks/lib` 影子解析器（`schema-scan-core.ts` / `node-gate-run-gates.ts` / `plan-card.ts`）；
   - 验证：先红后绿、全量 `verify` + `vitest` + `typecheck:noemit` + `lint:type-aware` + `dup` + 并行双轴 Fresh-Context 审查。
2. **Batch 2（待接续）**：客户端热点 `useStatusFeed`/`ResearchStatusTab`/`research-final`/`final-target` 活缺陷与重复收口，同步退役脆弱源码正则测试并复议 `test-surface.test.ts:129-144`。
3. **Batch 3（待接续）**：离线冻结真模型 `producer-fidelity-probe.ts`（`cap-03,04,05,07,08,09`）+ 盲抽验包 + 实跑基线，继而落 `protocol_commit` / `evidence_write_card` 并给运行态 Prompt 瘦身。
