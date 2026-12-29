# 开发环：条目生命周期、面选择与操作手册

> 层：指南（怎么操作）。治理合同正本 = [policy.md](../policy.md)；评估标准正本 = [testing.md](../testing.md)；首次克隆 = [bootstrap.md](./bootstrap.md)。

| 想找什么 | 直达节 |
|---|---|
| 闭环流程 / 语义变更前置 | [§1. 六步闭环](#1-六步闭环实施期) |
| 改了什么跑哪条命令（L0–L4 全档路由） | [§2. 面选择与路由](#2-面选择任务型路由与全档命令运行时入口) |
| 环境与收尾五件 | [§3. 开发环境](#3-开发环境) · [§4. 收尾程序](#4-收尾程序同-diff五件) |
| 密钥与中断恢复 | [§5. 密钥](#5-密钥) · [§6. 中断恢复](#6-中断恢复) |

## 0. 条目生命周期（反馈双门）

```text
用户授权 → 验收门（可机械者先立红）→ Plan Mode（仅复杂/要求时）
  → 实施与 todo 活清单（红→绿）→ 按风险独立双轴审查（reviewing-a-delivery）
  → 同 diff 收尾（§4）：报告实跑证据与未运行项
```

- **不发明 `tasks.md`**：会话日志即计划真相；跨轮澄清才走 `_backlog/issues/`，需显式评审的持久决定才建 `notes/proposed/` RFC。
- **验收门四边界**：① 行为/合同未变不改断言迁就实现；② 未验项不写 `implemented`；③ 复发缺证才升机械门禁；④ 结论不超出证据范围。
- **修复卡证据**：bug 翻 `修复落地/已修` 须在 `## 修复落地` 留下 `changes/red/green/guard` 证据并与代码/测试同提交（原 `json fix-evidence` 机读块已 2026-12-29 退役）（[_backlog/bugs/README.md](../../_backlog/bugs/README.md)）。
- **授权与权限边界**：同授权范围内直接实施、验证、修复；工具执行许可由运行时 sandbox/approval policy 单独强制，禁以 `Full access` 消弹。

## 1. 六步闭环（实施期）

### 1.1 入口链与技能路由

| 场景 | 读什么 / 走哪支技能 |
|---|---|
| 所有改仓工作 | 根 `AGENTS.md` + `docs/README.md` + 受影响 `docs/contracts/*.md`（ADR 二步找法：合同挂链 → `notes/rejected/` + 搜活跃 `notes/`） |
| 改文档 / 审文档 | [docs/AGENTS.md](../AGENTS.md) |
| 需澄清 / 查证 | [_backlog/issues/](../../_backlog/issues/README.md) + 按需 `methods/` 与 `research/`（`待落地` 非授权） |
| 研究 run 型 | [run-ops.md](./run-ops.md) + `running-a-research-run` |
| 交付自审 / 新增测试 / 加门禁 | `reviewing-a-delivery` · `adding-a-test-asset` · `writing-a-gate` |
| 加改角色 / 改轨道 / 改文案 | `adding-a-research-role` · `changing-node-topology` · `changing-ui-copy` |
| 归档 Note / 换 pin / 复现间歇故障 | `archiving-a-note` · `bumping-vendor-pin` · `reproducing-a-failure` |
| 单点探针 / 探索验证 | `using-a-probe` · `exploratory-verification` |

命中 `.agents/skills/` 中某条 description 时先读该 `SKILL.md` 全文再动手。

### 1.2 六步闭环

1. 读授权、owner 合同与 ADR（语义变更先走 §1.3）；
2. 多步实施列 todo 活清单；
3. 同 diff 改动源码、文档与配置（只写 now）；
4. 按 §2 路由跑对应面；
5. 修复 → 复跑，只报告实际跑过的检查；
6. 按 §4 收尾。

<a id="13-语义变更的验收准备"></a>

### 1.3 开工对齐、语义变更与排障前置

非平凡语义变更（新增/替换 parser、判据、ownership/lifecycle，或改共享事实与可见行为）先在验收记录写清 **Behavioral What**：`Current -> Desired`、失败路径（缺/空/损/切换/取消）、具名 Schema/不变量、测试 Seam、`Out of Scope`。

- **排障前置**：修 Bug/flake 先造 2 秒必红的无人复现环；缺 Seam 即架构发现，先报告再改。
- **调研必立卡**：`_backlog/research/` 的高风险触面结论（合同/门禁/pack 公共行为）先 promote 为 `_backlog/issues/` 卡再动生产代码。
- **双轴隔离审查与纪律**：交付前按 [reviewing-a-delivery](../../.agents/skills/reviewing-a-delivery/SKILL.md) 并行做 Fresh-Context `Spec` / `Standards` 审查（Standards 按需读 [review-standards.md](../contracts/review-standards.md)）。原生表面替换列 `vendor/dsh` Parity 清单；结构缺陷 `rg` 清全仓兄弟调用点；UI 禁以源码 CSS 正则闭环或按 `BUG-*` 堆叠回归（[v3 Note](../../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md)）。

## 2. 面选择、任务型路由与全档命令（运行时入口）

> 失败类 → 最低可见层与五关四账 = [testing.md](../testing.md)。

| 面 | 何时跑 | 命令 |
|---|---|---|
| L0 结构 | 每次收尾 | `pnpm verify` + `pnpm test`（直调更省 ≈5s pnpm 起价） |
| L1 挂载 | preset 改动 | `source tools/env.sh && DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts` |
| L2 安装 | 包结构 / release | `source tools/env.sh && node checks/smoke/release.entry.ts` |
| L2 发布面 | 清单 / locale / 市场 / 手册 | `node checks/smoke/lifecycle.entry.ts` |
| L2 首启 | startup / 首屏 / patch | `node checks/smoke/product-boot.entry.ts` |
| L3 领域 | 方法论 / preset | 映射审查 + `pnpm exec vitest run tests/checks/analyze/evaluation-contract.test.ts` |
| L4 交付 | 里程碑 | `source tools/env.sh && node checks/smoke/l4-lite.e2e.ts` / 完整 run |

fresh clone 首跑先 `source tools/env.sh`、`mkdir -p research-workspace` 并构建 vendor 产物（[bootstrap.md](./bootstrap.md)）。

### 任务型路由表

| 任务型 | 同 diff 必改与次序 | 必跑面 | done |
|---|---|---|---|
| 改 preset 结构 | `presets/` → `render-overlay` 先于 L1 | L0 + L1 | 全角色真挂载绿 |
| 改 persona / skill / 手册正文（模型可见） | pack 源 → `render-overlay` → L1 → `snapshot-replay` B 层 → 重启通道 | L0 + L1 + L4-lite | 真模型档 + L1 + B 绿 |
| 改驾驶舱（`src/client/`） | `src/client/` + `keys.ts` + zh/en 文案（[changing-ui-copy](../../.agents/skills/changing-ui-copy/SKILL.md)）→ `pnpm test` → `pnpm build` → `client-load.entry`（宽度布局加跑 `cockpit-locale.entry`） | L0 + `client-load.entry` | 装配/矩阵与真浏览器物理几何绿 |
| 改 `src/lib/` 纯函数/类型 | 对应源与测试 | L0 + `typecheck` | 类型与单测绿 |
| 新增/修改机器判据 | `## 判据形状` + 先写变异矩阵（红）→ 实现 | L0 + 判据测试 | 歧义必红 + 矩阵绿 |
| 加/改机械门禁（[writing-a-gate](../../.agents/skills/writing-a-gate/SKILL.md)） | `context.ts` + `verify/gates/<域>.ts` + `pnpm docs:gen` + `gates-cases.ts` | L0 + `gates.e2e --gate=<name>` | 红证实跑 + `docs-reference-fresh` + `--gate` 绿 |
| 改 run 通道 / 审计门 | 对应脚本（启动/锁变更另跑 `channel-start.e2e.ts`） | L0 + 对应 `*.spec.ts` | 契约与适用 smoke 绿 |
| 改 `checks/lib/` 支撑库 | 库 + 全部消费方同 diff 复跑 | L0 + 直测 | 消费方与直测绿 |
| 查/加探针 | `probes/` 头注 + `node probes/_index.ts --write` | L0 + 目标探针 | 索引与探针绿 |
| 改手册/模板结构 | `content/`（正文文本走模型可见行） | L0 + `content-shape` | `content-shape` 绿 |
| 改部署面 | `packages/deep-research-pack/scripts/doctor.mjs` + `package.json` files/bin | L0 + L2 | `release.entry` PASS |
| 换 vendor pin（仅人类显性要求 + 同步官方上游） | `.gitmodules` + `AGENTS.md` + `d-vendor.ts` + `engines.dsh` → `vendor-build.sh --clean` → 重审 [discipline-matrix.md](../reference/discipline-matrix.md) | L0 + L1 + L2 + `client-load.entry` + L4-lite | 全档绿 + 升 pin Note |
| 纯文档 / 卫生 | 文档自身 | L0；改 AGENTS/入口链时加跑 `entry-chain-probe`（无凭据退化语义版人工） | 门禁绿 |

**`snapshot-replay` 重写纪律**：persona/工具表走 `--refresh-sidecars --why <载体>`；skill 目录/手册/新工具调用需重录场景并更新 `snapshot.json` 身份；渲染/终态世界金标准用 `--update-expected` / `--update-workspace-expected`（禁放宽比对凑绿）。

### 门禁分层

| 层 | 时机 | 跑什么 |
|---|---|---|
| 日常 commit | `pre-commit` | `git diff --cached --check` + `write-boundary-check` + `type-escape-ratchet` + `pre-commit-scope.ts` 窄路由（`PRE_COMMIT_FULL=1` 全量） |
| push 前 | `pre-push` | 增量 `pnpm typecheck`（全量留 CI） |
| Push CI | `.github/workflows/ci.yml` | keyless job：`verify` + `release:check` + `docs:check` + `lint` + `test`；typecheck job：`typecheck` + `lint:type-aware` + `dup` + `build` + `pack-deps` + `pack.e2e` + `preset.e2e` + `export-dist` + `release.entry --install-only` |
| 日常改门禁 | 动 `checks/verify/` | `node checks/smoke/gates.e2e.ts --gate=<name>`（`--case` 可再收窄） |
| 发布 / nightly | 候选发布 / 夜间 | 全量 `gates.e2e` + `mutation.e2e` + `pack.e2e` / `lifecycle` / `release` + `release-check` |

静默背压包装：`pnpm test:silent`（`tools/test/run-silent.ts`，拦截 `executed_tests === 0` 与 `skipped > 0`；失败写 `runtime/smoke-workspace/run-silent.last.log`）。

### 全档常用命令速查

```sh
bash tools/build/bootstrap.sh --check
bash tools/build/vendor-build.sh                     # 换 pin 加 --clean
source tools/env.sh                                  # L1/L2/run 门前置；锁 DSH_HOME 到 runtime/harness-home
pnpm verify && pnpm test                             # L0（日常可直调 node checks/verify/verify.ts 与 vitest）
pnpm typecheck && pnpm lint:type-aware && pnpm lint && pnpm dup && pnpm docs:check && pnpm release:check
node tools/record/render-overlay.ts                  # 改 pack 后先于 L1
node checks/smoke/gates.e2e.ts --gate=<gate>
node checks/smoke/preset.e2e.ts                      # DSH_SMOKE_REAL=1 真挂载
cd packages/deep-research-pack && pnpm build
node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home --port 3109
node checks/smoke/release.entry.ts --install-only
node checks/smoke/snapshot-replay.entry.ts --read-only --layers a,b
node tools/channel/run-driver.ts up                  # 起/复用 run 通道
node checks/run-gates/run-accept.ts <bundle>
```

> 全量命令字典见 [reference/commands.md](../reference/commands.md)；`pnpm` 在巨型 vendor workspace 上单次起价 ≈5s，日常收尾可直调等效命令。

**五条通用纪律**：先读命中技能全文；用 `pnpm dsh --profile deep-research --dump-config` 查真实组合树；未跑项与通过分列；条件命题配互补案例；仪器显式锚定目标 home。

## 3. 开发环境

- 首次准备见 [bootstrap.md](./bootstrap.md)；`source tools/env.sh` 锁 `DSH_HOME=runtime/harness-home/`、拦截裸 `dsh`、挂载 `tools/hooks`。
- run 通道统一走 `node tools/channel/run-driver.ts up`（[run-ops.md](./run-ops.md)）。
- `NODE_COMPILE_CACHE` 默认注入 `${XDG_CACHE_HOME:-$HOME/.cache}/node-compile-cache`（[Note](../../notes/implemented/process/2026-12-27-node-compile-cache-adoption.md)）。

## 4. 收尾程序（同 diff，五件）

1. docs 只写 now：语义面变更同步对应合同页；持久决策原地挂链。
2. 仅当沉淀约束未来的持久规则时同变更写/迁 `notes/implemented/<class>/` 并核销旧 Note（[notes/AGENTS.md](../../notes/AGENTS.md)）。
3. 跑 `pnpm verify` + `pnpm test` 及 §2 受影响面；HEAD 已带当前版 tag 且改包源码时先升开发号并重跑 `export-dist`。
4. 条目改动面含根/子树 AGENTS 或入口链时加跑 `source tools/env.sh && node probes/behavior/entry-chain-probe.ts`（无凭据退化语义版人工）。
5. 窄切片提交（禁 `--no-verify`）；push 前由 `pre-push` 跑增量 `typecheck`。

## 5. 密钥

- 真模型档闭集 = `tests/checks/shared/smoke-contract.test.ts` 的 `REAL_MODEL`；凭据放 `runtime/harness-home/.credentials.yaml`，永不提交。
- L1 与 `release.entry --install-only` 无模型调用；web 搜索与 chat 共用 `DEEPSEEK_API_KEY`。

## 6. 中断恢复

按真实工作痕迹恢复：① 当前请求与授权范围；② 活跃问题卡 / RFC；③ `git log` / `git status` 与工作树实际进度。研究 run 恢复见 [run-ops.md §5](./run-ops.md)。
