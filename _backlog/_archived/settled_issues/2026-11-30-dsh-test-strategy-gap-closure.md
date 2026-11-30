---
status: 已结
opened: 2026-11-30
---

# 推敲：DSH 测试策略 gap 收口与内化（Goal-Driven 实施卡）

> 立卡：2026-11-30 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [笔记](../../../notes/implemented/testing/2026-11-30-dsh-test-strategy-gap-closure.md)（业务验收 owner = 用户；含 `D62` with-key 车道自动化，用户 2026-11-30 授权「弥补掉 gap、自主推动」）
> 对照依据：`_digested/test-strategy` 16 篇（rc.5 基线）× `vendor/dsh/docs/testing.md` × `packages/test-support/` 7 件 × 本仓实测

**问题与期望结果：** 把 DSH 反复敲打成形的测试策略逐篇对照本仓，发现教义层（证据匹配失败类、verify the world、先红后绿、exit 2≠通过、命名即车道、E2E 是雷达）已内化且更机械，但仍有三类 gap：① 「模型选择」证据在 CI 里完全缺席（真模型档全 `dev-only`，`model-smoke.yml` 仅手动）；② DSH 对**测试代码自身**的静态门与 corpus 守卫一条没接（`tests/` 不在 lint/checkJs 范围，50 个 oxlint 报错含 7 处 `no-unsafe-finally`；11 份 session fixture 不过真 catalog；回放无「脚本全消费」断言）；③ DSH 的「选证据」决策程序与五台阶只以纪律矩阵结论行存在，加测试时不会被加载。期望结果：gap 逐条落地为测试资产 / 门禁 / skill / CI 触发器，并经 D62 + Note 固化，使后续加测试资产时**默认**走 DSH 决策程序。

**当前情况：** 对照结论与实测证据（见 §一）。用户已授权按 R0 → R4 自主推进；每轮先红后绿，机械门禁不跳。

**未决问题：** 执行期三个实测核对点——① R1.3 进程内真 Loader boot 须走 `tests/vendor/` 车道（pack client tsconfig 下 cordis 解析到另一份，`export-shape.vendor.spec` 已踩过）；② R3 的 fork PR 跳过形态：本仓单人仓，先做 master push + 同仓 PR 触发，fork 贡献者出现时再接 `e2e.yml` 形态；③ R4 团队回放需先实测 `spawn_teammate` 会话在 `dsh-llm-replay` 下的脚本绑定方式（`childFiles` 或多实例），不可行则立卡登记而非硬塞。

**结论：** R0–R3 全部落地并经先红后绿实证（逐条证据 = 笔记「实际跑过的验证」）；R4 两项（团队 keyless 回放、覆盖率重估）需一次实测对照实验，未在本轮落地，去向登记在笔记「环境状态」并由本卡结论承接。HEAD 既有一红（method-editor 夹具缺手册）另立 [BUG-490](../../_archived/fixed_bugs/BUG-490-method-editor-fixture-missing-manual-runtime-context.md)。

**下一步：** 无（卡已结）。日后 R4 两项重启 = 引用本卡的新卡。

---

## 一、Gap 对照表（实测，2026-11-30）

