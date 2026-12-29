---
topic: 双 OS 治理融合、先减后加 4 波 Goal 推进路线与待拍板 Frontier（G1–G6）
intent: 厘清全局 Matt Pocock 技能与本仓本地资产的边界，给出可直接用 /goal 驱动的 Wave 0–3 垂直路线、硬性反虚荣验收门与 6 道待用户拍板的决策树问题
---

# 双 OS 治理融合、先减后加 4 波 Goal 推进路线与待拍板 Frontier（G1–G6）

> **立场**：不再把 `06-what-and-eval-not-how` 嫁接在旧重治理外壳上。先把两套打架的 OS 拆清，再按 **Wave 0（解锁）→ Wave 1（真减负）→ Wave 2（深模块）→ Wave 3（诚实 AI Eval + Prompt 真瘦身）** 推进，每一波都设**不可糊弄的二元退出门**。

---

## §1 双 OS 治理融合：停止让本地 138 KB 旧副本与全局 Matt Pocock Skills 打架

用户本机已全局安装 **27 个 Matt Pocock 技能**（`~/.gemini/config/skills/`，覆盖完整主链），但本仓 `_backlog/methods/`（**138,136 B**）仍留着一套钉死旧基线 `fad9000` 的本地包装副本，`docs/testing.md`（**66,439 B**）则堆叠着 11 层历史“宪章”沉积。融合边界如下：

| 类别 | 唯一权威归宿 | 明确退役 / 瘦身对象 |
|---|---|---|
| 通用工程方法（访谈 / 建模 / 架构扫描 / TDD / 排障 / 双轴审查 / 原型 / 拆票 / 复盘 / 写给 Agent 的文档 / PR） | **全局 Matt Pocock 技能**（`grilling`、`grill-with-docs`、`domain-modeling`、`codebase-design`、`improve-codebase-architecture`、`tdd`、`diagnosing-bugs`、`code-review`、`prototype`、`to-spec`、`to-tickets`、`implement`、`implement-spec`、`retro`、`pr`、`writing-for-agents`、`wayfinder`、`triage`） | **退役 `_backlog/methods/` 里 6 份重复且过时的 `fad9000` 包装**：`requirements-elicitation`、`requirements-probes`、`requirements-synthesis`、`validation-design`、`validation-evidence`、`validation-judgment`（共 ~32 KB） |
| 仓内专属 DSH / 插件工艺（全局技能不知道的本地暗坑） | **保留 `.agents/skills/`（精简为薄适配器）**：`bumping-vendor-pin`、`running-a-research-run`、`adding-a-research-role`、`changing-node-topology`、`changing-ui-copy`、`writing-a-gate`、`using-a-probe`、`exploratory-verification`、`reproducing-a-failure`、`adding-a-test-asset`、`archiving-a-note`、`reviewing-a-delivery`（瘦身为 `code-review` 的仓内薄适配，引用 `review-standards.md`） | 删掉 `.agents/skills/` 内与全局技能重复的通用说教与环境缓存；将 `class-level-guards.md`（**64,185 B**）压成 `<10 KB` 速查或归档历史案例，仅留极简 `bug-to-fix` / `issue-to-note` / `judgment-design`（`_backlog/methods/` 总量 **`138 KB → ≤25 KB`**） |
| 现行验证宪法与日常开发入口 | **`docs/testing.md`**（只写现行 L0–L4 与选层判据，目标 **`66.4 KB → ≤20 KB`**）；**`docs/guides/dev-loop.md`**（只留路由与命令表，目标 **`44.8 KB → ≤22 KB`**）；根 **`AGENTS.md`**（纯指针导航，目标 **`10.2 KB → ≤6.5 KB`**） | 把 `docs/testing.md §2.6–2.11` 里的历史演进编年史（v2 / v3 / 五件套 / 六件套 / `2026-12-20` / `2026-12-21`）迁归历史 Note，不再在现行文档做地质沉积 |

---

## §2 四波「先解锁、再减重、再深化、再真评测」Goal 推进路线

每一波对应一张（或一组垂直）`_backlog/issues/` 卡，必须独立满足硬性退出门，**不允许跳过前置波次直接加码**。

