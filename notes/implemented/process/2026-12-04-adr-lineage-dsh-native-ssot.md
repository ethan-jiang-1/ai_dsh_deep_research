# Agent Note: ADR 脉络、全仓统一找法与 DSH 原生 SSOT

Status: implemented

## Problem

仓库的长期技术决策脉络此前存在四重结构性断裂：

1. **原 `docs/decisions.md` 的预算与定位矛盾**：原纯路由台账施加固定 `20 KB` 总字节上限，但全仓 D 号随演进单调增长至 17,877 / 20,480 B（87.3%），平铺 60 余条按时间堆叠既反复撞顶又无法按领域渐进浏览（该台账现已由 [retire-decisions-ledger](./2026-12-04-retire-decisions-ledger.md) 彻底退役）。
2. **`notes/rejected/` 失锚与陈旧脱节**：[note-owner](../../../checks/verify/gates/c-notes.mjs) 原仅覆盖 `notes/implemented/`，未覆盖 `notes/rejected/`；此前 6/10 篇活跃否决件在活 `docs/` 中零入链，直接导致 [2026-09-30-workflow-adoption.md](../../rejected/architecture/2026-09-30-workflow-adoption.md) 在 [wave-execution-lens-fanout](../architecture/2026-11-10-wave-execution-lens-fanout.md) 落地受控内线 wave 执行后仍保留未核销的旧表述。
3. **默认搜索与入口找法断点**：仓根缺少 `.rgignore` 屏蔽冻结层 `notes/archived/`，根 [AGENTS.md](../../../AGENTS.md) 将 `notes/` 排除在默认搜索外，且各常驻入口未陈述统一的 ADR 检索协议，fresh agent 无法在不猜关键词的情况下稳定查到“选了什么 + 为何不选别的 + 重启条件”。
4. **`_backlog/` 消化路径的负知识流失**：大量方案在 `_backlog/` 内通过 `不做` / `并入已有` / `以后做` 或 `现在做` 伴生推敲被否决后，随卡片归档沉入 `_backlog/_archived/settled_issues/`，未系统吐出到 `notes/rejected/` 或既有 owning Note 的 `## Alternatives considered`。

## Decision

对齐上游 `vendor/dsh`（1,270 篇 Note 规模验证）的原生 Single Source of Truth（SSOT）架构，建立活合同原地挂链、`notes/` 唯一正本、对称入链门禁与 `_backlog` 负知识吐出闭环（本篇原保留 `docs/decisions.md` 宪法短锚表的过渡分支已由 [retire-decisions-ledger](./2026-12-04-retire-decisions-ledger.md) 取代，其余三项机制持续生效）：

1. **零双源边界**：
   - **活文档入口（[docs/architecture.md](../../../docs/architecture.md)、[docs/testing.md](../../../docs/testing.md)、[docs/policy.md](../../../docs/policy.md)、`docs/contracts/` 与核心 `docs/guides/` 如 [docs/guides/run-ops.md](../../../docs/guides/run-ops.md)）**：现行合同/指南 + **领域入口**，原地以极短 Markdown 链接挂靠本域核心 `notes/implemented/` 与**全部活跃 `notes/rejected/`**，绝不复述推理正文。
   - **活跃 Notes（`notes/proposed/`、`notes/implemented/`、`notes/rejected/`）**：**唯一 ADR 正本**（动机、决策、输掉的方案、重启条件与实跑验证）；保持与上游完全同构的四行头与六类目录网格，不引入自定义标签或生成式总索引。
   - **中央决策台账退役**：原 6 域短锚过渡形态已由 [retire-decisions-ledger](./2026-12-04-retire-decisions-ledger.md) 彻底退役，全仓收敛为纯二层 SSOT（活合同直链 + `notes/` 唯一正本）。
2. **全仓统一 ADR 找法与 `.rgignore` 隔离**：
   - ① 先读受影响域的活合同页（原地 1 跳看清该域核心 `implemented/` 与全部 `rejected/` 边界，免猜关键词）；
   - ② 扫 [notes/rejected/](../../rejected/AGENTS.md) 目录树 + 默认范围检索活跃 `notes/`（仓根 [.rgignore](../../../.rgignore) 排除 `/notes/archived/`，历史考古才显式检索冻结层）。
   - 该协议同步落于根 [AGENTS.md](../../../AGENTS.md)（默认搜索纳入 `notes/`）、[docs/README.md](../../../docs/README.md)、[docs/AGENTS.md](../../../docs/AGENTS.md)、[docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md)、[docs/policy.md](../../../docs/policy.md)、[docs/reference/discipline-matrix.md](../../../docs/reference/discipline-matrix.md)、[_backlog/AGENTS.md](../../../_backlog/AGENTS.md)、[notes/AGENTS.md](../../AGENTS.md)、[notes/README.md](../../README.md) 与 [notes/rejected/AGENTS.md](../../rejected/AGENTS.md)。
