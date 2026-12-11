---
status: 已结
opened: 2026-12-11
---

# 推敲：开发态通道复用防串台与发行包动态实验依赖护栏

> 立卡：2026-12-11 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做（按 S1/S2 两切片落地，不新增门禁名、不碰 `vendor/dsh/`） ｜ 可关闭：是
> 去向：implemented — `notes/implemented/process/2026-12-11-dev-experimental-isolation.md`；业务验收：用户

**问题与期望结果：** 借鉴姊妹仓 `ai_dsh_assitant @ 1af856da` 的开发态实验插件隔离加固并逐源核查本仓后，确认本仓存在两处真实结构缺口（研究底座见 [dev-experimental-isolation](../research/dev-experimental-isolation/README.md)）：
1. **开发通道 `--inspector` ↔ 普通模式双向静默串台 Bug**：`tools/channel/run-driver.ts:599-630` 在活通道复用分支仅核对 `web.log` 横幅、端口监听与 pack 镜像漂移，**不核对活实例的启动模式**（`inspector` / `mcp` / `diag` / `profile`）。先起 `up --inspector`（`tools/channel/boot-run-body.sh:328-347` 启用 `captureFetch: true` 明文抓请求头含 `Authorization`/`DEEPSEEK_API_KEY` + 重开 `session-log-download` `/api/session.export`）再跑普通 `up` 会静默复用带明文抓包的旧实例；反之普通通道活着时跑 `up --inspector` 会静默复用无观测栈实例，还以 `inspector=1` 污染 `probe-cache.json`。
2. **发行包缺少实验包资格门禁**：`vendor/dsh/packages/experimental/` 当前共有 63 个实验包（其中 21 个不带 `dsh-experimental-` 前缀，如 `dsh-cua`、`dsh-tool-ralph`、`dsh-tool-session-query`、`dsh-webhook`）。现有 `row-deps` 与 `pack-deps` 只验依赖闭包，不验包是否属于未审批实验包——若有人将任意实验包写入 `packages/deep-research-pack` 的 `package.json`、`cordis.patch.yml`、`presets/*.patch.yml`、`workers/*.patch.yml` 或 `src/**`，L0 全绿放行。

期望结果：① 开发通道按结构化启动元数据核对复用兼容性，模式不一致时绝不静默复用或污染探针缓存，严格遵守本仓在飞会话防截断守卫（BUG-007）；② 既有 `pack-deps` 门禁动态扫描 `vendor/dsh/packages/experimental/*/package.json` 作为唯一事实源，以显式冻结 allowlist（当前仅本仓有意采纳的 `@deepseek-ai/dsh-tool-session-query`）封堵未审批实验包进入发行面；③ [run-ops.md](../../../docs/guides/run-ops.md) 与 [probe-playbook.md](../../../docs/guides/probe-playbook.md) 补齐明文抓包边界与切换规程。

**当前情况：** 研究题 [dev-experimental-isolation](../research/dev-experimental-isolation/README.md) 已完成逐源审计并翻为 `已定性`（详细代码锚点与逐项对账见 [2026-12-11-assistant-isolation-borrowing-audit.md](../research/dev-experimental-isolation/2026-12-11-assistant-isolation-borrowing-audit.md)）。已确认两项无需照搬（不另建静态 `debug.overlay.yml`，保留 [exploratory-overlay.ts](../../../checks/lib/harness/exploratory-overlay.ts) 唯一正本；不扩 [vendor-artifacts.ts](../../../checks/lib/harness/vendor-artifacts.ts) 轻探针边界）。

**未决问题：**
1. `@deepseek-ai/dsh-tool-session-query`（当前唯一被发行包使用的上游实验包，用于 Lead/Critic 跨会话检索）按推荐策略登记为 `APPROVED_EXPERIMENTAL_PEERS` 唯一显式豁免项，还是另行评估移出发行包？
2. 授权落地时，S1（通道防串台 + 文档）与 S2（`pack-deps` 动态实验包护栏）一并交付，还是先落 S1？

**下一步：** 实施已完成并通过机械验收与对抗自审（证据见 §实施证据）。剩余 = 用户对 §未决问题 拍板并做业务验收；拍板后同变更落 `notes/implemented/process/2026-12-11-dev-experimental-isolation.md`、翻 `可关闭：是` 并归档本卡与研究题。

