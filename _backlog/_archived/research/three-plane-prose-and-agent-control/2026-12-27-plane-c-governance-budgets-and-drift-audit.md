---
topic: 本仓 Plane C 治理文档预算崖边、过期操作面、事实漂移与硬锁地图审计
intent: 全量核查 15 份受预算常驻文档、docs/ 核心合同与参考层、_backlog/ 活面、notes/implemented/ 代谢告警，并列出所有受门禁与测试锁死的硬边界
---

# Plane C 治理文档预算崖边、过期操作面、事实漂移与硬锁地图审计

> 性质：研究原料（100% 只读实测，数据已并入独立红队 A 核验）。

## 一、常驻文档 UTF-8 字节预算崖边（`checks/doc-budgets.json`）

门禁 `doc-budgets`（`checks/verify/gates/a-docs.ts:533-536`）强制每份常驻文档留 `free >= Math.ceil(limit * 0.05)`（≥5% 余量）：

| 文件 | 当前 / 上限（B） | 占用率 | 距 5% 红线余量 | 风险与观察 |
|---|---:|---:|---:|---|
| **`docs/README.md`** | **7,782 / 8,192** | **95.00%** | **0 B** | **新增 1 字节即打红 CI** |
| **`docs/AGENTS.md`** | **7,749 / 8,192** | **94.59%** | **33 B** | 极危 |
| **`checks/AGENTS.md`** | **6,757 / 7,168** | **94.27%** | **52 B** | 极危 |
| **`_backlog/AGENTS.md`** | **5,770 / 6,144** | **93.91%** | **66 B** | 红队 A 补漏：比 `tests/AGENTS.md` 更紧 |
| **`tests/AGENTS.md`** | **7,601 / 8,192** | **92.79%** | **181 B** | 偏紧 |
| **根 `AGENTS.md`** | **14,895 / 16,384** | **90.91%** | **669 B** | 含 4 堵 >350 字段落墙（L60/63/67/69）与 6 组内部重复 |

### 根 `AGENTS.md` 内部重复 vs 不可删 L2 盲区红线
- **真实 6 组重复**：`vendor/dsh/` tag/commit 与只读禁令（L42 vs L59–60）；`source tools/env.sh` + `research-workspace` + `vendor-build.sh`（L49/50/52/61）；`runtime/harness-home` / `research-workspace` 隔离（L41/43/49/52/61/69）；`.rgignore` 屏蔽 `notes/archived/`（L45 vs L63）；“用户请求即当轮授权/不再请批”（L56 vs L69）；L17–18 工作流速览复述 `_backlog/AGENTS.md` 与 `§最小命令表`。
- **4 条绝对不可删的 L2 盲区前馈红线**（无机械门禁可拦截运行期违例）：L55 意图鉴别（“启动一下”= `run-driver.ts up` 而非 `plugin_manager`）、L56 代理起通道（默认 `workspace-write`，禁 `danger-full-access`，勿重复请批）、L69 用户请求 E2E/清理免二次请批、L71 硬红线 #8 零审批 UX 铁律。

## 二、5 处过期与失真治理面实锤