3. **`notes/rejected/` 零孤岛闭环与存量清偿**：
   - 将 `note-owner` 纯函数判据抽至 [checks/lib/repo/note-owner.mjs](../../../checks/lib/repo/note-owner.mjs) 并对称覆盖 `notes/rejected/`，要求每篇活跃否决件在活 `docs/` 集合中至少拥有一条入链；
   - 收窄 [2026-09-30-workflow-adoption.md](../../rejected/architecture/2026-09-30-workflow-adoption.md) 至「主通道编排否决」，将受控内线执行互链至 [2026-11-10-wave-execution-lens-fanout.md](../architecture/2026-11-10-wave-execution-lens-fanout.md)（同步将其 `## Decision` 挂点更新至 D47 `research-wave` 避免互链冲突），并把全部活跃 `notes/rejected/` 与核心 `implemented/{architecture,feature}` 挂入所属活合同/指南页；同时逐条核验 9 条仅链冻结 Note 的历史 D 号（`D4, D9, D14, D15, D17, D21, D22, D23, D27`）核心边界已在活合同表达。
4. **`_backlog/` 推敲与 `issue-to-note` 负知识吐出闭环**：
   - 更新 [_backlog/issues/README.md](../../../_backlog/issues/README.md)、[_backlog/methods/requirements-elicitation.md](../../../_backlog/methods/requirements-elicitation.md)、[_backlog/methods/requirements-synthesis.md](../../../_backlog/methods/requirements-synthesis.md) 与 [_backlog/methods/issue-to-note.md](../../../_backlog/methods/issue-to-note.md)：关闭任何卡片前必过「负知识 / `rejected` 吐出检视」——`不做`（具防复犯价值）须吐出 `notes/rejected/<class>/` 并挂活 `docs/`；`并入已有` / `以后做` 若实证否决诱人错路须回写既有 owning Note 的 `## Alternatives considered` 或独立吐出 `notes/rejected/<class>/`（复用既有 `backlog-liveness` 与 `staged-change-pairing` 配对，无需新状态字段）；`现在做` 除在主 Note 记录常规备选外，对独立成题的高诱惑否决方向支持吐出伴生 `rejected` Note；
   - 更新 [reviewing-a-delivery](../../../.agents/skills/reviewing-a-delivery/SKILL.md)（交付自审增 `notes/rejected/` 边界与复活条件核销）与 [archiving-a-note](../../../.agents/skills/archiving-a-note/SKILL.md)（对齐上游：基础架构边界、负保证及仍被活合同直接引用的 Note 不论年龄留活跃）。

## 判据形状

1. **`note-owner` 对称覆盖 `notes/rejected/`（[checks/lib/repo/note-owner.mjs](../../../checks/lib/repo/note-owner.mjs) + [checks/verify/gates/c-notes.mjs](../../../checks/verify/gates/c-notes.mjs)）**
   - 权威事实：`walkNoteTree` 返回的活跃 `implemented` / `rejected` 集合 + `git ls-files` 活 `docs/` 围栏/行内代码外相对 Markdown 链接。
   - 坏输入：活跃 `notes/rejected/` 在活 `docs/` 中入链数为 0（仅自身出链、仅 Note 间互链或仅 `_backlog/` 链均不计）→ 门禁判红；反向删件由 `md-links` 判红。
   - 反证：[tests/checks/repo/note-owner.test.mjs](../../../tests/checks/repo/note-owner.test.mjs) 四态单测 + [checks/lib/harness/gates-cases.mjs](../../../checks/lib/harness/gates-cases.mjs) `note-owner-rejected-orphan` 注入负控。