### Wave 0 · Unlock Subtraction（解开反减法锁 + 立入口边界门）

- **Behavioral What**：让团队在不被旧台账与逐文件直引门绊死的前提下，合法执行 Replace-Don't-Layer 删测与模块合并；同时为 `pack/src` 非 client 树补齐零新依赖入口边界护栏。
- **范围**：
  1. 退役 `tests/checks/test-infra/test-surface.test.ts:96-144` 与 `tests/checks/test-infra/client-surface.test.ts` 的逐文件直引强制条款（保留 `test-surface.test.ts:183-229` 传递静态可达性）；
  2. 冻结并移出 push 阻塞：`guard-ledger`（441 KB）与 `asset-ledger`（164 KB）改为只读历史快照（同步调整 `guard-red-record` 语义），解除删旧单测必红锁；
  3. 从 `skill-golden.test.ts` 移除仓内开发技能 `.agents/skills/`（保留随包运行态技能或降为 frontmatter 契约）；
  4. 扩展 `client-domain-graph.ts` 模式新建零依赖 AST 门 `module-entrypoint-graph`（带存量收缩基线，实跑 `Pass → Fail → Pass` 证咬合）；
  5. 新建 3 个类型完整的测试台构建器（`createHostTestBench`、`createClientSlotBench`、`createSessionFixture`）并禁新增复制 `stubAs`。
- **硬退出门**：人为在沙箱分支用 1 份公开 Seam 契约测试替换掉 2 份内部浅单测 → CI 全绿；人为注入 1 条跨模块直插 `internal/` 的 import → `module-entrypoint-graph` 报红（还原变绿）。
- **Merge Danger**：**双向门**（测试基础设施与门禁配置，可 git revert；半径：CI 与 `tests/checks/`）。
- **Out of Scope**：不改任何运行态产品行为、提示词或 `vendor/dsh/`。

### Wave 1 · Real Governance & Context-Tax Diet（真正兑现一轮延后的支柱 4）

- **Behavioral What**：打破「治理自重反噬环」，把本仓的常驻文档、元卫生门禁与 `checks/lib/repo/` 拉回精干健康水位。
- **范围**：
  1. 压缩 `docs/testing.md`（`66.4 → ≤20 KB`）、`dev-loop.md`（`44.8 → ≤22 KB`）、根 `AGENTS.md`（`10.2 → ≤6.5 KB`），清理 `_backlog/methods/`（`138.1 → ≤25 KB`）；
  2. 逐项盘点并合并/退役 18–25 道 Tier-C 门禁（`68 → ≤45`），重点合并 7 道 Note 门禁与 6 道低频 vendor 卫生门禁（降频至升 pin），处置失修的 `docs/reference/escape-rate-ledger.md`；
  3. 同步瘦身 `checks/lib/repo/`（`8,688 → ≤4,500 L`）与全仓最大单文件 `checks/lib/harness/gates-cases.ts`（`1,755 → ≤1,000 L`）。
- **硬退出门（反虚荣硬约束）**：**本波 diff 必须严格净负**（`checks/` + `tests/checks/` 净减 **`≥ 8,000 LOC`**，`docs/` + `_backlog/methods/` + `AGENTS.md` 净减 **`≥ 180 KB`**）；Tier-A / Tier-B 安全门禁零丢失；`pnpm verify && pnpm test && pnpm typecheck` 全绿。
- **Merge Danger**：**单向门（轻）**——误删真防线会放大逃逸风险，故每退役 1 道门禁必须附「保护什么、为何重复或无信号、替代 owner 是谁」清单交用户拍板。
- **Out of Scope**：不改动任何 `presets/`、`content/` 或 `src/client/` 产品代码。

### Wave 2 · True Deep Modules & Killing `stubAs` + Top Hotspots

