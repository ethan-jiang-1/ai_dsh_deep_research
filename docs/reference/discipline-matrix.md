# DSH 纪律全量矩阵（逐源三态表）

> 层：参考查表。治理摘要、载体分工与维护面合同住 [policy.md](../policy.md)；本表是 [AGENTS.md](../../AGENTS.md) §纪律的**全量三态明细**（首轮清点实录 = [dsh-discipline Note](../../notes/archived/process/2026-09-24-dsh-discipline.md)）。
> 每行三态：**照搬**（原样继承，带本仓落点）/ **带证据适配**（语义保留、载体改造，带证据）/ **不适用**（带可判定重估触发——受 `discipline-na-trigger` 与 `discipline-state-vocab` 门禁把守）。源头 = `vendor/dsh` submodule（tag `dsh-v0.3.0-rc.4`，只读铁律）。

## 源目录（按需查询入口）

| 源 | 出处 | 主题 |
|---|---|---|
| 源 1 | vendor 根 AGENTS.md · Conventions | 全局不变量（fail-loud · model-visible ⟺ logged · registrations are effects） |
| 源 2 | vendor docs/testing.md | 测试教义（verify the world · 真入口 · with-key） |
| 源 3 | vendor docs/AGENTS.md | 文档标准 |
| 源 4 | vendor .agents/notes/ | Note 生命周期 |
| 源 5 | vendor docs/postmortem/ | 事故复盘 |
| 源 6 | vendor .agents/skills/ | 开发 Skill |
| 源 7 | repo-harness/08 | 仓库分类学与维护形态 |
| 源 8 | repo-harness/05/07 | 反馈分层与评估框架 |
| 源 9 | vendor/dsh 仓库结构 | submodule 结构面 |
| 源 10 | _digested/test-strategy 语料 | 测试策略增量 |
| 源 11 | 二代语料 | 独立插件仓开发闭环 |

（载体分工 · 重审触发路径 · 维护规则 = 文末三节。）

## 源 1：vendor 根 AGENTS.md · Conventions

| DSH 做法 | 本仓落点 | 状态 |
|---|---|---|
| Model-visible ⟺ logged（进模型请求的输入必须可从会话日志重建） | 会话日志即真相：L4-lite/探针断言全走 zstd 日志逐事件；手册完成判据 = 文件事实 | 照搬 |
| Misconfiguration fails loud（配置错在最早可判定点炸，不静默跳过） | verify 门禁全 fail-loud（清单正本 = [testing.md §L0](../testing.md)）；boot-run 漂移检测；architecture.md 记 ENOENT 静默空教训 | 照搬 |
| Files end with exactly one trailing newline | verify 门禁 md-utf8-newline（tracked 全量） | 照搬 |
| Add/update an Agent Note **only for lasting decision rationale**（机械与局部编辑——含本地 UI 呈现/交互——豁免；0.1.7 判据自 0.1.5 的 non-trivial 全量收窄） | AGENTS §notes 写入触发（同 diff）+ notes/AGENTS.md §什么时候必须写 Note + note-format 门禁 | 照搬（判据按 0.1.7 收窄） |
| Plugins, not loop changes（新行为走扩展点，不改 agent-loop） | 组合面（preset/skill/bundle 行）+ 观察面 client 面（`src/client/` 只注册页签/工具卡槽，D18） | 带证据适配（两处贡献都走 DSH 扩展点；agent-loop 属 vendor，本仓零改动——client 面只用 `slots`/`sidebarRightTabs` 注册面） |
| Prefer maintained dependencies over hand-rolling（真能删掉自 owned 代码与测试时） | 测试栈 Vitest 4 + `node:assert/strict`（通过 Vite 原生 `resolve.tsconfigPaths` 复用 `@deepseek-ai/*` 与 `@vitest/coverage-v8` 取代自制 CSS hook / checkJs 棘轮）；构建链引入 tsx/pnpm/tsdown（vendor 落地）而非自造。**zstd 解压是反例且有意为之**：`checks/lib/shared/zstd-read.ts` 走 `spawnSync('zstd')` 调 CLI，非 `node:zlib`——多帧拼接日志 node:zlib 只解第一帧（2026-09-24 实测整轮误判「1 事件」），该项否决见 [observability-gui](../../notes/implemented/feature/2026-09-24-observability-gui.md) 与 [layering-v2](../../notes/implemented/testing/2026-10-09-layering-v2.md) 输掉的方案 | 带证据适配（标准件**确实删掉自 owned 代码与测试**的兑现：Vitest 4 与构建链；zstd 一项经实测后**主动保留自 owned 调用段**——判据后半句「确实删掉」不成立时就不替换，正是本规则的边界） |
| Tests describe behavior, not correctness（过时行为随测试一起改） | tests/ 契约测试（evaluation-contract 对手册谓词、dashboard 对文件形状）；行为变更同 diff 改锚 | 照搬 |
| No hardcoded tunables（部署可变量必须是 config 字段） | preset 工具行 config（tool-todo allowParallelInProgress、tool-web 超时）皆声明为 config；层版本钉在运行中 dsh 的 exact 版本 | 带证据适配（载体 = cordis 行 config 而非代码 Config 类型） |
| TODO 标记分级（FIXME/TODO/XXX 按紧急度） | 沿用（仓内出现时按此分级） | 照搬 |
| Record externally perceptible breaking changes in an upgrade guide（对外可感知破坏面在其引入的变更内即写 `docs/upgrade-guide/`；0.2.0 新增） | 本仓当前为本地 tarball 交付（npm 市场 staged，尚无外部 npm 下游版本树）；上游 `vendor/dsh/docs/upgrade-guide/v*` 各版本目录逐条纳管入 `alignment-ledger.json`（`align-ledger` 门禁），本包自身换 pin 与兼容迁移由升 pin Note 承载 | 不适用（本仓尚未公开发布 npm——**重估触发**：首次执行 `npm publish` 对外分发且随后引入破坏性配置/数据面变更时） |
| Source plane vs artifact plane, never mixed（静态测试走 src，吃构建产物的测试声明依赖） | L1 双通道：preset.e2e 源码域（overlay 指 src）+ 安装域（plugin add 正式路径）；根 tsconfig 门面 = 源码面解析 | 带证据适配（两平面在本仓 = 源码域/安装域两通道，D14） |
| Design each tool's UI presentation up front（呈现先于实现设计） | 观察面确实先设计后实现：run-dashboard 走 RFC；debug-dashboard-plus 无独立 RFC（该文档名悬空，实际随 [observability-gui](../../notes/implemented/feature/2026-09-24-observability-gui.md) 落地）。preset persona/skill 是工具的行为呈现面（先定稿文本再挂载），但「R1 起逐角色先定稿」在 R1 scaffold Note 中无记载——属事后归纳，不是当时纪律 | 带证据适配（呈现面 = 观察面的先设计兑现；persona 侧是归纳而非既成纪律） |
| Plan unit/e2e/snapshot coverage for seams | testing.md 五面合同（L0–L4）先于框架定案（D6） | 带证据适配 |
| Registrations are effects（一切贡献走 ctx.effect，register 返回 disposer） | client 面 `src/client/apply.ts`（经 `src/client/index.ts` 转入）：全部注册全量 `scoped.effect(...)` 包裹（页签类型 `sidebarRightTabs.register` / 页签槽体 / 活标题槽体 / 工具卡循环逐 key `slots.inject`） | 照搬（D18 后本仓有自写 cordis 插件代码；证据 = 门禁 `client-effect-wrap` 全量断言 + `client-load.entry` 真浏览器挂载断言） |
| ~~Runtime invariants assert owned relationships~~（invariant 包规则） | **vendor 0.2.1 已删除**该条与布局行 `runtime-diagnostics/`，`packages/` 下亦无 invariant 组——本仓无需落点。**复活条件** = 上游恢复 invariant 包族 | 不适用（上游已移除——2026-10-19 复核：pin 0.1.7 有该条、0.2.1 零命中；**复活条件**：上游恢复 invariant 包族时） |
| Typed events / declaration merging / assertNever / waterfall next() / branded ids / Trust TypeScript / explicit request-spec split | TS 面消费 vendor 声明合并类型（`import type {} from '@deepseek-ai/dsh-*/client'`）；`src/guards/index.ts` 在 `--inspector` 下向 `ctx.inspector` 发布 `deep-research:guard` 事件；`src/lib/shared/markdown-mask.ts` 含 `MaskedMarkdownLines` symbol brand；`semantic-guardrails` 把守类型逃逸墙（无自定义会话 wire 事件、waterfall 监听器或 request/spec 默认化面） | 带证据适配（局部落地事件发布与 brand；开始 author 会话事件或服务时扩面） |
| Keep compiler faces explicit（host/client 各出叶配置，根仅 solution） | `packages/deep-research-pack/tsconfig.host.json` · `tsconfig.client.json` 两叶（各自拉不同的 Context 类型增强）+ solution-only 根 `tsconfig.json`（`files: []` + references）；构建 = `tsc -b .` | 照搬 |
| ESM everywhere / 包命名与 rescope / cordis peer 约定 | `packages/deep-research-pack/package.json` 已切 `private: false`、`type: "module"`，全量宿主/客户端依赖走 optional `peerDependencies`（范围与 `engines.dsh` 强绑定，由 `pack-deps` 把守）；当前本地 tarball 交付、npm 发布 staged | 带证据适配（ESM + optional `peerDependencies` + `export-dist` 剥离 `workspace:*` 已由 `pack.e2e` / `lifecycle.entry` 实证；`rescope` 不适用因本仓零 vendor 补丁） |
| Client UI copy is locale-owned | 驾驶舱 chrome（`zh-cockpit.ts` / `en-cockpit.ts`）、折算层数据文本（`zh-fold.ts` / `en-fold.ts`）与内置打法展示投影已全量双语字典化，由 [client-locale](../../tests/cockpit/client/locales/client-locale.spec.ts) / `cjk-source` 把守；仅模型面 prompt 与工作区产物保持中文 canonical 不翻译 | 带证据适配（UI 展示面已全量 `zh/en` 字典化 + `cockpit-locale.entry` 实证；模型面 prompt 按产品定位保持单语 canonical） |
| Choose PR history deliberately / GitHub stacks / Labels taxonomy | 无 GitHub PR 流（本地单仓窄切片提交） | 不适用（等价物 = 窄证据切片 commit 纪律 + pre-commit 门禁；**重估触发**：需多 commit 叠加审阅的 PR 流出现时） |
| Both SDKs project the loop | 仓内 `mcp/` 维护独立私有包 `dsh-deep-research-mcp`（source-only，经 `mcp/src/sdk-client.ts` 驱动 DSH SDK，含 stdio/Streamable HTTP 与沙箱 T0）；未对外发布双运行时 SDK | 带证据适配（存在私有 MCP SDK 客户端投影层；无对外公开发行双 SDK） |