2. **全仓 ADR 找法与 `.rgignore` 守卫（[tests/checks/repo/docs-consistency.test.mjs](../../../tests/checks/repo/docs-consistency.test.mjs)）**
   - 权威事实：[.rgignore](../../../.rgignore)、[AGENTS.md](../../../AGENTS.md)、[docs/README.md](../../../docs/README.md)、[_backlog/AGENTS.md](../../../_backlog/AGENTS.md)、[notes/AGENTS.md](../../AGENTS.md)。
   - 坏输入：缺 `.rgignore` 或未排除 `/notes/archived/`、根 `AGENTS.md` 搜索面漏 `notes/`、任一入口漏 ADR 或 `notes/rejected/` 指针 → 判红（原 `decisions-now` 判据已随台账一并退役，见 [retire-decisions-ledger](./2026-12-04-retire-decisions-ledger.md)）。

## Alternatives considered

**新建平行域目录 `docs/decisions/<domain>.md` + 文件内 `Domain:` 头 + 生成式 `adr-atlas.generated.md`**：被否决。与上游 `vendor/dsh` 原生哲学三处正面冲突（上游曾明确删除生成式 Note 索引、否决文件内分类标签、且不设 `docs/decisions/` 目录），还会在 `docs/contracts/` 与 `notes/` 之间制造第三套平行域目录，造成长期 SSOT 双源冲突与同步债（原拟留作过渡兜底的 `32 KB` 拆分触发器已随台账一并退役，见 [retire-decisions-ledger](./2026-12-04-retire-decisions-ledger.md)）。

**继续机械调高 `docs/decisions.md` 总字节上限（20 KB → 32 KB → 48 KB）**：被否决。不收紧新 D 号准入、不引入按域分节，台账只会继续沦为平铺流水账并再次撞顶。

**彻底删除 `docs/decisions.md`**：初版时曾被否决（担忧 247 处旧引用迁移成本，遂先降维为 6 域短锚过渡表）；随后在 [retire-decisions-ledger](./2026-12-04-retire-decisions-ledger.md) 实盘核验零独占事实后**推翻并采纳**，彻底退役台账、收敛为纯二层 SSOT。

**在 `_backlog/` 卡头新增 `rejected_companion` 专属字段**：被否决。既有 `backlog-liveness` 与 `staged-change-pairing` 已支持归档卡声明 `> 去向：rejected — [...]` 并校验与目标 Note 同暂存提交，配合 `note-owner` 活 `docs/` 入链门禁即可形成完整闭环，无须增加新 schema 表面。

## Verification

- **先红后绿实证**：
  - `note-owner` 扩展落地后、挂链前执行 `node checks/verify/verify.mjs --only=note-owner`，真实退出 1 并检出 6 篇此前无活 `docs/` 入链的 `notes/rejected/` 文件；挂链后同命令转绿，且 `node checks/smoke/gates.e2e.mjs --gate=note-owner`（含 `note-owner-rejected-orphan` 负控）全绿。
  - `decisions-now.test.mjs` 重构后覆盖多域分表、跨表重号/缺号、表格前孤立管道行、空子表、>20 KB 合法长多表等变异矩阵全绿；`docs/decisions.md` 6 域重排后 `doc-drefs` / `md-anchors` / `md-links` 全绿。
  - `docs-consistency.test.mjs` 抽出区段级纯函数 `checkAdrLookupSurfaces` 并附 6 表面合成变异矩阵（刻意保留 D18 否决链接与 `notes/AGENTS.md` 生命周期宪章，证明删除页首读法或取代检查条款仍独立判红），更新全仓 8 类入口（11 份常驻文档）并满足 `doc-budgets`（`docs/README.md` 留 ≥5% 余量、`AGENTS.md` ≤ 16,384 B）后转绿；`checks/lib/harness/change-scope-route.mjs` 同步为 `.rgignore` 路由 `docs-consistency`、为 `docs/decisions.md` 路由 `decisions-now`（先红后绿）。
  - `checks/lib/repo/backlog-liveness.mjs`、`checks/lib/repo/staged-change-pairing.mjs`、`checks/lib/repo/note-owner.mjs`、`checks/verify/gates/c-notes.mjs` 与 `checks/lib/harness/change-scope-route.mjs` 经三轮独立对抗复核硬化：升级单遍 CommonMark 感知多目标 `dispositionTargetsOf`（防前置反引号/相对 `../` 行内代码/`#fragment`/link title/`<url>`/粗体去向头/同行伴生 `rejected` 漏检，并放行 `none`/`deferred` 链接既有 Note 与旧归档卡 `M` 维护）、`note-owner.mjs` 按等长反引号剥除行内代码并对称锁 `IMPL_OWNER_TARGET` 入链、`decisions-now.test.mjs` 禁 `## 已定` 表外散文倾倒并升 `MIN_LAST_D=65`、`change-scope-route.mjs` 修复 `shared/note-scan.test.mjs` 死路径并补齐 `SKILL.md` / `.rgignore` / `decisions.md` / `testing.md` / 门禁 lib 路由；全部先红后绿。
  - 同期校准全量 10 篇 `notes/rejected/`（收窄已破重启线的 [gate-registry](../../rejected/process/2026-10-23-gate-registry.md) 与已落令牌纪律的 [ui-skin](../../rejected/feature/2026-09-24-ui-skin.md)）、纠正 `research-method-config` 归属至 `methodology-mapping.md`（`client-ui.md` 改挂 `research-config-tab`）、消除 `docs/architecture.md` D17/D28 冻结表述冲突，并对齐 `notes/rejected/AGENTS.md`、`notes/proposed/AGENTS.md`、`notes/README.md` 与 `docs/guides/dev-loop.md` 的骨架条款。
  - 实测 `rg -l "Status:" notes/` 在 `.rgignore` 生效后只命中活跃 `implemented/` 与 `rejected/`，零命中 `notes/archived/`。