| # | DSH 做法（出处） | 本仓现状（证据） | 落点 |
|---|---|---|---|
| A1 | with-key 车道在可信事件自动跑、缺 key preflight 硬失败（testing.md「with-key policy」；07 篇） | `model-smoke.yml` 仅 `workflow_dispatch`；4 支真模型档全 `dev-only` | R3 |
| A2 | `llm-replay` `childFiles` 嵌套委派回放（10/11 篇） | 5 份快照 fixture 全单智能体单回合（lead：1 turn / 1 assistant / 0 tool call）；wave 只有文本契约 | R4 |
| A3 | `assertConsumed()`——回放须证脚本全消费（11 篇） | 只判哨兵 + `turn/end`；`snapshot-replay.entry:174-178` 已撞过 title LLM 偷吃脚本位，修法是禁用而非计数 | R0.4 |
| B1 | typecheck/lint 覆盖全部测试文件（02 篇「测试代码自身也过静态门」） | `pnpm lint` 不含 `tests/`（`oxlint tests` → 50 错）；`tsconfig.scripts.json` 不含 `tests/` `checks/smoke/` `probes/` | R0.1/R0.2 |
| B2 | 每份 committed `session*.jsonl` 过真 catalog（08-24 corpus Note） | 11 份 fixture 只有 agent-eval 1 份过 `parseSessionLog` | R0.3 |
| B3 | Every registry gets an HMR-safety test（testing.md） | `method-library-tool.ts`（3 tools + 1 projection）与 `fetch-fallback`（`web.registerFetchProvider`）无 dispose 测试 | R1.1/R1.2 |
| B4 | 进程内真 Loader boot 证 Config 两脸跟随（13 篇台阶四级 1） | grep `cordis:include\|ctx.plugin(Loader)` 在 tests/ 零命中；真 boot 只走子进程 | R1.3 |
| B5 | fixture 以 `{{system}}`/`{{tools}}` 令牌 + 可读 sidecar（10 篇） | fixture 内联 29 个工具 schema（31–134 KB/份），diff 不可审 | R4 |
| C | 覆盖率门 / 性能基准 / flake 分类 | 采纳 Note 登记偏离；覆盖率理由的规模前提已变（src 155 件） | 不翻案，Note 记重估条件 |
| D | 文档新鲜度 | discipline-matrix 源 2「真录制通道不做」已过期（`recording: live` 在场）；采纳 Note 输掉的方案 #4 同 | R0.5 |

已内化且不动：后缀即层（D53）、导出守卫（`export-shape.vendor.spec`）、`applyEntryPatches` 零跳过、真入口 `release.entry`、`dsh-llm-replay` 挂真档回放、`replay-scene` 14 守卫、`gates-cases` + `guard-red-record`、exit 2 三态、W1/W2 生产原语直挂、`llm-mock-server`/`RemoteMock`、资产账/守卫账。

## 二、轮次与验收

每轮协议：先立红 → 实施 → 该轮验证面 + `pnpm verify && pnpm test` → 进入下一轮。同一面连续 3 轮无法转绿按 testing.md §5 标 blocked 并给精确阻塞因。

### R0 · 机械面（零评估标准变更）

- R0.1 `tests/` 进 `pnpm lint`：修 50 错（7 处 `no-unsafe-finally` 是 teardown 吞异常的真缺陷）→ `oxlint tests` 0 错 → `package.json` lint 范围加 `tests`。
- R0.2 `tsconfig.scripts.json` include 加 `tests/**/*.mjs` `checks/smoke/**/*.mjs` `probes/**/*.mjs`，清零新增诊断；`pnpm typecheck` 绿。
- R0.3 `tests/contracts/session-fixture-corpus.spec.mjs`：遍历 tracked `session*.jsonl` 过 `parseSessionLog`（vendor 源映射，`test:vendor` 车道若 pack tsconfig 解析冲突）；负控 = 截断 fixture 必须被 parser 拒。
- R0.4 `replay-request.mjs` 新增 `compareReplaySettlements`：live `assistant/message`+`assistant/attempt` 计数 == fixture；`replay-request.spec.mjs` 先红（构造 2 vs 3）后绿；`snapshot-replay.entry` B 层接入。
- R0.5 改 discipline-matrix 源 2 行为现况；采纳 Note 状态行下加 `> 历史注记：`。

### R1 · 五台阶补齐