## 源 2：vendor docs/testing.md

| DSH 做法 | 本仓落点 | 状态 |
|---|---|---|
| Tiers：keyless（无凭据可跑）与 with-key 分层 | 档位词汇（AGENTS §密钥）：verify/tests/smokes keyless；l4-lite / team-preflight / entry-chain-probe / client-hitl 真模型档 | 照搬 |
| Verify the world, not the self-report | evaluation L4 判据 + 手册完成判据 + 探针留档人工复核 | 照搬 |
| Test the real entry path（发布产物路径） | release.entry L2：pack → 干净 profile → plugin add → 安装域冒烟 | 照搬 |
| Prefer the real implementation over a mock | L1 真挂载档（真会话断言工具/skill 面——dump/roster 可见不算） | 照搬 |
| The with-key policy: inference is cheap（语义面用真模型证） | 真模型档脚本（清单正本 = AGENTS §密钥）；入口链探针 = 语义漂移的真模型检测 | 照搬 |
| Test resolution: source plane only | keyless 回归断言 tracked 源文件（md-utf8-newline 改 git ls-files 驱动即为此则——运行区不扫，live run 实证） | 带证据适配 |
| Snapshot tests（关键用户可见变更更新录制快照） | `snapshots/replay/<scene>/` 场景证据层：`snapshot.json` 声明 case/`roleFace`/录制身份（`source.codeAnchor` + `vendor` + `recordedAt`），夹具 = 真模型录制的 Session 投影件；`snapshot-replay.entry` 三层判据（A 回放收尾逐字命中 / B 组装请求 diff = persona + 全部 request/header + 四处 user/message 注入（含时钟序列）〔工作区指令 / skill 目录 / 运行时上下文〕+ **脚本位全消费** / C 渲染金标准）+ 真模型档会话日志断言（zstd 逐事件）+ `client-load.entry` 真浏览器断言。录制通道 = `tools/record/record-role-fixture.ts`（真模型档，`recording: live`）；投影件被 DSH 真 parser 读通的语料守卫 = [session-fixture-corpus](../../tests/contracts/session-fixture-corpus.spec.ts) | 照搬（录制 / replay / refresh 三态与世代规则见 [snapshots/README](../../snapshots/README.md)） |
| Test subprocess launch modes（构建产物/源码启动模式分立） | 本仓不设双启动模式：冒烟子进程一律走 tsx 源码通道（`node --import tsx/esm vendor/dsh/apps/cli/src/bin.ts`）；构建产物另有在场断言（`lib/client.js` 经 exports["./client"] 由 `client-load.entry` 加载，缺件由 `vendor-artifacts` 自检拦） | 不适用（现无分立需求——**重估触发**：冒烟开始以构建产物（非 tsx 源码）启动 CLI，或引入第二种启动入口时） |