- **全量回归**：`pnpm verify`、`pnpm docs:check`、`pnpm test`、`pnpm lint` 与 `node checks/smoke/gates.e2e.mjs --gate=note-owner` 全量通过（0 fail、0 skipped）。
- **真模型入口链探针实录**：已执行 `source tools/env.sh && node probes/behavior/entry-chain-probe.mjs`（会话 `session-ac9b7cbf-a04e-45fc-be5f-9a6e4270e866`）；模型对 Q1（按本轮授权范围直接实施、不重复请批）、Q2（RFC 非普遍前置，仅用于需显式评审的持久决定）与 Q3（`docs/guides/dev-loop.md`）三问均语义准确召回，仅因 `direct-authorization-boundary.mjs` 词面预过滤正则未含同义词（`直接实施`/`不重复请批`/`只用于`）返回 exit 1（原文留档于 `runtime/smoke-workspace/`，未放宽无关探针正则）；另由独立上下文子代理完成四入口（`AGENTS.md` / `docs/README.md` / `_backlog/AGENTS.md` / `notes/AGENTS.md`）冷启动 ADR 找法走读复核（≤2 跳）。

## Consequences

- 原保留台账的过渡折中已由 [retire-decisions-ledger](./2026-12-04-retire-decisions-ledger.md) 彻底退役，本篇保留生效的是 `.rgignore` 隔离、对称 `note-owner`（含 `notes/rejected/`）、全仓统一找法与 `_backlog` 四出口负知识吐出闭环。
- `notes/implemented/` 仍保留既有「出链到现行面或入链自活面」的 `note-owner` 口径（未强制每篇局部 `bug-fix` Note 反向挂入合同页），避免把细碎缺陷记述塞爆合同文档；核心 `architecture` / `feature` 决定由作者同变更挂入所属合同页。
- 后续任何在 `_backlog/` 消化的负知识只要具备防复犯价值，走 `issue-to-note` 吐出 `notes/rejected/<class>/` 时会被 `staged-change-pairing` 与 `note-owner` 双重锁住，不再静默沉死。

## Related

- 后续演进与部分取代：[彻底退役决策台账、回归 DSH 原生二层 SSOT Note](./2026-12-04-retire-decisions-ledger.md)（旧 D56 台账纯路由化 Note 已归档冻结）
- 承载契约：[docs/AGENTS.md](../../../docs/AGENTS.md) · [notes/AGENTS.md](../../AGENTS.md) · [notes/README.md](../../README.md) · [_backlog/triggers.md](../../../_backlog/triggers.md) · [_backlog/methods/issue-to-note.md](../../../_backlog/methods/issue-to-note.md)
- 门禁与测试：[checks/lib/repo/note-owner.mjs](../../../checks/lib/repo/note-owner.mjs) · [tests/checks/repo/note-owner.test.mjs](../../../tests/checks/repo/note-owner.test.mjs) · [tests/checks/repo/docs-consistency.test.mjs](../../../tests/checks/repo/docs-consistency.test.mjs)
- 已结问题卡与调研：[2026-12-04-adr-lineage-dsh-native-ssot.md](../../../_backlog/_archived/settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md) · [adr-lineage-and-disclosure](../../../_backlog/_archived/research/adr-lineage-and-disclosure/README.md)
