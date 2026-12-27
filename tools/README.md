# tools/ · operate 面入口索引

> 维护面：**operate**（run = 起/复用进程；act = 持久改动，失败可能半途、需 converge/repair）。
> 装：`channel/` run 通道与驱动、`build/` 环境冷启动与 vendor 构建、`record/` 录制与生成器、
> `release/` 分发与移交、`clean/` 运行区与归档代谢清理。不装：裁决（→ `checks/`）、只读投影（→ `probes/`）。
> 例外：`hooks/pre-commit` 与 `hooks/pre-push` 是 judge；`env.sh`、私有 body 库、预载驱动、vendor 构建配置、手册源是非面。
> 规则 = [surface-contract](../docs/policy.md)。
>
> 命令与前置正本 = [guides/dev-loop.md §2](../docs/guides/dev-loop.md)（含 `source tools/env.sh` 前置说明）；run 通道用法 = [Run 指南](../docs/guides/run-ops.md)。本页 = tools/ 每个盘上入口的职责与状态（逐件一行，子组/件 全路径点名）。

## 子组一览

| 子组 | 模式 | 装什么 |
|---|---|---|
| [`channel/`](channel/README.md) | run（+ 会话驱动 act） | 起/复用 run 通道、验面呈交、建会话发 kickoff、HITL 代答、socket 隔离预载 |
| [`build/`](build/README.md) | act | 独立环境冷启动、vendor 树构建与其配置/产物生成 |
| [`record/`](record/README.md) | act | fixture/oracle/资产账录制，overlay 与测试索引生成 |
| [`release/`](release/README.md) | act | tarball/手册/市场索引导出、源码移交包 |
| [`clean/`](clean/README.md) | act | 运行区保留期清理与归档热窗代谢清理（默认 dry-run） |
| `test/` | 非面（管道件） | 静默测试背压包装（`run-silent`）、受限线程 Lint 运行器（`run-lint`）、覆盖率雷达（`src-coverage`）与 `pre-commit` 暂存改动面路由（`pre-commit-scope`） |
| [`hooks/`](hooks/README.md) | judge（例外） | pre-commit 红灯拦 commit；pre-push 红灯拦 push（增量 typecheck） |
| 根级 | 非面 | `env.sh` 配置入口（sourced） |

## channel/（run 通道与驱动）