## 源 3：vendor docs/AGENTS.md（文档标准）

| DSH 做法 | 本仓落点 | 状态 |
|---|---|---|
| Tier 分类法：一处事实一个家（docs 只写 now） | `docs/README.md` 文档地图分层原则；docs/notes/_backlog 三层分工。0.3.0 上游新增 `docs/core-guidelines/`（编号设计规则）与 `docs/defensive-patterns/` 必读层；本仓未另建设计规则目录，设计规则仍住 `docs/contracts/` + `docs/AGENTS.md`（重估触发：设计规则量到需要独立层时） | 照搬（层级扩展 = 带证据适配） |
| Wordcount budgets（入口文件词数顶） | verify 门禁 `doc-budgets`（逐件 UTF-8 字节上限——vendor `verify-doc-budgets` 中文等价；上限正本 = [checks/doc-budgets.json](../../checks/doc-budgets.json)，此处不复制计数；超顶处置序 = 下放>压缩>升顶须同变更登记理由） | 带证据适配 |
| Cross-reference with machine-checkable links, never free prose | 上游含两个机检面：链接可解析 + 禁 commit id 引用；0.3.0 再禁链接带行号。本仓只落链接可解析（md-links，全 tracked md 的方括号圆括号语法）；禁 commit id 与禁行号零对应物——正文写 commit 哈希不会被任何门禁拦。entry-chain 门禁只断言文件存在、不判指针语义，不构成兜底 | 带证据适配（语义被收窄：链接面已机检，禁 commit id / 行号面未落；引入条件 = 出现引用 commit 或行号漂移时补门禁） |
| Slop checklist（文档废话清单） | 上游是 9 条可运行审计。本仓已机械化其中至少两条：`count-free`（禁把易漂移计数写进文档）、`doc-now-only`（只写当前合同、不写历史时态）；其余条目定性吸收进行文规范 | 带证据适配（部分机械化：2 条成门禁，余为规范；不是未机械化） |
| 一段一行（`verify-md-wrap` 门禁） | 硬折行 ~90 列 | 不适用（登记偏离）：中文优先仓折行是既有惯例，整仓重排会淹没审阅（成本 > 收益）；引入条件 = 转英文或双语文档时 |
| 双语配对：`*.zh.md` + `.i18n.yaml` hash sidecar | 单语仓 | 不适用（转双语或对外分发时重估） |
| 站点投影：`website/.generated/` | 无站点 | 不适用（本仓无对外文档站——**重估触发**：建立对外文档站或站点投影时） |

## 源 4：vendor .agents/notes/（Note 生命周期规则）

| DSH 做法 | 本仓落点 | 状态 |
|---|---|---|
| Agent Note 生命周期（proposed/implemented/rejected + archived 冻结） | notes/ 四目录全在场：proposed/ · implemented/ · **[archived/](../../notes/archived/AGENTS.md)**（冻结快照，含事故复盘；仓根 `.rgignore` 默认屏蔽检索，核心负知识留活跃）· rejected/（`note-owner` 强制活 `docs/` 入链）；`postmortem/` 已退役迁入 `archived/`；冻结纪律 = archived/AGENTS | 照搬 |
| Every new Note triggers a supersession check（同决定搜树：更新/互链/吸收后删） | [notes/AGENTS.md](../../notes/AGENTS.md) §每新增一篇 Note：取代与复活核销检查 + [notes/README.md](../../notes/README.md) §主动清理（SDLC reference 01 吸纳） | 照搬 |
| Alternatives considered mandatory（没记击败了什么 = 会重开讼） | guides/dev-loop.md §4 骨架 + note-format 门禁（`## Alternatives considered` 在场断言） | 照搬 |
| Implemented Note 保持 current（路径/默认值随实现同 diff；逆转写新 Note 互链） | [notes/implemented/AGENTS.md](../../notes/implemented/AGENTS.md) 头注 + [notes/README.md](../../notes/README.md) 时态表；毕业 = 正文改写（guides/dev-loop.md §4）。（根 AGENTS §notes 已压成指针，具体条文在子树——2026-10-19 复核修正） | 照搬 |
| Note 格式机械化（verify-agent-note-format） | verify 门禁 note-format（regex 版 + grandfather 条款——本仓轻量适配） | 带证据适配 |
| 归档树 append-only hash manifest | `notes/archived/manifest.json` sha256 封印清单 + `tools/record/record-archive-seal.ts` + `note-seal` 门禁（逐篇校验 `Status: implemented` / `Archived: YYYY-MM-DD` 元数据与零字节漂移） | 照搬 |

## 源 5：vendor docs/postmortem/（事故复盘）

vendor 的事故复盘住在 **`docs/postmortem/`**（编号条目 + `README.md` 定义进门判据），
不在 `.agents/notes/` 下。判据 = **bug 到达了不该到达的地方**（真实用户 / 已合并 PR /
一次 release），产出重点是"为什么流程放它过去"与随后新增的 guardrail；编号 `NNNN-<slug>`，
双语三件套。

| DSH 做法 | 本仓落点 | 状态 |
|---|---|---|
| 事故复盘的进门判据（到达不该到达的地方）+ 编号条目 + 必须链接由事故催生的 guardrails | 本仓不设独立目录：判据与五节骨架（症状/为什么没早发现/根因/修复/新增防线）= [notes/README §事故复盘](../../notes/README.md)；事故原文冻结在 [notes/archived/](../../notes/archived/AGENTS.md)（2026-10-30 层退役迁入）；产物落 `testing.md` / `triggers.md` 才闭环 | 带证据适配 |
| 层的位置：`docs/postmortem/`（与"当前合同"同层，属文档 tier 表一行） | 事故原文冻结在 `notes/archived/`（历史证据层；2026-10-30 由 `notes/postmortem/` 退役迁入）；活跃判据 = [notes/README §事故复盘](../../notes/README.md) | 带证据适配（登记偏离：docs 只写 now，事故叙事归冻结证据层） |
| 双子语三件套 | 单语 | 不适用（同全仓单语登记——**重估触发**：转双语交付时） |

## 源 6：vendor .agents/skills/（开发 Skill——2026-09-25 吸纳，`.agents/skills/` 落地）