1. **`_backlog/research/README.md` L65–L183（~12.6 KB）**：2026-11-10 六方向已归档任务的过期共享上下文，内含已退役 `.mjs` 名与私有路径（仅因 `_backlog/` 被 `host-paths` 豁免而逃检）。经全仓核查，无任何活面 `#anchor` 链接指入该区段（仅归档题 `external-landscape/README.md:63` 无锚点提及 `../README.md`），可安全清理。
2. **`_backlog/triggers.md`（66 数据行，0 个 `🔒`，含 10 条 `checks/archived-note-pointers.json` 登记项）**：严禁一刀切删除，二次核验后保守分为四桶处置：
   - **确认已解决可安全删除（2 行）**：`R46`（`docs/contracts/run-forms.md:172` 与 `package.json:81` 已证 Agent Teams 为 N1 原生能力，`vendor/dsh/packages/experimental/agent-team/` 已不存在）与 `R63`（`NON_PROBE_PATHS` 已落地 `checks/lib/shared/probe-index.ts:27` 并载入 `docs/policy.md:139`）。
   - **待人确认去留的历史观察项（5 行）**：`R09`、`R11`、`R15`、`R16`、`R17`（均带 `notes/archived/` 链接并受 `checks/archived-note-pointers.json` 登记；未获人类确认不擅删，若拍板删除须同 diff 删除对应指针登记条）。
   - **活触发但事实陈旧，原地刷新（12 行）**：`R18`（`0.3.6` → `0.4.23`，`docs/policy.md:155` 活跃挂链）、`R23`（`00-index` → `docs/README.md`）、`R27`（`presets.spec.mjs` 323 行 → `tests/pack/scripts/presets.spec.ts` 448 行，仍未超 `>500 行` 阈值，**不可误删**）、`R28`（`manual.md` 实为 8,536 chars）、`R29`（`dev-loop.md` 实为 **296 行**，距 `>300 行` 触发线仅差 4 行）、`R35`（`0.2.1-rc.2` → `0.3.0-rc.4`）、`R36`（`ownsTruncated` 实为 **36/145** 而非 46/108）、`R39`（`40 §6` → `client-ui.md`）、`R47`（`engines.dsh` 已是 `>=0.3.0-rc.4 <0.4.0-0`）、`R49`（`runtime-clean.mjs` → `.ts`）、`R60`（`note-paths.mjs` → `.ts`）、`R61`（`MethodLibraryView.tsx` 已从 1,152 行降至 **553 行**，刷新行数并保留状态机复用触发或待人决定去留）。
   - **其余 ~47 行活触发原样保留**。
3. **`docs/reference/discipline-matrix.md` 多处事实失真**（改动须保 `MIN_NA_ROWS >= 10` 与 `MIN_ROWS >= 60`）：
   - `L94` 错称 `notes/archived/` 无 hash manifest 且用 `> 归档：`（实际 2026-11-30 起已落 `notes/archived/manifest.json` + `note-seal` + `Archived: YYYY-MM-DD`）；
   - `L90` 错称 `note-format` 查 `## 输掉的方案`（实际 `c-notes.ts:87` 强制英文 `## Alternatives considered`）；
   - `L43` 错称 `Typed events / assertNever` 无对应机制面（与 `research-projection.ts`、`deep-research:guard` 及 `semantic-guardrails.test.ts` 矛盾）；
   - `L50` 错称无 SDK 维护面（`mcp/` 与 `deep-research-sdk` 已在场）；
   - `L29/232/233` 残留已退役文件名 `evaluation §...`（现行 = `docs/testing.md`）。
4. **`docs/testing.md`（65,789 B / 372 L，§2 占 38.9 KB）**：含 29 处非表格行 >350 字（峰值 `L6` 2,227 字、`L272` 1,520 字）、`§2.8–§2.11` 按日期层积编年史，`L324` 写 `behavior 六支`（盘上实为 **8 支**）。`docs/guides/probe-playbook.md:81` 亦仅列 4/8 支，`§5.1.7` 误写 8/8 接 `transcript-audit`。
5. **`tests/fixtures/escape-ledger/ledger.json` 失效路径与新鲜度定时炸弹**：`notes` 引用了已在 `epoch-009-2026-12-23` 出树进 L2 Git 历史的 `_backlog/research/gate-network-benchmark/2026-12-09-escape-vs-guard-coverage.md`（改 JSON 须同 diff `pnpm docs:gen` 同步 `docs/reference/escape-rate-ledger.md`）。另 `escape-ledger.test.ts:95` 对最新窗口 `2026-11` 强制 `45 天` 新鲜度，**`2027-01-15` 起 CI 将自动变红**，须提前补记 `2026-12` 窗口。
   *(附带发现：`docs/reference/alignment-ledger.json` 中 `docs/agent-lifecycle.md` 与 `docs/api-gateway.md` 的 `reReviewOn` 条件已出现候选触发，留作后续升 pin 或参考层复核项。)*

## 三、`notes/implemented/`（175 篇）解耦裁定