## 已知与未决

- **历史 ADR 与否决边界核对（全仓二步找法）：**
  - [docs/testing.md](../../../docs/testing.md) 与 [docs/policy.md](../../../docs/policy.md)：要求 L0 门禁精兵收敛、先红后绿、不膨胀慢冒烟；本卡 S2 直接扩既有 `pack-deps`（零新门禁名、零新慢冒烟），符合宪法。
  - [docs/contracts/run-forms.md](../../../docs/contracts/run-forms.md) 与 [docs/guides/run-ops.md](../../../docs/guides/run-ops.md)：确立「在飞通道别另起」与 `inFlightBlockersOf` 防截断纪律（BUG-007）；本卡 S1 模式不匹配时复走同款在飞守卫，不照抄盲杀进程。
  - [2026-12-07 第一轮五件套 Note](../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md) 与 [2026-12-07 第二轮六件套 Note](../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-round2.md)：已落地 `--inspector` opt-in、`INSPECTOR_OVERLAY_ENTRIES` 唯一正本与 `probeIdentityOf` 缓存键隔离；本卡在其基础上补齐「活实例复用层」与「发行包实验依赖资格层」两道剩余缝隙，不推翻既有决定。
  - [channel-restart-selfheal 否决](../../../notes/rejected/process/2026-10-12-channel-restart-selfheal.md)：禁止外部守护进程无守卫重启宿主并注入续跑；本卡 S1 仅在人工/显式调用 `run-driver up` 且在飞守卫放行（无在写回合或显式 `--rebuild`）时按既有 `rebuildChannelFromDrift` 重建，绝不引入自动后台重启。
  - [gate-registry 否决](../../../notes/rejected/process/2026-10-23-gate-registry.md)：不另建独立门禁注册表或实验包手工黑名单，直接动态读取 `vendor/dsh/packages/experimental/*/package.json`。
  - 历史采纳依据（冻结归档，仅作背景）：`notes/archived/feature/2026-09-30-plugin-shelf-adoption.md` 记录了 Lead/Critic 采纳 `dsh-tool-session-query` 的背景；`packages/deep-research-pack/src/guards/index.ts:52-76` 已核实对 `inspector` 仅做零依赖鸭子类型可选遥测，`packages/deep-research-pack/src/doctor/team-layer.ts:8` 仅为退役包名字符串字面量。

## 方案与取舍

### 切片 S1：通道启动元数据与复用兼容性守卫 + 文档安全边界补齐（高优先级）
- **写方**：[tools/channel/boot-run-body.sh](../../../tools/channel/boot-run-body.sh) 在启动 web 前，通过现有 [channel-cache.ts](../../../checks/lib/channel/channel-cache.ts) 的 `writeJsonAtomic` 原子写出 `$STATE_DIR/channel-meta.json`（字段：`schemaVersion: 1`、`profile`、`port`、`workspace`、`inspector: boolean`、`mcp: boolean`、`diag: boolean`、`startedAt`）。
- **纯判据模块**：在 `checks/lib/channel/` 新增纯函数（如 `channelReuseDecision(liveMeta, requested)`），对 `profile` / `inspector` / `mcp` / `diag` / `workspace` 做严格结构化比对，明确区分 `compatible`、`mismatch`、`legacy-missing`、`corrupt` 四态（不猜测、不默认放行）。
- **驱动接线**：[tools/channel/run-driver.ts](../../../tools/channel/run-driver.ts) 的 `if (state.alive)` 分支在复用前先判兼容性：
  - `compatible` → 保持现有零重启热复用快路径（含 `mirrorDrift` / `--sync-mirror`）；
  - `mismatch` 或 `corrupt`（或请求 `--inspector` 遇 `legacy-missing`）→ 绝不静默复用、绝不写 `probe-cache.json`，转走既有 `selfHealDrift` 同款在飞守卫（`inFlightBlockersOf` + `rebuildDecision`）：无在飞回合则按请求模式停旧重起；有在飞回合时 fail-loud `exit 2` 并给出明确处方（停旧/`--rebuild`/换 `--port`）；
  - 普通请求遇 `legacy-missing`（老版本通道未写过 meta）：fail-loud 提示重建，或明确标注未知模式拒绝静默假设（见 `## 判据形状` 坏输入约束）。