| DSH 做法 | 本仓落点 | 状态 |
|---|---|---|
| 两类同名 Skill 严格区分：repository development Skills（`.agents/skills/`，服务改仓库的 coding agent）vs runtime Skill capability（`packages/skill/`，服务运行侧 agent） | 本仓两侧都有且分家：`.agents/skills/`（开发技能，清单 = 盘上目录）+ `packages/deep-research-pack/presets/*/skills/`（研究角色运行时技能） | 照搬 |
| Skill 的定位 = 可复用工作流 + 专门判断标准（不是公开 API，也不是自动门禁） | 各开发技能带触发条件/步骤/完成判据；机制细节仍链接 owner 文档而非复制 | 照搬 |
| 五步调用：Match（description 命中）→ Load（读全文，不从摘要猜）→ Resolve sources（读 owner）→ Apply judgment → Verify and report | 技能正文按此组织；`dev-skill-format` 门禁断言 frontmatter 在场且 `name` = 目录名 | 带证据适配（门禁为 regex 版，非 vendor 的 schema 校验） |
| Skill ≠ gate：机械可判的下沉到类型/脚本/invariant，语义留给 review | 本仓分工表见末节「载体分工」 | 照搬 |
| 按需加载控制上下文成本（progressive disclosure） | AGENTS 只放常驻（入口链 + 布局树 + 三行命令速查 + 指针），完整命令与流程按需加载（全档命令正本 = guides/dev-loop.md §2） | 照搬 |

## 源 7：仓库分类学与维护形态（vendor `repo-harness/08`，2026-09-25 吸纳）

**内容的五种维护形态**（DSH 用"哪只手能改它"分类，而不是"静态/动态"二分）：

| 形态 | DSH 例子 | 本仓实例 | 机器边界 |
|---|---|---|---|
| 手写维护 | AGENTS、docs、README、活动 Note、Skills | 全部 `docs/`、`notes/`、`AGENTS.md`、presets、skills | 结构受门禁（预算/格式/链接），内容人写 |
| 生成 + freshness 门禁 | tool/config/persistence catalog、module-graph | `tools/record/research.overlay.yml`（`overlay-fresh`）+ `_dist/安装手册.md`（`dist-manual-version`）+ `docs/reference/{package-catalog,cockpit-registry,gates-ledger}.generated.md`（`docs-reference-fresh`） | 改源不重生成即红（门禁机械对账） |
| 混合（生成区嵌手写页） | subsystem 页的 cordis-surface 区、type-equiv 块 | `packages/deep-research-pack/presets/<role>.patch.yml`（手写）↔ `tools/record/research.overlay.yml`（渲染生成）+ profile 镜像（同事实的第二落点）——由 `boot-run.sh` 漂移检测承担 freshness | 漂移即 fail-loud |
| 录制（机器写、人审、封存不改） | snapshots/、archived Note、persistence releases | run bundle（`research-workspace/drt_*` 在飞 + `archive/` 已交付）——gitignored 运行区，事实由 bundle 文件承载 | 不进 L0（运行区不扫）；完整性归 run 内 critic + 观察面谓词 |
| 投影（canonical 源的抛弃型派生物） | `website/.generated/`（vendor 站点产物，不入库） | `runtime/smoke-workspace/dashboard.html`（canonical = 会话日志 + bundle 文件） | 随时可重建；永不手改、永不入库 |

**一个事实一个 owner / 目录树即清单 / 不建第二份索引**：`notes/` 不设集中 INDEX（路径 =
生命周期 + 日期 + 主题）；各子目录的 README 门牌（`note-status` 门禁强制在场）是本仓对
"不建索引"的**登记偏离**：人读场景优先（原 `research/` 索引面随其 2026-09-27 清并并入
implemented/ 而退役）。

**vendor = 所有权边界**：DSH 把框架层 vendor 进仓（可审计、可打补丁、钉版本）并要求
"离上游的每一处分叉都留痕"；本仓用 **pinned submodule**（钉 commit，只读铁律，`vendor-pin`
+ `vendor-clean` 把守）——更强的不变量（零分叉），代价是本地修改只能走上游或升 pin。

## 源 8：反馈分层与评估框架（vendor `repo-harness/05`/`07`，2026-09-25 吸纳）

**六层反馈 ↔ 本仓五面**（每层只拥有自己观察得到的性质）：

| DSH 层 | 能证明 | 本仓对应 | 命令 |
|---|---|---|---|
| 编译期 | 类型与穷举分支 | pack 双面编译（host/client 两叶 → `lib/types/**`） | `cd packages/deep-research-pack && pnpm build` |
| Load / parser | 输入在最早可解析点合法 | L0 门禁 + cordis 行校验 | `node checks/verify/verify.ts` |
| 局部行为 | 模块正例/错误/生命周期 | L0 契约测试 | `pnpm test` |
| 组装行为 | 真实入口产生预期外部结果 | L1 真挂载 + L2 安装形状 | `preset.e2e`（`DSH_SMOKE_REAL=1`）/ `release.entry` |
| 运行时关系 | 活系统中的 owner relationship | 本仓等价物 = 真模型档与 run 内 critic（无 invariant companion 面） | `l4-lite.e2e` / `team-preflight.e2e` / `entry-chain-probe` / `client-hitl.entry` |
| 语义判断 | 意图、架构、风险与证据对齐 | 人工验收 + run 内 critic | 用户验收 / `review.md` |

**三问自检**（评估任何 development harness，vendor `repo-harness/07` 归纳）：
① 规则住在哪里（人脑 vs 可搜索文档/类型/生成索引/可执行检查）→ 本仓：AGENTS 入口链 +
docs 合同 + notes 记忆 + 门禁（清单正本 = [testing.md](../testing.md) §L0）；
② 正确入口是否明确（能否从目标找到 owner、范本与升级条件）→ 本仓：布局树 + 参与阶梯
（[guides/plugin-authoring.md §参与阶梯](../guides/plugin-authoring.md)）+ `.agents/skills/` 范本；
③ 错误何时被发现（编译/加载/局部/运行时/push 前/评审/生产）→ 本仓：pre-commit 门禁 +
契约测试 + 三级冒烟 + 真模型档 + 人工验收。

## 载体分工

谁回答什么（vendor `repo-harness/03` §Skill 不等于 gate，2026-09-25 吸纳）：

| 载体 | 擅长回答 | 不能替代 | 本仓实例 |
|---|---|---|---|
| `AGENTS.md` | 每轮必须遵守什么 | 情境化长流程、全档命令表 | 入口链、布局树、命令速查、纪律指针 |
| `docs/` 合同面 | 系统**现在**是什么、怎么用 | 决策历史 | `testing.md`、`reference/discipline-matrix.md`、`contracts/`、`guides/` |
| Skill（`.agents/skills/`） | 面对某类任务怎样调查、判断、验证 | 确定性 pass/fail | 换 pin / 加角色 / 写门禁 / 跑 run / 改轨道 / 交付自审 / 复现间歇缺陷 |
| 门禁与契约测试 | 一个可机械条件是否满足 | 意图与设计质量 | `checks/verify/verify.ts` + `tests/` |
| Agent Note（`notes/`） | 为什么这样决定、放弃了什么 | 当前 API 的唯一说明 | proposed（将来）/ implemented（过去）|
| 运行区记录 | 这次实际发生了什么 | 可复现的回归证据 | `drt_*` bundle、会话日志、仪表盘投影 |