- R1.1 `tests/pack/contract/method-library-tool-hmr.spec.mjs`：真 `Context` + `ToolRuntime` + `SessionProjectionRegistry`，register → `fiber.dispose()` → 注册消失 → 重挂洁净。负例留证：把注册挂到泄漏的根 ctx → 红。
- R1.2 `tests/pack/fetch-fallback/fetch-fallback-hmr.spec.mjs`：`ctx.web.registerFetchProvider` → dispose → provider 撤回。
- R1.3 `tests/vendor/loader-composition.vendor.spec.mjs`：`new Context(); ctx.plugin(Loader); ctx.loader.internal = {version:'v2', import: 白名单}; ctx.loader.create({name:'cordis:include', config:{path: test-only cordis.yml}})`；断言某 Config 字段同时改行为面与模型可见 description（两脸）。

### R2 · 内化载体

- R2.1 `.agents/skills/adding-a-test-asset/SKILL.md`（DSH 05 决策五步 + 13/15 五台阶 + 按插件类型选台阶 + 分布五问 + 评审五追问，只链接 owner）+ `references/reliability.md`（`dsh-ci-test-reliability` 骨架：拓扑 / 原子分配 / 全局态 / 超时预算 / 等待状态 / 释放到静默 / 反 flake-masking）。过 `dev-skill-format`。
- R2.2 `tests/AGENTS.md`「写测试时」加一行指针（≤8192 B）。
- R2.3 `docs/guides/plugin-authoring.md` 阶梯表补 host 侧台阶③/④证据列。
- R2.4 discipline-matrix 源 10 新增本卡落地行。

### R3 · with-key 车道自动触发（D62）

- `model-smoke.yml` 加 `push: branches: [master]` 与 `pull_request`（`if: github.event.pull_request.head.repo.fork == false`）；master 缺 secret → `l4-lite` exit 2 = 红（preflight 语义）。`decisions.md` D62 + `testing.md` §L4 更新 + Note。残余登记：branch-protection 聚合待 fork 贡献者出现时接 `e2e.yml` 形态。

### R4 · 延后项（实测可行则落地，否则立卡）

- R4.1 团队 keyless 回放：实测 `spawn_teammate` 会话绑定 → 可行则录一条 Lead→Scout 场景（父子或多实例）；不可行立 `推敲中` 卡写明阻塞。
- R4.2 快照 sidecar：`record-role-fixture.mjs` 写 `system-prompt.expected.md` / `tool-schemas.expected.json`，fixture 令牌化，B 层 sidecar 对 sidecar。动录制器，需重录或从现有 fixture 派生。
- R4.3 覆盖率重估：跑 `pnpm test:coverage` 取 `src/lib/**` 实测数，写进 Note 作重估依据，不立门。

## 判据形状

- 权威事实：`pnpm lint` / `pnpm typecheck` 退出码；corpus spec 对每份 fixture 的 `parseSessionLog` 结果；`compareReplaySettlements` 返回 `{id, ok, detail}`；CI workflow YAML 触发段。
- 读取方：pre-commit / Push CI / `snapshot-replay` job / `model-smoke` workflow。
- 坏输入：坏 fixture → corpus 红（带路径）；计数不等 → B 层红；缺 secret 的 master push → job 红。
- 旧形态：`model-smoke` 手动触发保留（`workflow_dispatch`）。
- 反证：各 spec 头注「负例留证」块 + `guard-red-record`。

## 验收标准

1. `pnpm lint`（含 `tests`）0 错；`pnpm typecheck`（含 tests/smoke/probes）绿。
2. corpus spec 绿且负控红过；`replay-request.spec` 计数断言先红后绿；`snapshot-replay.entry --layers a,b` 本地绿。
3. 两支 HMR spec + Loader 组合 spec 绿，各带负例留证。
4. skill 过 `dev-skill-format`；`tests/AGENTS.md` ≤ 8192 B。
5. `model-smoke.yml` 触发段在；`ci-jobs` / `smoke-registry` 对账绿；D62 行 + Note 在。
6. R4 各项：落地或立卡，Note 如实记未跑项。

## 关闭条件

R0–R3 全部验收 + R4 各项有去向 + Note 与卡同变更归档。