- **Behavioral What**：把一轮留在散文里的纪律与全仓头号返工热点收口为小 `interface`、高 `leverage` 的深模块，并同步执行 Replace-Don't-Layer 删测。
- **范围**：
  1. 建 `src/host/tool-tx.ts`（`HostToolBoundary`）接管 4 个窄 Host 工具的防注入、往返校对、会话裁切与原子回滚（把 RS6 机械条款降为代码）；
  2. 建不透明 `OwnSessionJournal` 值对象收口 `src/lib/events/`、`src/index.ts` 与 `node-gate-session-gates.ts`，让漏传 `sessionHeader` 编译期即红；
  3. 将 `src/lib/run/` 10 个浅文件收拢入 `internal/`，对外暴露 `run-bundle.ts` + `run-delivery.ts` 两个深入口，并建统一 `ArtifactCodec` 注册表消解 `inspectWrittenArtifact` 11 路分支；
  4. 为 `useStatusFeed.ts`（35 次 fix）先写一次性 HTML 状态机原型拍板流转 → 重构为纯 reducer + `WorkspaceReaderPort` 双 `adapter`；把重灾测试迁往 Wave 0 的 3 个 typed test-bench builders。
- **硬退出门**：公开 Seam test import 占比 **`6.4% → ≥35%`**（长期目标 ≥60%）；复制 `stubAs` 文件数 **`54 → ≤15`**；`LOC(tests+mcp/tests+checks)/LOC(src)` **`2.73× → <2.3×`**；`preset.e2e`、`pack.e2e`、`client-load.entry` 全绿。
- **Merge Danger**：**双向门（中）**——核心重构半径跨 `pack/src`、`checks/lib`、`mcp/src`、`tests/`，须分 4 个独立垂直提交并各跑 Fresh-Context 双轴审查。
- **Out of Scope**：不拆散 `domain.ts` 单文件类型出口，不拆平铺装配根 `client/apply.ts`。

### Wave 3 · Honest Layer-3 AI Eval Harness → Real 35% Runtime Prompt Diet

- **Behavioral What**：用真实可信、去泄题、带基线对照与仓外盲集的 Layer-3 评测门替代玩具测试，然后凭尺子安全砍掉 30%–45% 运行态 Prompt 噪声并迁出 `findings` / `claims` / `leads` 控制索引。
- **范围**：
  1. 重写 `producer-fidelity` 夹具（零泄题、真实脱敏脏多文档、诱导拍板拒答、`n ≥ 20`），补齐 `Scout`、`ReaderFinal`、`HITL1`、`MethodEditor` 盲区，接入仓外盲集（`DEEP_RESEARCH_BLIND_EVAL_DIR`）与 `--compare-vanilla` 配对增益；
  2. 将 9 支分散行为探针收口为唯一入口 `pnpm eval:ai --seam <...> --runs N`（缺凭据硬 `exit 2` + 可复制命令，盲审包自动分沉底）+ 失败回流工具 `harvest-eval-case` + 异源 Rubric Judge + 人工抽验 4 项清单；
  3. 仅将 `findings` 控制索引、`claims`、`leads` 状态迁移迁入薄 Host 工具（底层复用 `HostToolBoundary`），同步删掉 `guards/policy.ts` 对应正则警察；
  4. 凭新评测门执行真 Prompt 瘦身：`content/manual.md`（T0 常驻上下文，逼近 `9,000` 预警线）**`8,676 cp → <7,000 cp`**，总运行态 Prompts **`242 KB → ≤150 KB`**，否定禁令 **`115 → ≤46`（`-60%`）**。
- **硬退出门**：去泄题 `n ≥ 20` 评测实跑（无 API Key 则明确 `exit 2` 阻塞交命令，严禁用 Mock 顶替）显示 non-inferior 或正向 lift + `--compare-vanilla` 正增益 + `snapshot-replay` / `preset.e2e` / `release.entry` 全绿。
- **Merge Danger**：**单向门（中）**——影响用户真实研究产出质量与 `tool-schemas.expected.json`，未过真模型评测前不得发布 tag。
- **Out of Scope**：不为离线搜索造假 mock，不把真模型评测塞进 required CI，不动 `vendor/dsh/`。

---

## §3 严守红线 vs 明确提请重开的 4 项旧锁