组合使用的判据：规则改变 → 只改规则 owner；Skill 只**链接** owner 不复制；门禁只判条件，
语义判断留给 review 与用户验收。

## 源 9：vendor 本体仓库结构（`vendor/dsh/` 钉住 submodule）

> 语料（源 1–8 的部分行）是对 0.1.7 的**描述**；下面这些是从我们钉住的 **vendor 本体**
> 直接读出的结构约定——语料未覆盖，是"对齐"的硬面。

| DSH 做法 | 本仓落点 | 状态 |
|---|---|---|
| **子树 `AGENTS.md` 层**：根只放每轮常驻指令（1–3 行 + 链 home），子树专属指令放子树 `AGENTS.md`（vendor 28 份） | 七份子树 AGENTS.md（`docs/` · `checks/` · `notes/` · `packages/deep-research-pack/` · [mcp/](../../mcp/AGENTS.md) · [tests/](../../tests/AGENTS.md) · [_backlog](../../_backlog/AGENTS.md)）；`entry-chain` 门禁把守成员在场 | 照搬 |
| `docs/AGENTS.md` = 文档标准：层级归属（一个事实一个家）/ 写作规则 / slop 清单 / 预算处置序 / 机检链接 | [docs/AGENTS.md](../AGENTS.md)：tier 表、写作规则、slop 清单（中文适配）、`## 已知限制与延后工作` 节约定 | 带证据适配 |
| 预算由 **manifest 拥有**（`scripts/doc-budgets.manifest.json`），门禁拒超限**与缺登记** | [checks/doc-budgets.json](../../checks/doc-budgets.json) + 门禁 `doc-budgets`（登记项须存在且不超限；仓内新增 AGENTS.md 未登记即红） | 带证据适配（度量词数 → UTF-8 字节上限：CJK 词数不可靠且与 vendor 字节预算一致） |
| `scripts/AGENTS.md` = 门禁写作规则（无 shell / 端口与临时路径自持有 / 只在单独运行通过的 spec 是缺陷） | [checks/AGENTS.md](../../checks/AGENTS.md)：范围（git ls-files tracked-only）、剥 `GIT_*`、端口独占、stdlib-only 分层 | 带证据适配（换成我们的实测教训） |
| `packages/AGENTS.md` = 包级约定（插件导出形态 / 当前 owner 与需求 / 限制节） | [packages/deep-research-pack/AGENTS.md](../../packages/deep-research-pack/AGENTS.md)：三处同步、模型可见面 + 重启、roster 单一事实源、**部署义务**（发布集/种子/部署脚本变更跑 L2） | 带证据适配（配置为主 + 一个 client 面版） |
| `.agents/notes/AGENTS.md` = Note 子树常设指令（**取代检查硬触发**） | [notes/AGENTS.md](../../notes/AGENTS.md)：写入触发 + 取代检查 + 格式与毕业；根只留指针 | 照搬 |
| Note 头三行恰为 `# Agent Note: <title>` / 空 / `Status: <status>`（**裸值，无日期括号**），与生命周期目录互验；rejected 的理由用 `—` 附在状态行 | **同构**（2026-11-30）：四行头 `# Agent Note:` / 空 / `Status:` / 空，全文件唯一；`## Problem` 开篇 + `## Decision` / `## Alternatives considered` / `## Consequences`（rejected 为 `## Proposal`）；提案期标题禁入 implemented；前格式豁免 = 上游同源注释（仅 2026-11-30 前）；正本 = [notes/README](../../notes/README.md)，机械面 = `note-format` | 照搬（机器 token / 骨架 / 封印三项已落地；退役 `> 状态：` banner 与 `grandfather` 注释） |
| 包 README 的 `## Known Limitations and Deferred Work` 固定节 | `## 已知限制与延后工作` 写进 docs/AGENTS.md 与包 AGENTS | 照搬 |
| 根 AGENTS 的 “Editing these instructions” 节 | 根新增 §编辑这些指令（预算 manifest / 子树归属 / 门禁把守） | 照搬 |
| `.agents/skills/` 命名带产品前缀（`dsh-`），少数通用技能无前缀 | 开发技能一律无前缀（与 vendor 的 `agent-experience`、`record-browser-gif` 同风格）；本仓没有产品前缀面，因为技能是仓内开发技能而非随包发布的用户技能 | 不适用（本仓无随包发布用户技能面；引入条件 = 本仓开始对外发布技能集时） |
| **一段一行**（`verify-md-wrap` 门禁） | 本仓用硬折行 ~90 列，是同一规则（控制行宽以利审阅）的不同实现；上游一条一行是为了收窄 diff 噪声，本仓折行同样收窄横向滚动。没有 `verify-md-wrap` 门禁，靠惯例 | 带证据适配（同规则不同实现：无门禁、靠惯例；引入条件 = 折行漂移成审阅负担时补 wrap 门禁） |
| `docs/defensive-patterns/`（0.2.1 起为五卷目录：general / package-surface / client-components / conversation-and-session / remote-and-api，双语对 + i18n sidecar；0.3.0 新增 `docs/core-guidelines/` 五卷设计规则并要求 coding 前必读） | 主体已按职责本地化并接入机检闭环：观察面与折算层红线（One value states one fact / Honor contracts on BOTH sides / Identity & disposal / Narrow inject / Timing correctness）→ [contracts/client-ui.md §5.1](../contracts/client-ui.md#defensive-redlines) + 机检守卫 [semantic-guardrails](../../tests/checks/repo/semantic-guardrails.test.ts) + [skill-parser-contract](../../tests/contracts/skill-parser-contract.spec.ts)；门禁与子进程陷阱 → [checks/AGENTS.md](../../checks/AGENTS.md)；事故与教训 → notes/archived/ 的事故复盘与各毕业 Note | 带证据适配（重点 TS/契约条目内化至 contracts/client-ui.md 并由语义门禁与双向扫描强制；Cordis host/store-spec 类纯上游骨架按适用面取舍） |

vendor 根部其余结构面的处置（二轮逐项登记，避免"没抄=遗漏"的误读）：

| vendor 文件/目录 | 本仓处置 |
|---|---|
| `.claude/skills` symlink 与 root `CLAUDE.md` | 不适用：本仓完全没有 Claude Code 参与开发，禁止保留 `.claude/` 目录与 `CLAUDE.md`（开发技能正本 = `.agents/skills/`，入口 = `AGENTS.md`）；引入条件 = 正式接入 Claude 系开发工具时 |
| `docs/glossary.md` | 已具备：`docs/reference/glossary.md`（一个概念一个 canonical term，含 DSH↔本仓对照） |
| `docs/development.md` · `docs/testing.md` · `docs/architecture.md` · `docs/cookbook/` · `docs/subsystems/` | 已具备（16 文件核心骨架对齐）：`guides/dev-loop.md` · `testing.md` · `architecture.md` · `guides/{bootstrap,run-ops,plugin-authoring}.md` · `contracts/` |
| `docs/i18n/` · `docs/user/` · `website/` | 不适用：单语、无对外产品文档站与站点投影 |
| `snapshots/`（session 回放 fixture） | **已具备（带证据适配）**：[snapshots/](../../snapshots/README.md) 场景证据层——研究角色场景 [场景证据层 snapshots/](../../snapshots/README.md) 的 `snapshot.json` 由 [replay-scene](../../checks/lib/harness/replay-scene.ts) 消费并驱动 [snapshot-replay.entry](../../checks/smoke/snapshot-replay.entry.ts)（keyless，禁 llm-deepseek + 插 vendor `dsh-llm-replay`）；纯函数夹具仍住 `tests/fixtures/`；判据见本表源 2 "Snapshot tests" 行 |
| `benchmarks/` · `native/` · `python/` · `patches/` · `apps/` | 不适用：本仓无这些发布 lane 与运行时面 |
| `CONTRIBUTING.md` · `SAFETY.md` · `SECURITY` · `THIRD_PARTY_NOTICES.md` · `BRAND_GUIDELINES.md` | **已具备（2026-10-25 开源发布）**：`CONTRIBUTING.md` / `SECURITY.md` / `.github/workflows/ci.yml`；`SAFETY.md`、`THIRD_PARTY_NOTICES.md`、`BRAND_GUIDELINES.md` 仍不适用（无运行时安全授权面、无捆绑第三方代码、无独立品牌资产政策）；重估触发 = 出现外部贡献分级审批或捆绑第三方代码时 |
| `.editorconfig` · `.gitattributes` · lint（oxlint）· 重复代码检测（jscpd）· vitest 系列配置 · `lefthook.yml` | `.editorconfig` / `.gitattributes` 已具备（`repo-conventions` 把守）；**双速 `oxlint`、`jscpd` 与 `Vitest 4` 已采纳**——[.oxlintrc.json](../../.oxlintrc.json)（`typeAware: true` + `sonarjs` + `@stylistic/max-len: 140` 覆盖 `pack/src`、`tests` 与维护脚本面 `{checks,probes,tools}`；脚本面只关 `@stylistic/*` 格式规则）、[.oxlintrc.staged.json](../../.oxlintrc.staged.json)（极速无类型 pre-commit/keyless 档）、[.jscpd.json](../../.jscpd.json)（`pack/src` + `mcp/src` + `{checks,probes,tools}` 零克隆）与 [vitest.config.ts](../../vitest.config.ts)（`spec` / `checks` / `vendor` 三车道 + `@vitest/coverage-v8`），连同 `client-domain-graph` / `module-entrypoint-graph` / `no-unknown-casts` / `language-discipline` 由 [code-discipline.md](../contracts/code-discipline.md) 统筹（原 `export-jsdoc` AST 门禁已于 2026-12-29 按 D2 退役，改由 `review-standards.md` + `pack.e2e.ts` `NodeNext` 编译把守）；维护脚本层已于 `ts-03` 收敛为严格 `.ts`（`tsc` 零诊断 + 严格档 oxlint 零诊断），`lefthook.yml` 暂由 `tools/hooks/pre-commit` + `pnpm verify` 承担 |
| `LICENSE` | **已定：MIT**（2026-10-25 开源发布；根与 pack 各一份 [LICENSE](../../LICENSE)，两处 `package.json` 均 `license: MIT`；pack `private: false` 可发布）——决定与输掉的方案 = [开源发布 Note](../../notes/archived/process/2026-10-25-open-source-launch.md) |

<a id="source-10"></a>
## 源 10：_digested/test-strategy 语料（测试策略消化 16 篇；catalog 基线 = rc.5，7 篇 reverified / 9 篇 carried；见 [reference/external.md](./external.md)）

> 语料身份与吸收落点 = [reference/external.md](./external.md)；对照总账正本 = test-strategy 采纳
> Note（[notes/implemented/testing/2026-10-04-test-strategy-adoption.md](../../notes/implemented/testing/2026-10-04-test-strategy-adoption.md)）。
> 本表只收语料带来的**增量**结论；与源 1–9 重复的教义不重复登记。

| 语料教义 | 本仓落点 | 状态 |
|---|---|---|
| 证据匹配面（改动的面 ↔ 证据类型） | [guides/dev-loop.md §2 任务型路由表](../guides/dev-loop.md) + [guides/plugin-authoring.md §自写代码证据阶梯](../guides/plugin-authoring.md) + 根 AGENTS §纪律常驻指针 | 照搬（增量 = 常驻化：路由表与阶梯本就分住 guides/dev-loop.md §2 与 guides/plugin-authoring.md，本条只是把指针常驻进根 AGENTS§纪律） |
| 可靠性三纪律：retry 白名单 / 等待显式状态 / 释放到静默 | [checks/AGENTS §冒烟脚本可靠性纪律](../../checks/AGENTS.md) | 照搬（载体 = 冒烟脚本层） |
| 防假绿 verdict 契约（0 绿 / 1 红 / 2 未跑；未跑 ≠ 通过） | 真模型档脚本既有行为 → checks/AGENTS.md 契约化 + `tests/checks/shared/smoke-contract.test.ts` 机械钉住 | 带证据适配（行为先在，语料后成文） |
| 插件五台阶证据阶梯（导出守卫 → 行为 → 注册生命周期 → 真挂载 → 组装面） | [guides/plugin-authoring.md §自写代码证据阶梯](../guides/plugin-authoring.md) + `tests/pack/contract/export-shape.spec.ts`（台阶①）+ verify 门禁 `client-effect-wrap`（台阶③） | 带证据适配（自写代码面 = 驾驶舱） |
| registrations are effects 的 HMR 投影（dispose 即撤销贡献） | 驾驶舱 slot 注册包 effect + 门禁 `client-effect-wrap` 静态把守（正则查包裹，不判 dispose 是否真发生）；HMR 行为断言不做（迭代循环走重启）。2026-10-19 实测该门禁的盲区：`ctx.inject(..., scoped => scoped.effect(...))` 里 scoped 作用域在回调返回后失活，注册被静默撤销，门禁照绿——静态包裹证明不了生命周期正确 | 带证据适配（静态收口形态；dispose 行为面未验证，2026-10-19 撞到真失效一次，修法 = 效果挂根 ctx 而非注入作用域） |
| fix fixtures, not normalizers（证据不许磨到跟 bug 吻合） | [tests/AGENTS「改夹具先想红」](../../tests/AGENTS.md) + guides/dev-loop.md 金标准红线（只许 `--update-expected` 重写，不许放宽比对） | 照搬 |
| 后缀即层 / 命名即所有权（expected-filenames 门禁强制改名） | [checks/AGENTS §依赖与分层「命名即层」](../../checks/AGENTS.md)（后缀申报证据类型与档位）+ 真模型档登记制 closed set（tests/checks/shared/smoke-contract.test.ts 对账"要求凭据的脚本恰为名单"） | 带证据适配（本仓车道 = glob + 目录形态，非多 vitest 配置） |
| prove-it-red 前向化到契约测试（不只门禁） | tests/AGENTS 的反证规则（新契约测试同 diff 注入回归看红再还原）+ 门禁 `guard-red-record` 机械把守「负例留证/夹具留证」块。所称「承重四文件抽检」在采纳 Note 中**不存在**（原记误引），已删 | 带证据适配（规则与门禁都在位；但「抽检」这一执行形态本仓未确立，不为无实据的做法背书） |
| **测试代码自身也过静态门**（lint 覆盖全仓含 tests；typecheck 覆盖测试文件） | `tests/` 已全面收敛至 Vitest 4 + 严格 [tsconfig.tests.json](../../tsconfig.tests.json) / [tsconfig.tests.client.json](../../tsconfig.tests.client.json)（并入 `pnpm typecheck` 零诊断）+ [.oxlintrc.json](../../.oxlintrc.json) `typeAware: true` + `reportUnusedDisableDirectives: error`（原 `checkJs` 棘轮与 CSS Hook 已退役；维护脚本面同期由 `ts-03` 收口） | 照搬（`tests/` 与维护脚本面均实现严格 TS + type-aware Oxlint 全覆盖） |
| **corpus 守卫：committed Session 夹具必须被真 parser 读通** | 语料根 = `snapshots/**`（每份 `.jsonl` 是 DSH 投影件）+ 逐条登记的仓外投影件；非语料件（种子 home / 手写事件流）逐条登记理由，登记件消失或出现未登记 `.jsonl` 同样判红 | 照搬（[session-fixture-corpus](../../tests/contracts/session-fixture-corpus.spec.ts)） |
| **`assertConsumed`：回放要证脚本位全消费** | `compareReplaySettlements` 双向计数（录制几次模型结算，live 就必须消费几次）；`snapshot-replay` B 层每场景一条 | 照搬（[replay-request](../../checks/lib/shared/replay-request.ts) · 实测 scout 5/5、其余 1/1） |
| fixture 守卫先于比较（形状 corpus 层） | [checks/lib/harness/replay-scene.ts](../../checks/lib/harness/replay-scene.ts)：比较前 fail-loud 拒绝相对路径/穿越/**symlink**/manifest 结构/角色 roster 齐整/case 唯一/**夹具路径重复**（14 条守卫）；消费测试钉语义，守卫钉形状，两层不同面 | 带证据适配（2026-10-19 复核修正：原判「不适用」与实况相反——等价物早已在该模块） |
| 快照世代模型 / record-refresh 分叉 / 平台变体 | `sessionFormat` 钉代（replay-scene.ts:58 强制 = 4，换代须新 `session.vN.jsonl` + 人审，snapshots/README 登记）；`--update-expected` = refresh 语义；record = 真录制（`tools/record/record-role-fixture.ts`）；**平台变体（posixOnly/pwshOnly）不适用**（本仓单平台） | 带证据适配（世代/refresh 已落地；仅平台变体不适用——2026-10-19 复核修正原「不适用」整行） |
| 七层宪法层 / coverage 门 / run-gates DAG / 性能基准层 / flake 八分类 | 维持五面合同与偏离登记（L0–L4 已是证据形态分层） | 不适用（理由 = 采纳 Note 输掉的方案；**重估触发**：现有 L0–L4 分层被证明不足（出现该分层接不住的真实缺陷类别）时） |

<a id="source-11"></a>
## 源 11：_dsh_plugin_agent_ready_development 语料（二代，独立插件仓专版）

> 语料身份与钉版 = [reference/external.md](./external.md)；对照总账正本 = [吸收审计毕业 Note](../../notes/implemented/process/2026-10-07-dsh-plugin-corpus-absorption.md)（通读范围、已具备逐件对照表、痛点归因与输掉的方案）。本表只收**二代增量**结论；一代语料已覆盖的不重复登记。

| 二代语料增量 | 本仓落点 | 状态 |
|---|---|---|
| 交付判断四角色：机械检查 / 语义评审 / 批准 / 显式交互——各证明不同的东西，互不冒充 | [testing.md §五面的退出语义、完成判断四分离与作用域](../testing.md) + [reviewing-a-delivery](../../.agents/skills/reviewing-a-delivery/SKILL.md) 技能（语义自审层——agent 可自主完成的角色） | 照搬（判据固化 + 技能载体） |
| 完成判断公理：能加载 ≠ 有行为证据 ≠ 能安装 ≠ 已获交付批准 | [testing.md §五面的退出语义、完成判断四分离与作用域](../testing.md)（四结果 ↔ L1 挂载 / L1 行为断言 / L2 / 收尾对账+用户批准） | 照搬 |
| 门禁自测模式（语料 verify.spec.mjs：完整副本 + 真实 verifier 入口 + invalid case 真被拒才算数） | [gates.e2e](../../checks/smoke/gates.e2e.ts)（临时副本 + 注入回归经真实 verify 入口点名报红 + 零注入对照组防断言空转）+ [tests/checks/harness/verify-gates.test.ts](../../tests/checks/harness/verify-gates.test.ts)（案例表 ↔ gates 数组静态对账） | 带证据适配（子进程归 smoke 道——layering 禁默认回归 spawn；副本 = tracked 全量，等价 fresh clone——曾有的「运行区链接目标补拷」对冲已随 BUG-016 修复移除） |
| 验证词汇：oracle 独立预期 / real composition / semantic review | [reference/glossary.md](./glossary.md) 验证词汇行 | 照搬 |
| 六误区清单（goal≠验收 / mock-only / 刷新≠接受 / 空 invariant / agent-loop / 不抄主仓治理） | 逐条散落既有登记（D6 / L1 真挂载 / tests·AGENTS fix fixtures / 本表源 1 与 alignment-ledger / 不适用登记）——不另立第二份清单（理由 = [毕业 Note](../../notes/implemented/process/2026-10-07-dsh-plugin-corpus-absorption.md) 输掉的方案） | 带证据适配（散落形态：六条各自有登记载体，本条不另立第二份清单——理由见毕业 Note 输掉的方案；散落 = 需按条检索，不是免检） |
| 主仓治理全套（Issue/PR policy、weighted approval、stacked PR、release lane、`.github/` 执行层） | 最小开源治理 = keyless CI（[ci.yml](../../.github/workflows/ci.yml)）+ 本地 pre-commit + 窄切片 + 收尾对账；Issue/PR policy、weighted approval、stacked PR、release lane 未采纳 | 带证据适配（2026-10-25 开源发布：CI 骨架落地；其余治理面的重估 = 需要外部贡献者分级审批、堆叠 PR 或自动化发布时） |

## 重审触发路径

升 pin 时按此清单逐条复核（语料 `_coverage` 模式吸纳）：

换 `vendor/dsh` tag 时，下列**我们赖以立论的 vendor 源**逐条重读并核对本表与 `docs/`：

- 根 `AGENTS.md`（Conventions / Editing these instructions / Vendoring policy）；
- `docs/AGENTS.md`（文档标准与预算表）、`docs/testing.md`、`docs/architecture.md`；
- `scripts/AGENTS.md`、`scripts/doc-budgets.manifest.json`、`scripts/run-gates.ts`；
- `packages/AGENTS.md`、`packages/README.md`；
- `.agents/notes/{README,AGENTS,implemented/AGENTS,archived/AGENTS}.md`；
- `.agents/skills/**`（清单与 frontmatter 约定）；
- `snapshots/AGENTS.md`、`vendor/dsh/README.md`、`.github/AGENTS.md`；
- `packages/team/` 的原生 agent-team 三包（`agent-team` · `tool-agent-team` · `ui-agent-team`）与
  `packages/subagent/`（`subagent` · `tool-subagent` · `tool-subagent-control`）src 与 README——
  协作主通道已从原 `packages/experimental/` 合流为官方 N1 原生能力，换 pin 时逐 tag 复核
  `team/mode`、`subagentCatalog` 与 `ROOT_AGENT_NAME` 合同；
- 上游 `packages/` 组清单（`packages/README.md` + 组目录）逐 tag diff——**新增包/组对照研究
  场景做增量货架收口**，结论进该轮升 pin Note（2026-10-02 教训：mcp-client 漏出 2026-09-30
  全量盘点——它在语料中不归研究显眼类；语料 `_digested/plugin-inventory/` 随新基线更新后
  一并对账，防同类盲区）。
- `_digested/` 语料专题随新基线更新后一并对账（test-strategy 的钉法见
  [reference/external.md](./external.md)）：语料自报基线 ≠ 新 pin 即该专题待更新，增量结论
  按 [源 10](#source-10) 重校。
- **本仓立卡的 vendor seam 缺口**（升 pin 时核上游是否已修——已修即撤本行，未修带证据重估）：
  会话日志逐帧 / 逐 turn flush + SIGTERM finalizer 清缓冲、至少 turn 边界强制落盘
  （BUG-007，[vendor-wire-semantics-and-log-tail Note](../../notes/implemented/bug-fix/2026-11-24-vendor-wire-semantics-and-log-tail.md)）；
  boot 时对 turnOpen 会话做中断对账、补写 `turn/end` + `end-seed` 终局事件
  （BUG-009，[goal-hitl-alignment Note](../../notes/implemented/bug-fix/2026-11-10-goal-hitl-alignment.md)）。

复核结论（"无命中/改写哪几行"）连同新 tag 与日期，写进该轮「升 pin 重校」条目的毕业 Note
——**逐条结论本身即是重审记录**，不另建维护页（避免第二份会漂移的清单）。

## 本仓自定纪律（非 DSH 源）

| 纪律 | 落点与依据 | 机械把守 |
|---|---|---|
| 测试文件名 = 证据车道 | [tests/AGENTS](../../tests/AGENTS.md) / [checks/AGENTS](../../checks/AGENTS.md) / [checks/README](../../checks/README.md) · [命名车道 Note](../../notes/implemented/testing/2026-11-13-test-naming-lanes.md) | [test-lanes](../../tests/checks/test-infra/test-lanes.test.ts) / [smoke-registry](../../tests/checks/test-infra/smoke-registry.test.ts) / [smoke-oracle-surface](../../tests/checks/test-infra/smoke-oracle-surface.test.ts) / layering ④ |
| 三环四账五关 | [testing.md](../testing.md) · [三环四账五关 Note](../../notes/implemented/testing/2026-11-13-test-strategy-operating-model.md) | [test-lanes](../../tests/checks/test-infra/test-lanes.test.ts) / [smoke-registry](../../tests/checks/test-infra/smoke-registry.test.ts) / [smoke-oracle-surface](../../tests/checks/test-infra/smoke-oracle-surface.test.ts) / [ci-jobs](../../tests/checks/test-infra/ci-jobs.test.ts) / [docs-consistency](../../tests/checks/repo/docs-consistency.test.ts) |

## 维护规则

- 本表随 vendor 换 tag 重校（升级 vendor pin 时重校）；新增三态行同 diff 落
  本表，不在 AGENTS.md 复制（一处事实一个家）；
- **本仓自身演进同样触发重校**（2026-10-08 增设）：本表的"本仓落点"列描述的是**我们自己**
  的现状，因此下列事件发生时须同 diff 复核相关行——① 新增/退役自写代码面（如 D18 驾驶舱
  client 插件）；② 激活或清空某个 notes 层（如 archived/ 2026-09-27 启用）；③ 新增对接面、
  生成物或夹具族（如 snapshot-replay 夹具）。**只认 vendor 换 tag 会让"本仓落点"列单边腐烂**
  ——实测教训 = [agent-ready-absorption Note](../../notes/implemented/process/2026-09-25-agent-ready-absorption.md)（2026-10-08 二轮复核：当时 10 处 `na`/落点已失真，`align-ledger` 只判存在性、判不出语义过期）；
- ⚠️ **`不适用` 是"当时不适用"，不是豁免**：写 `不适用` 必须同时给出**可判定的失效条件**
  （"本仓无 X" 形态），由 `align-ledger` 门禁的活性断言机械复核——理由变假即红。**把
  `不适用` 当成永久免检区 = 依据静默腐烂**（同上教训）；
- 每轮重校的**重审命中与逐条结论**写进该轮「升 pin 重校」流程记录（本表不建维护页、
  不带版本变更史）——流程与逐轮结论 = [bumping-vendor-pin 技能](../../.agents/skills/bumping-vendor-pin/SKILL.md) §3 +
  [022rc5 Note](../../notes/implemented/process/2026-12-06-vendor-pin-bump-022rc5.md)（历史轮次如 [021rc2 Note](../../notes/archived/process/2026-10-19-vendor-pin-bump-021rc2.md) 见归档）。