| 件 | 职责 |
|---|---|
| channel/run-driver.ts | **驱动入口（启动/验证/呈交一条命令）**：`up` 冷启动 fork 同一个 start-channel supervisor，经本代 READY/交接确认后服务独立存活；复用先跑 `boot-run --drift-only` 验镜像，纯 client/文档漂移自动 `--sync-mirror` 原子同步（不重启、不换 token，热载就绪检查后验面），**host 漂移自愈**（在飞守卫 `checks/lib/channel/rebuild-guard.ts` 放行 → 停通道 SIGTERM/等退出 → 重建 profile 镜像 → 同一条启动面同端口重起；守卫挡下则 exit 2 并打印一条 `up --rebuild`），未取证 = NOT-RUN → cdp-probe 验浏览器面 + 截图 → 呈交；GREEN 验证缓存 30 分钟（身份含 pack/runtime/驱动与实例配置，冷启动可命中，先验 HTTP；`--force-probe` 强制重验）；`probe` 永远真验，`url` 从本次 state 的 `web.log` 最后一条横幅取 URL；exit 0 可呈交 / 1 红 / 2 未跑。`--bootstrap` 先准备环境；多实例边界 = [contracts/run-forms.md §7](../docs/contracts/run-forms.md#7-独立环境与多实例) |
| channel/run-dsh.ts | `pnpm dsh` 的隔离入口：载入 vendor CLI 前设置 `DSH_HOME`（继承的 `~/.dsh` 被忽略，默认 `runtime/harness-home`，显式 `DSH_DEV_HOME` 优先）；helper = `checks/lib/channel/dev-home.ts` |
| channel/demo-showcase.ts | **零 Key 示范入口（`pnpm demo`）**：把 `tests/fixtures/showcase-home` materialize 到隔离运行区（不写 `~/.dsh` 与仓内 `research-workspace/`），剥离全部 API Key 环境变量启动预载示范会话的 DSH Web 界面（`--check` 验通后自动退出，用于 3 分钟体验全部 Signature Moments） |
| channel/boot-run.sh | 公开前台 wrapper：自 source env.sh 后 `exec node start-channel.ts`，由 supervisor 统一持锁、准备与服务回收 |
| channel/start-channel.ts | 两个公开启动入口共用的 supervisor：canonical home/state 双锁覆盖准备与完整服务生命；持锁后运行 body，自检 → 组合检查/补装 → 漂移门 → web + 仪表盘；停止时确认整个子进程组静默后才释放锁。无 stale/PID/TTL 自动接管，异常残留按 [Run 指南](../docs/guides/run-ops.md#01-特殊形态与排障按需读首跑不需要) 离线恢复；`--drift-only` 免启动锁、可并发，但会写原子发布清单缓存；`--sync-mirror` 同样免锁并发，只原子替换漂移的 client/非运行时文件（host 漂移拒绝），是服务持锁期间唯一允许的镜像写 |
| channel/boot-run-body.sh | 私有实现库（非独立执行入口，直接执行 exit 2）；由 supervisor source 后调用；runtime 默认 vendor 构建产物 `lib/bin.js`，`DSH_RUN_RUNTIME=source` 退回 tsx 源码 |
| channel/run-e2e.ts | **无人值守跑完一次 run（agent 驱动编排）**：隔离实例派生 home/state/workspace/端口 → run-driver 起/复用通道 → kickoff 或 `--attach` → watch-run 分轮盯场 → HITL 代答（交付卡默认停下，`--auto-hitl2` 才先跑 run 门再答）→ 收口跑 node-gate / evidence-audit / silent-zone-audit → `summary.json`；exit 0 收口且门绿 / 1 未收口或需人 / 2 未跑。判据 = `checks/lib/channel/run-e2e.ts`（`tests/run/channel/run-e2e.spec.ts`）|
| channel/run-kickoff.ts | run 会话驱动：建 lead 会话 + 发 kickoff（GUI 的 RPC 替代入口） |
| channel/hitl-answer.ts | HITL 代答（代理模拟；answerer 在浏览器客户端，先盘侧谓词自拒） |
| channel/check-session-locks.ts | 启动前隔离 `DSH_HOME/sessions/**/session.lock` 活持锁预检（fail-loud 报出 PID/端口/sessionId 与人手停止命令，绝不盲杀或触碰 `~/.dsh`；由 `boot-run-body.sh` 启动前调用） |
| channel/dev-tab-diag/index.ts | dev-only 黑匣子 Host 侧 Cordis 插件（非面驱动，仅经 `dev-overlay.yml` 挂载，`DSH_DEV_DIAG=0` 关闭）：挂载 `/dev-diag/client.js`、Cordis logger WARN/ERROR exporter、受鉴权 `/api/dev-diag/{event,snapshot}` 与 `$STATE_DIR/dev-blackbox.jsonl` 轮转落盘 |
| channel/dev-tab-diag/client.js | dev-only 零依赖浏览器探针（非面驱动）：标题前置 `[dr:<port>]`、捕获 `[role="alert"]`/错误 Toast、非 2xx fetch 与 JS 异常，本地脱敏后 POST `/api/dev-diag/event`（失败静默降级） |
| channel/llm-socket-isolation.cjs | api.deepseek.com socket 隔离预载（NODE_OPTIONS，非面驱动）：LLM 流与 web_search 两类请求均每请求一次性连接、永不复用；上游边缘对长命复用连接有相位性故障（[postmortem](../notes/archived/bug-fix/2026-10-13-llm-stream-malformed-storm.md)），移除 = 摘 boot-run 一行 |

## build/（环境冷启动与 vendor 构建）

| 件 | 职责 |
|---|---|
| build/bootstrap.sh | 独立环境冷启动前置（幂等）：Node/pnpm/git → submodule → install → vendor 构建 → env → 凭据/端口工具；`--check` 预检（不安装/不构建，仍会确保隔离 home 与 hooks 配置） |
| build/install-browser.ts | 安装与 harness 同源的 Playwright Chromium：从 root `.pnpm` 中按 `playwright.ts` 的优先级找 CLI，供 `pnpm run browser:install`（`--dry-run` 可预览）；不新增依赖 |
| build/vendor-build.sh | vendor 树构建：tsc host/client + typert 产物 + client bundle + host 半补建 + 前端壳 |
| build/vendor-host-bundle.config.ts | host 半补建配置（逐包 tsdown，给缺 lib/index.js 的包补产物；非面管道件） |
| build/vendor-typert-emit.ts | typert 产物生成器（非面管道件） |

## record/（录制与生成器）

| 件 | 职责 |
|---|---|
| record/migrate-replay-fixtures.ts | 把已入库 replay fixture **原地**投影成归一化不动点（keyless、不重录）：根表逐 fixture 取录制事实（GUI 端口读 `Web GUI URL` 句）；投影后仍有残留 = 整批拒绝写盘；幂等，已是投影态时是空操作 |
| record/record-role-fixture.ts | 角色组装面 fixture 录制（真模型档一次性；录制品人审入库 + 在场景声明登记 source 身份，此后 keyless 永久回放） |
| record/record-ci-oracle.ts | CI 执行面与事件键的外部 oracle 录制（dev-only：真 `yaml@2` + 真 `bash -eo pipefail` + 按目标失败 stub `node`；测试只读 `tests/fixtures/ci-oracle/oracle.json`；`--check` 只比对） |
| record/record-skill-golden.ts | skill 正文 sha256 金标准（随包 presets + .agents/skills）：`--check` 只比对；`--update`（默认）重录 `tests/fixtures/skill-golden/manifest.json` |
| record/record-type-closure.ts | 公开类型面可达闭包记录（BUG-239）：`exports.types` 入口 + 相对 import 目标 → `tests/fixtures/shipped/type-closure.json`；`--check` 只比对；需先 build |
| record/record-archive-seal.ts | 冻结层封印的唯一写入面：逐篇 sha256 → `notes/archived/manifest.json`；默认只校验（漂移 exit 1，等价 `note-seal` 门禁），`--write` 重录（新增归档件后唯一合法入口） |
| record/record-asset-ledger.ts | 测试资产组合账生成（spec/check 的 lane/class/cost/uniqueClaim/oracleType/sunset；AST 自动推导 oracleType，测试重算对账，漂移 = 红） |
| record/render-overlay.ts | 生成器：从 pack 渲染 `tools/record/research.overlay.yml`（改 pack 后必跑，先于 L1） |
| record/render-test-index.ts | 测试 ↔ 源码 owner 索引生成（模块 → owner → 测试；生成物 = tests/INDEX.generated.md；`--check` 只比对） |
| record/render-docs-reference.ts | 参考文档生成与新鲜度校验（产出 `docs/reference/{package-catalog,cockpit-registry,gates-ledger}.generated.md` 与 `escape-rate-ledger.md`，`--check` 同时校验 `docs/reference/commands.md`） |
| record/research.overlay.yml | **生成物**（render-overlay 产出，勿手改）——源码域 overlay |

## release/（分发与移交）

| 件 | 职责 |
|---|---|
| release/export-dist.ts | pack → `_dist/` 安装包、安装手册与 staged 市场索引（tarball/手册同版本；market 为 0 条目） |
| release/market.ts | 生成 `_dist/market.json`（DSH 插件市场 format 1），先过 `parseMarketIndex` 再落盘；`--check` 只校验 |
| release/export-handoff.ts | HEAD 的 tracked 源 → `_dist/` 干净移交包（不含运行态/凭据/run 数据/依赖）；submodule 需对方 init |
| release/product-manual.md | 安装手册源（数据，非面；`export-dist` 消费，版本与正文由 `dist-manual-version` 对账） |

## clean/（运行区与归档代谢清理）

| 件 | 职责 |
|---|---|
| clean/runtime-clean.ts | 运行区清理与审计：默认 dry-run，`--yes` 才删；覆盖 `smoke-workspace/` 子项与 `run-verdicts/` 滚动保留、`instances/<name>` 及独立实验根，并支持 `--cache`、`--prune-home`（清 `harness-home` 历史留尸/弃用 profile/smoke 污染会话组）与 `--audit`；自动保护在飞通道锁、活跃实例、核心凭据会话与 `scenes/`（判据 = `checks/lib/channel/runtime-clean-core.ts`） |
| clean/backlog-gc.ts | Backlog 归档代谢 CLI：默认 dry-run，`--apply` 才删；按热窗淘汰 `_backlog/_archived/` 冷记录并落盘 `_backlog/_archived/ledger.json` L1 冷账本、降级溯源链接（`--demote-provenance`）、抽取永久守卫并裁剪 `archived-note-pointers.json`，同时提供 `--next-bug-id` 水位线算号（判据 = `checks/lib/repo/backlog-gc-core.ts`） |

## hooks/（judge 例外）

| 件 | 职责 |
|---|---|
| hooks/pre-commit | 提交门禁（`set -euo pipefail`）：缺省注入项目级 `NODE_COMPILE_CACHE` + `git diff --cached --check` + `hooks/write-boundary-check.ts` + `hooks/type-escape-ratchet.ts` + 暂存改动面路由（`test/pre-commit-scope.ts`）跑 `--only` 门禁与静默测试（`test/run-silent.ts`；`PRE_COMMIT_FULL=1` 可强制全量）；`tools/env.sh` 幂等挂载 `core.hooksPath tools/hooks` |
| hooks/pre-push | push 前增量类型门：缺省注入项目级 `NODE_COMPILE_CACHE` + POSIX `renice 10` 让路（`DR_TEST_NICE=0` 关闭）后只跑 `pnpm typecheck`（DSH 上游 `dsh-pre-push-checks` 分层）；全量 tests/构建/L2 留给 Push CI，不复制聚合检查；`repo-conventions` 门禁 + 注入案例把守其存在与内容 |
| hooks/write-boundary-check.ts | `hooks/pre-commit` 的暂存区写边界检查薄壳（delegate → `checks/lib/harness/write-boundary.ts`）：拦截 `vendor/dsh/` 脏改、`notes/archived/` 冻结史改写、凭据文件及 `.claude/` / `CLAUDE.md` |
| hooks/type-escape-ratchet.ts | 类型逃逸豁免账本的只降不升门：比较 base 提交与当前索引中的 `checks/type-escape-baseline.json`，禁止新增 occurrence、提高 seam cap 或延长到期日；pre-commit 默认 `--base HEAD`，CI 用 `--base HEAD^` |

## test/（非面测试管道件）

| 件 | 职责 |
|---|---|
| test/run-silent.ts | 测试输出背压包装（`pnpm test:silent`）：消费 `worker-budget.ts` 应用 `maxWorkers` 与 POSIX `nice 10` 并把诊断行写入日志；全绿单行汇总、失败全量倾倒并写 `runtime/smoke-workspace/run-silent.last.log`；解析 `executed_tests > 0` 与 `skipped == 0`，拦 0 用例空跑与过滤零命中 |
| test/run-lint.ts | 受限线程与 POSIX `nice 10` 的 `oxlint` 运行器（`pnpm lint:staged` / `pnpm lint:type-aware`）：消费 `checks/lib/test-infra/worker-budget.ts` 限制 `--threads` 与 `GOMAXPROCS`，避免多仓并发 lint 抢死宿主与浏览器 |
| test/pre-commit-scope.ts | 消费 `checks/lib/harness/change-scope-route.ts` 解析暂存区路径并展开对应测试文件清单，供 `hooks/pre-commit` 把日常 commit 控制在 `<15s` 量级 |
| test/src-coverage.ts | `packages/deep-research-pack/src/**` per-file V8 覆盖率诊断雷达（`pnpm test:coverage:src`）：消费 `worker-budget.ts` 应用 `maxWorkers` 与 POSIX `nice 10`（优先直调本地 Vitest），按分支覆盖率升序输出低覆盖文件，纯诊断不立盲目硬红线 |

## 根级配置（非面）

| 件 | 职责 |
|---|---|
| env.sh | 双 home（默认 DSH_HOME=runtime/harness-home；`DSH_DEV_HOME` 可指仓外）+ 裸 dsh 拦截 + pre-commit 挂载 + 缺省注入项目级 `NODE_COMPILE_CACHE`——L1/L2 脚本的前置；sourced 配置入口，不是 operate 入口 |

## 与用户安装路径的 parity（dev 不是另一条载入路）

判据 = **同机制 + 有界差异**：用户安装会经过的机制点，dev 也真走；差异只允许落在调试必需项，且必须
登记在这里。**表外新增差异 = L0 门禁 `dev-parity` 红**；用户路径将来多一个机制，dev 同 diff 跟上。

| 机制点 | 用户安装路径 | dev 通道 | 判定 |
|---|---|---|---|
| profile 名 | `deep-research` | `deep-research`（`DSH_RUN_PROFILE` 可覆写；并发实例须独立 home/state，见 [contracts/run-forms.md §7](../docs/contracts/run-forms.md#7-独立环境与多实例)） | 同形 |
| profile 初始化 | `--from-default-profile web` | 同一条命令 | 同形 |
| 安装源 | registry / tarball | `npm pack` 出的 tarball（`dsh plugin --profile <p> add file:`） | 同形 |
| roster 写入者 | `dsh plugin --profile <p> add/remove` | 同一个命令（脚本不手写 `dsh.profile.bundles`） | 同形 |
| 原生团队能力 | DSH 0.2.2 内置 Agent Teams（`dsh-base`/`dsh-web-app`） | 同（启动前核验 runtime 版本并清理遗留实验团队层） | 同形 |
| profile 用户层 | 用户/设置页写 `cordis.patch.yml` | dev 不写；dev-only 行走 `--patch` 覆盖层 | 同形 |
| 启动命令 | `dsh --profile deep-research` | 同一条（run-driver 只是驱动：漂移门 + probe + 呈交） | 同形 |
| runtime | npm 全局 `dsh` | vendor **构建产物** `lib/bin.js`（同 pin 源码编译，≈3s；`DSH_RUN_RUNTIME=source` 退回 tsx 源码 ≈13s；`tools/env.sh` 拦截裸 dsh） | 允许差异（调试必需；同一 `--profile` 启动面） |
| 工作区 | 用户自选目录 | `research-workspace/`（`DSH_RUN_WORKSPACE` 可覆写） | 允许差异（调试必需） |
| 凭据 | 用户 home | `runtime/harness-home/.credentials.yaml` | 允许差异（隔离） |
| 重建 | `plugin add/remove` 增量 + 重启 | supervisor 持锁后对缺件组合重建；已加载的 profile 须先停服务，人工恢复先核实目标与进程 | 允许差异（可重复） |
| 观测 | 无 | probe / 仪表盘 / 日志 / LLM socket 隔离预载 | 允许差异（调试必需） |
| dev-only 工具行 | 无 | MCP Playwright（`--patch` 覆盖层，`MCP_PLAYWRIGHT=0` 可拆） | 允许差异（dev 工具） |
| dev-only 黑匣子诊断 | 无 | `dev-tab-diag`（`--patch` 覆盖层，`DSH_DEV_DIAG=0` 可关；日志 `$STATE_DIR/dev-blackbox.jsonl`） | 允许差异（dev 观测） |

`tools/record/research.overlay.yml` 是**源码域冒烟 harness**（`--profile web --patch`，preset.e2e 用），
不是用户载入路径，也不进上面的同形列——它不经过 bundle/tarball，判据只对 L1 挂载面有效。

## 运行区（已外移根级 runtime/）

`runtime/`（四桶纯 gitignored 运行态）的目录契约与写入/清理纪律 = [docs/contracts/runtime-layout.md](../docs/contracts/runtime-layout.md)——`tools/` 只住源码驱动。

## 工作树清理

`git worktree list` 列出 fresh-clone 实验副本。删除前先 `git -C <dir> status --short --ignore-submodules=all`：**有未提交改动 = 等决定，不 `--force`**。再确认 head 无独有工作（`git merge-base --is-ancestor <head> master`），才 `git worktree remove <dir>`；无独有 commit 的干净副本可回收，有未提交改动的保留。