- **清理口径**：将 `channel-meta.json` 纳入 [checks/lib/channel/runtime-clean-core.ts](../../../checks/lib/channel/runtime-clean-core.ts) 可知运行态文件表（避免被当作未知残留）。
- **文档对齐**：在 `docs/guides/probe-playbook.md:60-62` 明示 `captureFetch: true` 会明文捕获含 `Authorization`/`DEEPSEEK_API_KEY` 的请求头；在 [docs/guides/run-ops.md](../../../docs/guides/run-ops.md) §0.1 补 `--inspector` 入口、明文风险与模式切换不混用规程。

### 切片 S2：扩既有 `pack-deps` 门禁实现动态实验包封堵（中高优先级）
- **动态事实源**：在 [checks/verify/gates/b-pack-deps.ts](../../../checks/verify/gates/b-pack-deps.ts) 动态枚举 `vendor/dsh/packages/experimental/*/package.json` 的 `name` 字段（防空语料下限 `>= 20`，缺失或过小立即判红）。
- **纯函数判据**：在 [checks/lib/repo/pack-deps.ts](../../../checks/lib/repo/pack-deps.ts) 新增 `APPROVED_EXPERIMENTAL_PEERS`（同 `HOST_ROW_PEERS` 纪律，冻结 `Object.freeze` 逐条附理由，当前仅 `@deepseek-ai/dsh-tool-session-query`）及 `experimentalPackageIssues(...)`：
  - 扫描面（全 5 口）：
    1. `packages/deep-research-pack/package.json` 的 `dependencies`、`optionalDependencies`、`peerDependencies` 与 `dsh.client.inject`；
    2. `packages/deep-research-pack/cordis.patch.yml`；
    3. `packages/deep-research-pack/presets/*.patch.yml`；
    4. `packages/deep-research-pack/workers/*.patch.yml`；
    5. `packages/deep-research-pack/src/**`（复用现有词法导入提取器 `runtimeExternalImportsOf` + `externalImportsOf` + `requiresOf` + `dynamicImportsOf`，覆盖静态/动态/CJS/子路径导入，天然免疫注释与 `LEGACY_TEAM_LAYER` 字符串字面量误报）。
  - 反向防腐烂守卫：若 `APPROVED_EXPERIMENTAL_PEERS` 里的条目不再属于动态扫描出的上游实验包集（上游已转正毕业）或已不在本仓依赖/声明面中使用，立即判红强制清理。
- **取舍说明**：不新建第 66 道 L0 门禁名（避免膨胀门禁数与 `gate-ledger` 样板），复用既有 `pack-deps` 及其 `gates.e2e --gate=pack-deps` 负控轨道。

### 否决的备选方案
1. **照抄 `ai_dsh_assitant` 一刀切禁全部实验包**：会误杀本仓已采纳的 `@deepseek-ai/dsh-tool-session-query`，破坏 Lead/Critic 跨会话检索与 L1 挂载。
2. **照抄 `ai_dsh_assitant` 模式不一致直接 `kill` 旧实例**：违背本仓 BUG-007 在飞会话日志尾部保护与 `run-ops.md §0` 纪律。
3. **手工维护实验包黑名单**：`vendor/dsh/packages/experimental/` 有 21 个无 `dsh-experimental-` 前缀的包且随上游演进，手工名单必然漏网。

## 判据形状

本卡引入/修改两项机器判据，均按 [judgment-design](../../methods/judgment-design.md) 显式约束：

### 判据 1：开发通道复用兼容性（S1）
- **权威事实**：[tools/channel/boot-run-body.sh](../../../tools/channel/boot-run-body.sh) 在每次起 web 前原子写入 `$STATE_DIR/channel-meta.json`（唯一写方；结构化 JSON：`schemaVersion` / `profile` / `port` / `workspace` / `inspector` / `mcp` / `diag` / `startedAt`）。
- **读取方**：[tools/channel/run-driver.ts](../../../tools/channel/run-driver.ts) `up` 复用分支，经 `checks/lib/channel/` 纯函数判定是否允许热复用。
- **坏输入**：
  - `channel-meta.json` 缺席 → 显式判 `unknown`（拒绝静默复用，不按普通态默认放行）；
  - JSON 损坏 / `schemaVersion` 不符 / 关键布尔或字符串字段缺失或类型错误 → 显式判 `corrupt`（拒绝复用，走有护栏重建或 fail-loud `exit 2`）；
  - `channel-meta.json` 的 `port` 与 `web.log` 活端口冲突（互斥）→ 显式判 `mismatch`（拒绝复用）。