`note-owner` 提示 `175 > 145` 预警线（12 月单月新增 85 篇，9–11 月为 9/30/51）。**严禁把配额式批量归档混入本轮卫生卡**：
- 149/175 被活 `docs/` 直接引用（仅 13/175 零活面入链）；
- 3 篇被 `checks/root-layout.json` 锁定（`root-layout.ts:47` 强制 `notes/implemented/` 前缀）；
- `2026-10-23-run-bundle-charter.md` 被 `tests/contracts/run-bundle-charter.spec.ts:76` 直读；
- 归档必须按 `.agents/skills/archiving-a-note/SKILL.md` 判未来决策价值（绝不按篇数/年龄），单独开批执行 `git mv` + `Archived:` 元数据 + `archived-note-pointers.json` + `record-archive-seal.ts --write`。

## 四、Plane C 硬锁与爆炸半径总表（改前必核）

| 目标文件 | 把守门禁 / 测试（精确位置） | 不可破坏字面 / 锚点 / 联动约束 |
|---|---|---|
| `AGENTS.md` | `f-repo.ts:363-376` (`entry-chain`)、`b-pack.ts:185-204` (`prereq-sync`)、`d-vendor.ts:46-102`、`docs-consistency.test.ts:53-75,152-164,439-449,547-558`、`navigability-contract.test.ts` | 保 `## 入口链`、`## 布局`（5 个工作区实体 + `content/`/`研究手册`/`模板`）、转义 Node 版本范围、7 条 1 跳直链 + `口径 = guides/dev-loop.md §2`、`搜索限定`、`## 硬红线`、`vendor/dsh` 绝对只读与上游同步字面、`<a id="dsh-源码机制权威在哪">`；禁现 `decisions.md` 与 `data-model.md` 状态定语 |
| `docs/README.md` | `a-docs.ts:503-552` (`doc-budgets`: **0 B 余量**)、`docs-consistency.test.ts:116-145,451-462`、`navigability-contract.test.ts:32` | 保 `**开跑前置**`..`**歧义裁定**`（含 `已注册`/`端口空闲`/`guides/dev-loop.md §2`）、`## 30 秒按问题找入口`..`## 文档地图`（含 `notes/rejected/`/`contracts/`）、`## 文档地图`..`## 决策记录与延伸`（覆盖全部 `docs/**/*.md`）及 `#2-系统与领域契约contracts` |
| `tests/AGENTS.md` | `tests/checks/test-infra/layering.test.ts:149-153`、`doc-budgets` | 必保逐字 `真模型/浏览器/网络/子进程检查走独立 smoke` 与 `默认回归无凭据可跑` |
| `_backlog/AGENTS.md` | `docs-consistency.test.ts:464-472`、`doc-budgets`（66 B 余量） | 首个 `\n## ` 前页首必含 `notes/rejected/` 与 `contracts\|合同`，零 `decisions.md` |
| `docs/policy.md` | `a-docs.ts:557-573` (`surface-claims`)、`docs-consistency.test.ts:572-575` | 保三根维护面表格字面 `judge`/`show`/`operate` 与 `vendor/dsh` 铁律 |
| `docs/testing.md` | `evaluation-contract.test.ts`、`docs-consistency.test.ts`、`navigability-contract.test.ts`、`ci-routing.test.ts`、`archived-note-pointer`、`note-owner` | 保 **13 个 `#anchor`（30 条入链）**、L0–L4 与 `负面判据`/`五面的退出语义`/L4 表 `①..⑥`/词汇对照/落家序七步/MCP tokens，以及 `notes/rejected/` 2 条与 `notes/archived/` 1 条入链 |
| `_backlog/triggers.md` | `doc-paths`、`count-free`、`call-surface`、`archived-note-pointer`（10 条登记） | 删行必同 diff 清 `checks/archived-note-pointers.json` |
| `tests/fixtures/escape-ledger/ledger.json` | `docs-reference-fresh`、`docs-reference.test.ts`、`escape-ledger.test.ts` | 改 JSON 必同 diff `pnpm docs:gen` 同步 `docs/reference/escape-rate-ledger.md` |