- **继续严守**：`vendor/dsh/` 绝对只读；原生 Agent Teams 主编排（禁 `workflow` 替代）；禁建 `.claude/` / `CLAUDE.md`；不引入 Promptfoo / DeepEval / Ragas 重型平行依赖；不未经确认修改仓根白名单 `checks/root-layout.json`；不把 L4 真模型评测放进 required CI；不设盲目代码覆盖率百分比硬红线。
- **有新实证反证、明确提请重开的 4 项旧锁**：
  1. `test-surface.test.ts:96-144` 与 `client-surface.test.ts` 的逐文件直引强制条款（与传递可达性重复且锁死浅模块）；
  2. `guard-ledger`（441 KB）与 `asset-ledger`（164 KB）的逐 BUG/逐文件绑定机制（直接阻止 Replace-Don't-Layer）；
  3. `_backlog/methods/`（138 KB、`fad9000`）与全局 27 个活 Matt Pocock 技能的重复隔离现状；
  4. 支柱 4 的“仅冻结新增”策略——升级为 **Wave 1 净负 LOC 主动退役**。

---

## §4 待用户拍板的 Design-Tree Frontier（G1–G6）

事实已全部自查完毕，以下 6 项属方向与取舍决定。每题均附推荐项，你可以直接回复「**G1–G6 按推荐**」或逐题覆盖：

1. **G1 · Wave 0 解开反减法锁**
   - 是否授权改写 `test-surface.test.ts:96-144` 与 `client-surface.test.ts`（保留传递可达性、取消逐文件直引锁），将 `guard-ledger`（441 KB）/ `asset-ledger`（164 KB）冻结为只读历史快照，并把 `.agents/skills/` 移出 `skill-golden` 字节哈希锁？
   - **推荐：是**（不先解开这几把锁，任何深化与瘦身都会继续被迫叠层）。
2. **G2 · 深模块入口边界机械门路线**
   - `A`（推荐）：扩展本仓零依赖 TS AST 门（复用 `client-domain-graph.ts` 模式，零新包、不改仓根）；
   - `B`：引入 `dependency-cruiser`（贴近上游 beta 原典，但需改 `root-layout.json` 白名单与增 devDependency）。
3. **G3 · Wave 1 治理与门禁真减法尺度**
   - 是否授权把 68 道 L0 门禁中 18–25 道 Tier-C 元卫生/重复门禁合并或退役（逐条列清单交你核准），将 `docs/testing.md` 压到 `≤20 KB`，清退 `_backlog/methods/` 中与全局 Matt 技能重复的 `fad9000` 旧副本，并强制 Wave 1 达到**净负 LOC（`-8,000+`）与 `-180+ KB` 文档**？
   - **推荐：是**（给减法上硬性净负验收门，避免重演一轮 `+6,184 LOC`）。
4. **G4 · Layer-3 诚实评测与仓外盲集**
   - 是否同意推翻一轮泄题版 6 题 `producer-fidelity`，改用真实历史 bundle 脱敏脏语料 + 零泄题自然 prompt + `n ≥ 20` + `--compare-vanilla` 配对对照，并在仓外目录（如 `$DSH_HOME/eval-blind/`）维护防过拟合盲集？
   - **推荐：是**（打破 `J=1.0` 饱和与「玩具绿灯幻觉」）。
5. **G5 · `findings` / `claims` / `leads` 控制索引工具边界**
   - `A`（推荐）：仅把结构化控制索引与状态迁移收口为薄 Host 工具（复用 `HostToolBoundary`），保留长分析散文为 Markdown，并同步删掉 `guards/policy.ts` 对应正则警察；
   - `B`：保持自由手写现状，仅做 Prompt 瘦身。
6. **G6 · 推进模式（对接 `/goal`）**
   - 拍板 G1–G5 后，是否按 **Wave 0 → Wave 1 → Wave 2 → Wave 3** 顺序逐波 promote 成 `_backlog/issues/` 垂直卡，由你使用 `/goal` 启动长程自主推进（每波结束提交紧凑 Brief、反虚荣 6 指标实测对比与单/双向门说明）？
   - **推荐：是**（`/goal` 为用户级斜杠命令，拍板后即刻启动 Wave 0–1 减负破局，再轻装推进 Wave 2–3）。