- **旧形态**：旧实现无 meta 文件、靠 `web.log` 横幅默认复用。删除条件：本切片合入即移除“仅凭 `web.log` 无条件复用”逻辑；任何旧活通道首次遇到缺 meta 时显式提示重建一次后自动迁至新格式，不留永久豁免开关。
- **反证**：[tests/run/channel/run-driver-contract.spec.ts](../../../tests/run/channel/run-driver-contract.spec.ts) 补齐纯函数变异矩阵（缺文件 / 坏 JSON / 字段缺类型错 / 端口互斥 / `inspector` 双向不一致 / `mcp` 与 `diag` 不一致 / `profile` 不一致 / 同参命中兼容）。

### 判据 2：发行包实验依赖资格守卫（S2）
- **权威事实**：上游 `vendor/dsh/packages/experimental/*/package.json` 的 `name` 字段集合（动态读盘，唯一事实源）+ [checks/lib/repo/pack-deps.ts](../../../checks/lib/repo/pack-deps.ts) 冻结白名单 `APPROVED_EXPERIMENTAL_PEERS`（逐条附非空理由）。
- **读取方**：L0 门禁 `pack-deps`（[checks/verify/gates/b-pack-deps.ts](../../../checks/verify/gates/b-pack-deps.ts)）。
- **坏输入**：
  - `vendor/dsh/packages/experimental/` 缺席或扫描到的实验包数量 `< 20` → 防空语料直接判红；
  - 任意实验包 `package.json` 不可解析或无合法 `name` → fail-loud 判红（不静默跳过）；
  - `APPROVED_EXPERIMENTAL_PEERS` 出现空理由、或条目已离开上游实验目录、或已不再被发行包引用 → 反向守卫判红；
  - 发行包 5 个面任一处命中未登记实验包（含子路径导入如 `@deepseek-ai/dsh-cua/foo` 与 YAML `group: true` 嵌套）→ 判红并点名文件与包名。
- **旧形态**：旧 `pack-deps` 仅验依赖闭包，无实验包资格层（无历史遗留路径需兼容）。
- **反证**：[tests/checks/repo/pack-deps.test.ts](../../../tests/checks/repo/pack-deps.test.ts) 变异矩阵（覆盖无前缀实验包、检查器三件套、5 个入口面、子路径/动态 `import()`/`require()`、注释与字符串字面量零误报、空语料红、失效 allowlist 红）+ `checks/smoke/gates.e2e.ts --gate=pack-deps` 注入回归红→绿。

## 验收标准

- [x] **S1 判据与互补态单测全绿**：`tests/run/channel/run-driver-contract.spec.ts` 覆盖 `channel-meta.json` 全变异矩阵（缺/坏/互斥/`--inspector` ↔ 普通双向拒复用/同参复用/不污染 `probe-cache.json`）且 `pnpm exec vitest run tests/run/channel/run-driver-contract.spec.ts` 全绿；`runtime-clean-core.ts` 同步登记 `channel-meta.json` 并通过其单测。
- [x] **S1 文档同步**：`docs/guides/probe-playbook.md` 与 `docs/guides/run-ops.md` 补齐 `--inspector` `captureFetch: true` 明文凭据抓包边界及模式切换不静默复用规程。
- [x] **S2 负例红→绿（单测 + 门禁自测）**：`tests/checks/repo/pack-deps.test.ts` 覆盖全部 5 个泄漏口、无前缀实验包（如 `@deepseek-ai/dsh-cua` / `@deepseek-ai/dsh-tool-ralph`）、子路径/动态导入、注释/字符串字面量零误报、防空语料下限与 `APPROVED_EXPERIMENTAL_PEERS` 反向防腐烂守卫；`node checks/smoke/gates.e2e.ts --gate=pack-deps` 注入回归真红→还原真绿。
- [x] **真实通道互补态验证（本机实跑，见 §实施证据）**：实测 `up --inspector` → 普通 `up` 拒绝静默复用并按护栏切换 → 二次普通 `up` 命中热复用，测后清理通道与临时状态（若受沙箱限制则如实记录未跑项，不虚报）。
- [x] **全量回归与边界地板**：`pnpm verify && pnpm test && pnpm typecheck && pnpm lint` 全绿，`git -C vendor/dsh status --porcelain` 为空，未新增独立 L0 门禁名。


## 实施证据（2026-12-12 实测）

**机械面**：`pnpm verify` 全绿 ｜ `pnpm test` spec 2389 + checks 399 全绿 ｜ `pnpm typecheck` 全绿 ｜ `pnpm lint` / `pnpm lint:type-aware` 无告警 ｜ `pnpm release:check` OK ｜ `node checks/smoke/gates.e2e.ts --gate=pack-deps` 2 个注入案例全绿 ｜ `git -C vendor/dsh status --porcelain` 空。

**真实通道互补态**（同机 3083，`--no-probe` 只验宿主侧；每次重建后回读 `channel-meta.json`）：

| 序 | 活通道模式 | 本次请求 | 观察 | 判定 |
|---|---|---|---|---|
| 1 | 旧实例（无 `channel-meta.json`） | 普通 | `拒绝静默复用（legacy-missing）` → 护栏重建 → 写 meta（inspector=false） | exit 2（NOT-RUN，未跑浏览器面） |
| 2 | 普通 | `--inspector` | `拒绝静默复用（mismatch）：inspector false ≠ true` → 重建（inspector=true） | 双向保护成立 |
| 3 | `--inspector` | 普通 | `拒绝静默复用（mismatch）：inspector true ≠ false` → 重建并回读确认 | 反向同样拒绝 |
| 4 | 普通 | 普通 | `通道已存活，复用`——不重建 | 同参热复用仍成立 |
| 5 | 普通 | 普通（完整 `up`） | `浏览器面：GREEN（数据面：unbound）`，exit 0，写入 GREEN 探针缓存 | 呈交链完整 |

第 1–4 次 exit 2 是 `--no-probe` 的契约（宿主侧已起、浏览器面未验 = NOT-RUN），不是失败。`up --port <别的端口>` **不能**绕开模式不一致：活通道分支按 `web.log` 的活端口重建，同一 `STATE_DIR` 只有一条通道——文档原先把「换 --port」当处方，已按实测改正（要并行实例须换 `DSH_RUN_STATE_DIR`）。

**语义自审**（隔离上下文对抗复核 + 修正）：

- 阻断级：文档把「换 `--port`」写成可用处方，而实现只在通道已死时读 `wantPort` → 改文档与错误提示，写明真实边界。
- 已修：`devLaunchFlagsOf` 与 boot 的 `${VAR:-default}` 对空串语义不一致（`MCP_PLAYWRIGHT=` 会导致每次 `up` 都判不一致并重建）；重建成功后回读 `channel-meta.json`，不再「自认为已对齐」；YAML 行内注释 `# @deepseek-ai/...` 不再算声明；`checks/README.md` 补 `lib/channel/channel-reuse.ts` 行。
- 已知边界（不阻塞）：`tools/channel/run-e2e.ts` 的实例通道自管自起、状态目录独立，未接本判据；`vendor/dsh` 未初始化时实验包层按 note 跳过（`gates.e2e` 副本 = 未 init 的 fresh clone，L0 必须可跑）。
## 关闭条件

满足以下全部条件后同变更归档本卡至 `_backlog/_archived/settled_issues/`（并将研究题 [dev-experimental-isolation](../research/dev-experimental-isolation/README.md) 整目录迁至 `_backlog/_archived/research/`）：
1. 用户明确拍板未决问题并授权实施（或明确判定不做/延后，则按 [issue-to-note](../../methods/issue-to-note.md) 改选去向并归档）；
2. 若落地：S1/S2 全部验收标准以实际运行证据通过，完成 `reviewing-a-delivery` 语义自审，并同变更产出 `notes/implemented/process/2026-12-11-dev-experimental-isolation.md` 且原地挂入所属活 `docs/`；
3. 本卡状态行翻为 `可关闭：是`、`status: 已结`，更新 `_backlog/issues/README.md` 与归档索引。
