# checks/ · 职责索引

> 维护面：**judge**——装裁决入口（`verify/`、`smoke/`、`run-gates/`、`release/release-check`），
> 不装只读投影（→ `probes/`）与导出/清理（→ `tools/`）；非面支撑：`lib/` 是维护层公共库（judge/show/operate
> 共享，按消费者域分组）、`test/` runner、support、配置 JSON 与消费者同根。组级面表见下，逐件例外 = [surface-contract](../docs/policy.md)。
>
> 职责分组：`verify/`、`smoke/`、`test/`、`run-gates/`、`release/` + `lib/` 支撑库（show 件住 `probes/analyze/`、operate 件住 `tools/`——拆分后本目录只留 judge）；每个盘上入口一行：类 / 证明什么 / 档位。命令与前置正本 = [guides/dev-loop.md §2](../docs/guides/dev-loop.md)；档位列申报凭据/调用模式，不替代 guides/dev-loop.md 的 `source` 前置；子树纪律 = [AGENTS.md](AGENTS.md)；测试资产分层 = [tests/fixtures taxonomy](../tests/fixtures/README.md)。本索引不改脚本路径与命令。

| 快速直达 | 目标节 |
|---|---|
| 目录职责分层与 L0 结构门禁 | [维护面（组级）](#维护面组级) · [verify/](#verifyl0-结构门禁) |
| 分级冒烟（L1/L2/L4 入口索引） | [smoke/（分级冒烟）](#smoke分级冒烟) · [分发/安装失败面](#分发安装失败面--资产) |
| run bundle 机械门、发布锚与车道 | [run-gates/](#run-gatesrun-bundle-机械门与审计) · [release/](#release发布前裁决) · [test/](#test测试车道-runner) |
| 公共支撑库检索表 | [lib/（支撑库）](#lib支撑库) |

## 维护面（组级）

判据 = 主要产出什么：裁决 → judge，证据 → show，持久状态 → operate；规则与逐件例外 =
[surface-contract](../docs/policy.md)。本目录已按面拆开：show 件住 `probes/analyze/`、operate 件住 `tools/`，这里只留 judge 与非面支撑。

| 组 | 面 | 判定 |
|---|---|---|
| `verify/` | judge | L0 结构门禁聚合；红 = 不放行 |
| `smoke/` | judge（`*.support.ts` 非面） | 断言红 = 证据面红；support 是夹具/支援件 |
| `run-gates/` | judge | run bundle 机械门与审计 + 交付验收（run-accept / acceptance-check） |
| `release/` | judge | 发布前版本/tag 一致性（release-check） |
| `test/` | 非面（runner） | 车道调度 |
| `lib/` | 非面（实现） | 支撑库 |
| 根面 | 非面（数据/文档） | 门禁消费的配置与登记簿、本索引、子树指令 |

## verify/（L0 结构门禁）

| 件 | 证明什么 | 档位 | 事实来源 |
|---|---|---|---|
| verify.ts | L0 入口：`--only` 配置 + 按域调用 + 汇总；门禁本体住 `verify/gates/{a-docs,b-pack*,c-notes,d-vendor,e-workspace,f-repo}.ts`（含 `b-pack-surface.ts` 四方同步与 Host 引擎护栏），共享助手 = `verify/context.ts` | keyless | [evaluation §L0 台账](../docs/testing.md) |

根面（不分组的配置与指令件）：`doc-budgets.json`（常驻文档 UTF-8 字节上限，被 doc-budgets 门禁消费，正本即自身）、`archived-note-pointers.json`（活面→notes/archived 链接的历史指针登记簿，被 archived-note-pointer 门禁消费，正本即自身）、`test-path-redirects.json`（搬家路径重定向登记簿：旧路径→新路径，被 md-links 消费，正本即自身）、`root-layout.json`（根目录顶层白名单与批准登记簿；root-layout 另查 untracked 非忽略 scratch，正本即自身）、`type-escape-baseline.json`（v4：`packages/deep-research-pack/src/` 非缝层与 `tests/` 的类型逃逸逐 occurrence 账本；每条带 reason / owner / expiresAt / approvedBy，`dsh-seam.ts` 由 seamCaps 封顶，被 semantic-guardrails / type-escape-ledger / pre-commit 棘轮消费）、`no-unknown-casts-baseline.json`（`tests/**/*.ts{,x}` `as unknown` 词法指纹棘轮基线，被 no-unknown-casts 消费）、`waiver-metadata.json`（存量重定向 / unknown 强转的 owner、到期日与审批人，被 waiver-metadata.test 消费）、`README.md`（本索引）、`AGENTS.md`（子树常设指令：新门禁流程、范围纪律、命名即层）。

## smoke/（分级冒烟）

> 频率归属 = [registry.json](smoke/registry.json)：每个 smoke 必须登记 `tier`（`ci` = push/required、`nightly` = 夜间承重、`dev-only` = 不占 required/nightly 预算，必须有理由；独立 workflow 可按路径触发）；
> 机械对账 = [tests/checks/test-infra/smoke-registry.test.ts](../tests/checks/test-infra/smoke-registry.test.ts)（新增件不登记即红）。
> 命名即车道：`<target>.e2e.ts` = 真进程，`<target>.entry.ts` = 真浏览器/profile/tarball，`<target>.support.ts` = 支援件；`pnpm test:e2e` / `pnpm test:entry` 由 [test/run-lane.ts](test/run-lane.ts) 按 registry 的 `lane` 选跑。
> `registry.json` 每条另有 `cost` / `uniqueClaim` / `oracle` / `sunset`；契约 = [tests/checks/test-infra/smoke-oracle-surface.test.ts](../tests/checks/test-infra/smoke-oracle-surface.test.ts)（oracle 可直测或 `none:` 有理由）。

| 件 | 证明什么 | 档位 |
|---|---|---|
| preset.e2e.ts | L1 真挂载：boot 页模块表行（client 半 served）、roster、逐角色建会话、skills 隔离 | keyless（`DSH_SMOKE_REAL=1` 起真 DSH，无模型） |
| release.entry.ts | L2 干净室安装：`_dist` 发布 tarball（manifest 已剥离 devDeps）→ 仓外 home + 钉版 DSH 建 web profile → plugin add → manifest/安装域 client 半断言 + `node_modules` 零越界 symlink（`assertInstalledTree`） → 安装域冒烟 → 端口释放；`--dev-home` 回退仓内 home | keyless（`_dist` 产物 + vendor/dsh；`--install-only` 跳凭据） |
| lifecycle.entry.ts | L2 发布面/显示面/T5 数据面真 IO（默认钉版 DSH，`--global-dsh` 仅对照；版本必须 ∈ engines.dsh）：staged market.json 过 DSH 校验器（plugins 空 + staged 文案）→ 装 tarball → 本包行 dump（未装团队层时无 `ui-agent-team`）→ 真启动无降级 → 装起后 `content.apply` / `startup.apply` / `defaults.apply` 均真注册并返回 disposer → `readPluginMeta` 读出五个 specifier 的中英标题/图标 → 包目录启动前后 treeHash 零写入、假 token 不泄漏到 stdout/stderr/home 文本 → remove 后 roster 回落且工作区用户文件保留；tarball 旧于 pack 源/构建 = exit 2（BUG-174，`--allow-stale` 显式覆盖） | keyless（真 dsh/pnpm + `_dist` 产物；缺前置/产物陈旧 exit 2） |
| product-boot.entry.ts | L2 首启：纯 `dsh --profile deep-research` + Web + 浏览器；Host 注册工作区、blank Lead Session `cwd` = 工作区、V5.1/V5.5 零选择器首屏（空 Hero preset 槽 / 零 GoalBar / 纯自动静默 Defaults / 4 张 StartCard 产出微标 / 后端 `header.agentPreset === 'lead'`） | keyless（需浏览器 + 团队层；缺前置 exit 2） |
| doctor.e2e.ts | 安装形状诊断判据：fake anchor 齐全绿 / 缺行依赖红 / base-only profile 红 / 缺 pack 红 / 空凭据 warn / 坏设置 warn / 明确标注运行时装载未验证；不安装、不改写 profile 依赖（纯核 = `doctor-core.spec.ts`） | keyless（需 vendor/dsh CLI manifest 取 anchor 版本；仓库外临时 home + fake anchor/profile；无 dsh/网络） |
| handoff.e2e.ts | `export-handoff` 产物边界与接收指令：必备源在场、HANDOFF 含 `git init`/fetch/reset/submodule update、无运行态/凭据/run 数据/依赖/.git/导出包 | keyless（git archive HEAD；临时 out；CI keyless 档） |
| run-accept.e2e.ts | run-accept 全链（合成 bundle+会话日志，真 CLI）：绝对 present 归一、连续两次幂等、bundle 外 present 红不写、final 含 sk- 红不写、`--repair`、`--no-write` 真只读、未知参数 exit 2、整数契约（schema/created → manifest 记版本与日期、repair 保 schema 快照、schema-scan CLI 认新契约） 后绿 | keyless |
| channel-start.e2e.ts | 双公开启动入口（`boot-run.sh` / `run-driver.ts`）唯一所有者、并发持锁、失败/TERM 取消后外部子进程静默与锁释放（14 场景；隔离夹具构造 = `channel-start-fixture.support.ts`） | keyless（隔离临时副本，无真 DSH/网络） |
| run-lock.e2e.ts | 隔离多进程锁争用、释放窗口与写入故障 | keyless（dev-only） |
| snapshot-release-verdict.e2e.ts | 隔离真实入口终态，验证释放失败不冒充 ALL PASS；不运行回放 | keyless（dev-only） |
| snapshot-lifecycle.e2e.ts | 隔离真实子进程组与后代，验证忽略 SIGTERM 时升级 SIGKILL 并确认消失 | keyless（dev-only） |
| snapshot-replay-halt.e2e.ts | 隔离真实入口循环，验证 SIGTERM 或清理未确认后不再启动后续场景 | keyless（dev-only） |
| json-ratchet-index.e2e.ts | 隔离 Git 索引与工作树分叉、策略漂移及冲突项 | keyless（dev-only） |
| stream-fault.e2e.ts | W5 DSH 原生 `llm-mock-server` × 真 `LlmDeepSeek` × 真 `llm-retry` × 真 `AgentLoop` 协议级 SSE 故障契约（~0.4s，nightly）：`malformed_event`/`malformed_json`/`partial_disconnect`/`stream_eof`/`rate_limit`/`server_error`/`context_overflow`/`max_tokens`/`connection_reset`/`stream_disconnect`/`empty`/`service_unavailable` 十二类行为与 `streamFailureOf` / `provider-errors` 双向对账 | keyless（零外网本地 loopback） |
| pack.e2e.ts | T0 tarball 形状：入口/patch/preset/content/doctor 在场、exports 可解析、client 模块表（require ↔ `dsh.client.inject` ↔ peers）、无安装脚本/凭据；手册 sha256、两次 npm pack 同 sha、无 symlink/setuid 条目（在场时）；**`publint` + `NodeNext` `.d.ts` 显式扩展名 + 发布面自足（顶层允许集 / 随包文本零 dev 引用 / README 用户段零开发命令）** | keyless（`npm pack --dry-run --json`；需 lib 已构建——构建产物断言住这里，keyless 回归保持 fresh-clone 可跑） |
| workspace-isolation.entry.ts | B4 双实例：两套 home/profile/port/state/workspace 各起通道、各建会话；会话组绑定自己的 W、home/session 互斥、marker 互不可见 | keyless（真 web，不调模型；更慢，约两套 cold start） |
| client-load.entry.ts | 驾驶舱真浏览器薄装配冒烟（D60，≤550 行：`--seed <dir\|name>` 从 tests/fixtures/client-load-home 自建 home，磁盘参考 = client-load-reference.support.ts）：lib/client.js 实载、角色选择器、Host researchRun 标与顶栏胶囊、右栏状态/图谱/配置页签与 `/research-defaults` 写盘往返、终稿真 CSS 滚动口与全屏精读台、全局研究工作台与方法库 480px 窄屏零横向溢出、全程零 `pageerror`/console/非预期 HTTP 错；逻辑/坏回执/活流故障已下沉至 `browser-plugin.spec` / `cockpit-truth-matrix.spec` / `remote-stream-cockpit.spec`；失败留现场（png/html/console/meta），主机不健康 = exit 2 NOT-RUN | keyless（浏览器） |
| cockpit-locale.entry.ts | 观察面英文真实浏览器验证（S30，BUG-380 + V5.5 EN 消费面）：右栏 `ResearchGuideTab` 接管、`Methods & Preferences` 等主 tab 完整可读无 `scrollWidth > clientWidth` 截断、EN 消费双栏 Settings（零 `Show coding view` / `Open configuration` / 开发者页）与 EN `ContextMeter` 活 DOM 隐藏（`matched >= 1 && visible === 0`）；S29 单数计数及原 S1–S28 事实矩阵已下沉至 `tests/cockpit/client/cockpit-truth-matrix.spec.ts` | keyless（真浏览器 + en locale overlay；先 `pnpm build`，构建过期 = exit 2） |
| client-load-seed.support.ts | client-load.entry（`--seed`）、cockpit-locale.entry | 种子夹具 materialize：会话组名 = projectKey(种子工作区) 现算、zstd 两帧（header 单帧）、mtime 回拨 2h、`__WORKSPACE__`/`__REPO_ROOT__` 替换；不写仓内 research-workspace | 支援件（fixture → runtime） |
| client-load-audit.support.ts | client-load.entry | 真浏览器通用物理几何、宿主覆盖选择器活 DOM 命中率、终稿 TOC 视口及暗色 `@media print` 对比度审计封装（使 client-load.entry 保持 ≤550 行） | 支援件（Chromium audit） |
| client-load-resilience.support.ts | client-load.entry | 真浏览器 macOS Electron 拖拽区几何神谕（直引 vendor `window-drag/regions.ts` `isDraggableAt`）与 `remote.mux` WebSocket 真实断连保草稿封装 | 支援件（Chromium resilience） |
| method-library-tool.e2e.ts | 真 Loader + Method Editor Agent + Host Tool：验证 UI 操作 claim、内容摘要拒绝、默认/删除写入及 workspace 回读 + 全 preset 首请求计价/手册注入与预算（合并原 model-experience） | keyless（临时 workspace 与确定性 mock LLM；nightly `deploy`） |
| loader-smoke.support.ts | method-library-tool.e2e | 真 Loader 冒烟共享装配：src 模式 + tsx 源导入 + 仓 tsconfig + 隔离 headless profile `node_modules` 链接本包；调用方只留夹具路径/预算与断言 | 支援件（真 Loader） |
| snapshot-replay.entry.ts | 场景 manifest 驱动的角色面组装回放（persona/header 全序列/四处注入，含时钟序列 + `--layers a` `A·settlements` 全消费断言；research-face = 四研究角色 + 方法编辑）+ 声明的渲染金标准；场景集 = `snapshots/replay/` 下含 snapshot.json 的全部目录（发现式，`--face <name>` 定向单集） | keyless（RPC/解压子进程，无模型；A/B 进 CI `snapshot-replay`，`--layers a,b`；C 本地已复验（需 Chromium）；须先 source tools/env.sh） |
| gates.e2e.ts | 门禁自测：临时副本注入回归经真实 verify 入口点名报红 + 零注入对照组；`--gate=<门禁名[,名]>` 只跑该门禁的案例（改门禁的日常迭代口，末尾自报仅跑几个）、`--case=<id[,id]>` 再收窄（两者取交集）；**日常只跑被改门禁的案例，全量只在发布/nightly**；fixture 复用（有界并行默认 4；--jobs）；全量或 `--gate=staged-change-pairing` / `pin-agreement` 时并入 `runGitEnvChecks()` 真 CLI git-env 两态（吸收原 gates-git-env） | keyless（git/node 子进程，无模型） |
| mutation.e2e.ts | 策展内存变异器：40 个严格非等价变异体，Vite `enforce: pre` 内存注入 + 命中标记 + 100% 击杀门槛 + `--file`/`--id` 定向（零 Stryker、不依赖 shallow clone diff） | keyless（node 子进程，无模型） |
| client-hitl.entry.ts | 活标题触发与挂起显性化 | 真模型档 |
| l4-lite.e2e.ts | 全角色真模型响应（含 method-editor）+ scout web_search 调用 | 真模型档 |
| team-preflight.e2e.ts | 0.2.2 具名 `subagent(agent_preset=...)` 组队、角色 preset 组合画像与 `send_message` 回报 | 真模型档 |
| cdp-ask.entry.ts | cdp-probe `--ask` 端到端：空闲态 `Send message / 发送消息` 与在飞态 `Queue / Steer` 双路径发出 + **journal 落盘对账**（BUG-021 正修；判定本体 keyless 钉在 `lib/probes/probe-send-target.ts`） | 真模型档 |

## probes/（探针与只读取证，住根目录）

探针与只读取证投影住根 [probes/](../probes/README.md)：behavior / browser / analyze 三域 + stream 仪器；指南 = [guides/probe-playbook.md](../docs/guides/probe-playbook.md)，索引 = [probes/INDEX.generated.md](../probes/INDEX.generated.md)。本索引不再手枚举（头注是事实源，索引是生成物）。

## 分发/安装失败面 → 资产

| 失败面 | 资产 | 前置 |
|---|---|---|
| 包内容/导出/安装脚本/手册 sha | `pack.e2e`、`package-contract.spec`、`export-dist` | 需 lib；手册/tarball 在场 |
| 双实例 W/H 隔离 | `workspace-isolation.entry` | 真 web；约两套 cold start |
| 数据面零写入/secret/卸载保留 | `lifecycle.entry`、`data-plane-invariants.spec` | 真 web + tarball（已进 nightly） |

## run-gates/（run bundle 机械门与审计）

| 件 | 证明什么 | 档位 |
|---|---|---|
| node-gate.ts | 判据级：门①②③④ + 门L + 门R（标题重复退化，2026-10-06 起）+ 门A（交付完整性，2026-10-08 起）+ 门C（读者版合同，2026-10-23 起；图例正本 = `packages/deep-research-pack/presets/lead/skills/nodes-contract/SKILL.md` 头部），默认只读，`--write` 才落 bundle 报告——判据核心住 lib/node-gate-core.ts 聚合及领域模块（本件 = CLI 壳；共享前言 = lib/gates/run-gate-cli.ts） | keyless |
| schema-scan.ts | 在场级：八节点输出件在场断言（整数契约/日期两态断代；判据核住 lib/schema-scan-core.ts，本件 = CLI 壳） | keyless |
| evidence-audit.ts | URL/摘录/final 链溯源对账；默认只读，`--write` 才落 audit.md——判据核心住 lib/evidence-audit-core.ts（本件 = CLI 壳；共享前言 = lib/gates/run-gate-cli.ts） | keyless（须 source tools/env.sh） |
| path-hygiene.ts | run bundle 的 `final/`/`acceptance.md`/`delivered.json`/`provenance/` 本机 home 路径；默认红，`--allow-legacy` 旧场只报告 | keyless |
| verdict-audit.ts | **claim 级裁决审计**：`review/claims.json` + `review/verdicts-r<N>.json` 的覆盖（critical 全有结论性裁决）/ 值域 / raw 原文重解析 / 与 child 会话逐字一致 / child preset·depth·只读；默认只读，`--write` 才落 `review/verdict-audit-r<N>.md`；旧 bundle/quick_factual/契约日前 = 不适用（epoch），`--require` 强制审——判据核心住 lib/verdict-audit-core.ts（本件 = CLI 壳 + zstd reader 注入） | keyless（须 source tools/env.sh） |
| protocol-audit.ts | **Protocol（研究设计）审计**：schema/枚举/四字段/canonical hash/effort 合同/output 形状/`§Protocol` 投影/策略行投影（通道/worker/预算上限；预算不可解析 = 红）/`§Decisions` 与 `plan.md` 版本/`approval_basis`/复合方法包含判据/`deviations` 形状；默认只读，`--write` 才落 `protocol-audit.md`（版本指纹行）；旧 bundle/契约日前 = 不适用（epoch），`--require` 强制审——判据核心住 lib/protocol-core.ts（schema）+ lib/protocol-audit-core.ts（bundle 审计；本件 = CLI 壳 + bundle 读取） | keyless |
| silent-zone-audit.ts | **静默区播报零容忍审计**（BUG-491 红谓词升格，2026-12-01 起）：绑定本 bundle 的 lead 会话在 HITL1/计划确认卡 → HITL2 ask 之间的用户可见文本块必须为 0；豁免 = 区内真人消息回合的直接回答（`[guard:` 机器注入除外）；契约日前会话 PRE-CONTRACT 不计红，`--require` 不断代全判；退出码 0/1/2（UNATTESTED = 语料缺席或不可读）——判据核心住 lib/gates/silent-zone-core.ts（判据/豁免/断代口径与正本头注；本件 = CLI 壳；共享前言 = lib/gates/run-gate-cli.ts）；已入 `run-accept` 预检链 | keyless（默认锚定 dev home，同 node-gate） |
| secret-scan.ts | 交付物面（final/、receipts、audit、node-gate）的高置信凭据形态（sk-/ghp_/AKIA/AIza/xox[baprs]-/PRIVATE KEY/Bearer）；默认红，`--allow-legacy` 旧场只报告，`--all` 加证据/过程件；输出只到 path/line/kind | keyless |
| run-accept.ts | **交付验收原子动作**：node-gate（门 A/交付两门）+ evidence-audit（audit.md）+ verdict-audit（claim 覆盖）+ protocol-audit（Protocol 设计/`protocol-audit.md`）+ silent-zone-audit（静默区零播报，2026-12-01 起）+ path-hygiene（新 bundle 本机 home 路径零容忍；旧 bundle --allow-legacy）+ 未来日期 sanity；预检 `--no-write` 红不写，绿才落盘 node-gate/audit + `delivered.json` + `manifest.json` + `acceptance.md`（回执生成/校验 = lib/run-receipt.ts，新 run 非 quick_factual 的 reader 角色/哈希一并绑定；present 归一化为 `drt_<slug>/final/vN` 相对标签，语料根写 `$DSH_HOME` 相对标签；待写回执先校验再落盘，门禁/审计生成物落盘后复检；旧 bundle 只写 acceptance）；`--repair` 修历史回执的绝对路径（只动可再生产物）；`--archive` 才移入 archive/ | keyless（须先 source tools/env.sh） |
| acceptance-check.ts | **收活判据三态求值**：`<bundleDir> + <criteria.json>`（判据 = 委派方显式清单，仓内无落盘约定）→ 逐条 PASS/FAIL/UNVERIFIED 与汇总（"收活结论" 对账成机械事实；判据 = lib/acceptance-check.ts）。退出码 = 0 全 PASS / 1 有 FAIL·UNVERIFIED·零判据 / 2 用法或前置错 | keyless |

## run 观察 = probes/analyze/

只读投影/诊断/回放件住探针目录：[probes/analyze/](../probes/analyze/)——面 = show，逐件表 = [probes/README](../probes/README.md) 与 [guides/probe-playbook.md](../docs/guides/probe-playbook.md)；本索引不再列举。

## release/（发布前裁决）

| 件 | 证明什么 | 档位 |
|---|---|---|
| release-check.ts | 发布前版本/tag 一致性（root = pack、HEAD tag = version、tag 为 annotated）；`--handoff` 另查 tag=HEAD、工作树、manual sha、artifact freshness；`--receiver` 在 clean clone 上跳过源指纹（tag/manual/tarball/manifest）；只读 | keyless |

（分发与移交的 operate 件住 [tools/release/](../tools/release/)：export-dist / market / export-handoff + 手册源。）

## test/（测试车道 runner）

| 件 | 证明什么 | 档位 | 事实来源 |
|---|---|---|---|
| run-lane.ts | `pnpm test:e2e` / `test:entry`：按 `checks/smoke/registry.json` 的 `lane`/`tier` 选跑，0/1/2 汇总 + 单件/车道耗时；`--only <substr>` 定向、`--list` 带 tier/cost；逐件参数取 registry `args`（client-load 默认 seed） | keyless 壳（脚本自检前置） | registry.json + `lib/smoke-lane.ts` |

## lib/（支撑库）


| 模块 | 被谁消费 | 说明 |
|---|---|---|
| lib/repo/content-budget.ts | b-pack、content-disclosure.spec、e-workspace | 常驻面预算唯一正本：T0 两级（下放 10,000 / 硬顶 12,288）+ 全量角色 persona 与常驻合计的 char/byte/token |
| lib/repo/dist-manual-body.ts | dist-manual-freshness.test、e-workspace、gate-core-four-state.test | dist-manual-version 正文新鲜度纯判据：源手册（null=缺席）与 `_dist/安装手册.md` 的锚点/正文比较（BUG-922/923 fail-loud） |
| lib/shared/roles.ts | content-disclosure.spec、core-decoupling.spec、cross-surface-matrices.spec、run-anchor.spec、defaults-effect.spec、discipline-probe、evidence-tool.spec、fetch-fallback-orchestration.spec、guards-effect.spec、l4-lite.e2e、method-library-tool.e2e、migrate-replay-fixtures、plan-gate、preset.e2e、presets.spec、release.entry、replay-fixtures.spec、replay-pins.spec、replay-project.spec、replay-scene.spec、role-consumer-matrix.spec、snapshot-replay.entry、strategy-core.spec、subagent-team-orchestration.spec、team-preflight.e2e、verdict-audit.spec | 角色清单访问器（presetRoles = 盘上全部；researchRoles = 研究面；事实源 = 盘上 presets/） |
| lib/shared/sandbox-capability.ts | sandbox-capability.spec、start-channel | 嵌套沙箱探测判据（darwin 上 sandbox-exec 失败/EPERM = 脚本层不可用；其它平台 null） |
| lib/shared/boot-port.ts | client-load.entry、cockpit-locale.entry、demo-showcase、exploratory-overlay、port-reclaim.spec、snapshot-replay.entry | 自动端口的有界重选（BUG-338）：纯逻辑，pick/boot 注入；显式端口不重选 |
| lib/shared/cli-entry.ts | backlog-gc、backlog-history、baseline-preflight、bundle-sessions、cdp-ask.entry、cdp-probe、channel-cache、check-session-locks、cli-entry.test、client-hitl.entry、client-load.entry、critic-calibration-probe、defaults-probe、discipline-probe、entry-chain-probe、eval-compare、evidence-audit、export-handoff、gate-cli-args.spec、gates.e2e、hitl-answer、l4-lite.e2e、live-incident、market、mcp-contract.entry、method-library-probe、migrate-replay-fixtures、mirror-sync、node-gate、plan-card-stats、preset.e2e、producer-fidelity-probe、protocol-audit、provider-error-stats、record-role-fixture、release-check、rerun-triage-probe、run-dashboard、run-driver、run-e2e、run-gate-cli、run-inventory、run-trajectory、scene-capture、schema-scan、session-events、silent-zone-audit、snapshot-replay.entry、stream-diagnostics、team-preflight.e2e、vendor-artifacts、verdict-audit、wave-execution-probe | symlink-safe CLI 入口判定（realpath 归一；macOS `/tmp` → `/private/tmp` 下不静默）+ `cliArgsOf`（位置参数/带值选项分离；`--sessions` 缺值 exit 2，BUG-406） |
| lib/shared/cli-exit.ts | run-dashboard、run-kickoff、run-lane、cli-exit-contract.test | 退出码契约唯一出口：`EXIT` 0/1/2 + `usageError`（usage/前置 = 2）+ `verdictOf`（全 SKIP = 2；有 FAIL = 1；有 PASS 的混合 = 0） |
| lib/harness/smoke-checks.ts | doctor.e2e、handoff.e2e、lifecycle.entry、pack.e2e、product-boot.entry、run-accept.e2e、workspace-isolation.entry | 冒烟裁决累加器唯一正本（`createSmokeChecks`）：PASS/FAIL 行 + 失败名册 + 收尾 verdict + 退出码；两种既有口径（`name-first` = 判据名在前、detail 前缀 `\n      → `；`ok-first` = ok 在前、detail 前缀 ` — `）差异只在参数次序与分隔符，判据/记账逻辑同一份 |
| lib/repo/release-anchor.ts | release-check、release-anchor.test、e-workspace、export-dist | 发布/移交锚纯判据：版本/tag 类型/commit、工作树、manual sha、build-manifest sha、artifact freshness；配套 `release-check --handoff` |
| lib/channel/channel-cache.ts | run-driver、channel-cache.spec、run-driver-contract.spec | 启动加速缓存判据：pack 源指纹（路径+size+mtime）+ 发布清单缓存（漂移门 ≈5s→≈0.7s，CLI 供 boot-run.sh 消费）+ 探针 GREEN 缓存（热复用 ≈0.5s / 冷启动命中 ≈10s；键 = pack 指纹 + runtime 构建 + 断言参数，TTL 30 分钟；命中前 HTTP 就绪检查；只存 GREEN，`--force-probe` 绕过） |
| lib/channel/channel-reuse.ts | run-driver、run-driver-contract.spec | 活通道能不能按本次启动参数热复用：`channel-meta.json` 四态（compatible / mismatch / legacy-missing / corrupt），开关谓词与 boot-run-body.sh 同源（只有字面量 1 为开），只有 compatible 才允许写 probe-cache |
| lib/channel/run-e2e.ts | run-e2e、run-e2e.spec | 无人值守 run 编排纯判据：实例四件套路径与端口起点、盯场后动作分叉（收口/代答/唤醒/停步/需人）、退出码三态（0/1/2）；CLI 壳 = tools/channel/run-e2e |
| lib/channel/dev-home.ts | profile-guard.test、run-dsh | `pnpm dsh` 包装器 home 解析：继承的平台 DSH_HOME 被忽略，默认 `runtime/harness-home`；显式 DSH_DEV_HOME 优先 |
| lib/analyze/bundle-sessions.ts | bundle-sessions、bundle-sessions.spec、run-trajectory | run bundle → 见证会话反查：聚合 scanWitnessLogs 的 boundSessions/presented（绑定谓词不另立——与 node-gate 门①②同源）；交付回执的 witness.sessions 亦由此面派生 |
| lib/analyze/run-trajectory-core.ts | first-attempt.spec、run-trajectory、run-trajectory.spec | 多角色研究轨迹体检纯核（零 IO）：Lead→子会话树汇总、深研域 5 类 Diagnostic Smells（缺 skill / 抓取异常 / 编排漂移 / 并发写盘冲突 / 交付计数失真）与 web.log `[deep-research:*]` 时间窗切片；CLI 壳 = probes/analyze/run-trajectory |
| lib/channel/hitl-card-driver.ts | hitl-answer、ask-drive.spec | HITL 问询卡的浏览器内驱动片段（Playwright `page.evaluate` 入参）：问卡可见性、选项结构、提交/推进按钮可用性；纯 DOM 函数、零闭包，业务判定仍在 lib/ask-drive |
| lib/shared/safe-write.ts | artifact-freshness、channel-cache、evidence-audit、export-dist、hitl-provenance、market、node-gate、protocol-audit、run-accept、run-driver、run-receipt、verdict-audit、safe-write.test | bundle 生成物与运行态/发布态落盘唯一原子安全写接缝（`atomicWriteFile` + `safeWriteFile`：symlink/目录/hardlink 拒绝；父目录 root 校验；wx+fsync+rename；2026-12-14 复盘 / C4.3） |
| lib/shared/frontmatter.ts | acceptance-check、bundle-date-sanity、evidence-audit-core、findings-core、frontmatter.spec、producer-fidelity、producer-fidelity.spec、protocol-audit、protocol-core.spec、review-contract、run-accept、skill-parser-contract.spec | `---` frontmatter 拆分**唯一正本**（CRLF 兼容；收活验收/审计共用同一实现） |
| lib/shared/zstd-read.ts | bundle-sessions、run-accept、run-gate-cli、run-trajectory、verdict-audit | zstd CLI 文本解压**唯一调用段**（多帧拼接靠 CLI；成功/失败结构化返回，**失败契约留各壳**：`''` 继续 vs `null` 跳过） |
| lib/shared/web-harness.ts | client-hitl.entry、client-load.entry、cockpit-locale.entry、critic-calibration-probe、defaults-probe、discipline-probe、entry-chain-probe、exploratory-session、l4-lite.e2e、lifecycle.entry、method-library-probe、preset.e2e、producer-fidelity-probe、record-role-fixture、rerun-triage-probe、run-driver、scene-capture、session-replay、snapshot-replay.entry、team-preflight.e2e、wave-execution-probe | DSH web 冒烟族**启停与通道唯一正本**：`bootWeb`（委托 `web-banner` 等启动横幅拿 token）+ `authenticate` + `makeRpc` + `readLatestStartupLogTail`；**参数保形**——端口/超时/尾部字符/rpcId 前缀/失败文案与收割方式全留各站点 |
| lib/shared/web-banner.ts | boot-timer.test、web-harness | DSH web 启动横幅等待与超时定时器结算纯函数（零 child_process/fetch，成功/早退/超时三路径均回收 timer；BUG-095） |
| lib/shared/session-log.ts | bundle-sessions、cdp-ask.entry、cdp-probe、client-hitl.entry、client-load-reference.support、client-load.entry、cockpit-locale.entry、critic-calibration-probe、defaults-probe、discipline-probe、entry-chain-probe、exploratory-session、hitl-answer、l4-lite.e2e、live-incident、method-library-probe、plan-card-stats、producer-fidelity-probe、product-boot.entry、provider-error-stats、rebuild-guard、record-role-fixture、rerun-triage-probe、resume-kickoff、run-dashboard-core、run-e2e、run-state、run-state.spec、run-trajectory、session-events、session-log.spec、session-replay、silent-zone-core、snapshot-replay.entry、stream-diagnostics、team-preflight.e2e、verdict-audit、verdict-audit-fixture.spec、watch-run、wave-execution-probe、workspace-isolation.entry | canonical 日志选择与读取 + 会话目录发现（findSessionDir 双形态/首匹配；readSessionTextOf 定位+读取——六处真模型档副本 2026-11-04 收口）+ 会话组发现（findGroup 子串参数化，缺省 research-workspace——BUG-010 三处同款一行收敛；冒烟/自测组逃生口 = 观察工具 --group）+ 会话日志轮询 waiter（`waitForSessionLine` / `createSessionLogWaiter`：append-only 重读等待，超时文案与命中播报由各壳注入） |
| lib/analyze/session-events-core.ts | live-incident-core、session-events、session-events.spec | 会话事件摘要与筛选纯函数（CLI 壳 = probes/analyze/session-events） |
| lib/probes/llm-stream-tee-core.ts | llm-stream-tee-core.spec | LLM 流 tee 的捕获判定（主机子串，fail-closed）与凭据头脱敏（预载壳 = probes/stream/llm-stream-tee.cjs——CJS require 面不在 .mjs 对账图内，壳本体是活进程仪器不设 keyless 自测） |
| lib/analyze/provider-errors.ts | provider-error-stats、provider-errors.spec、stream-fault.e2e | 回合被上游流错误终结的结构化抽取（唯一语义源：只认 `turn/end` + `reason.kind=error`，不双算 `assistant/attempt`） |
| lib/shared/port.ts | client-load.entry、live-incident、port.spec、run-driver、snapshot-replay.entry | 端口参数唯一解析正本（1–65535 整数；tools/channel 与 checks/smoke 入口共用） |
| lib/shared/plan-card.ts | node-gate-session-gates、plan-card-stats、plan-card.spec、silent-zone-core | 计划确认卡识别与字数口径（唯一语义源：标签「按计划开跑」+ `question` 字段全长 + 阈值 200） |
| lib/gates/protocol-core.ts | content-coverage.spec、evidence-audit-core、guards-effect.spec、method-presets-contract.spec、protocol-audit、protocol-audit-core、protocol-core.spec、research-defaults.spec、run-accept、skill-parser-contract.spec、strategy-core、topics-parsing.spec | Protocol **schema 半**：枚举/canonical/hash/validateProtocol/§研究方法 与 §Decisions 解析（无 IO；口径 = 核验 §6 + 表达层补篇 §4–§7） |
| lib/gates/protocol-audit-core.ts | bundle-scale-cross-check.spec、prevention-negative-corpus.spec、protocol-audit、protocol-core.spec、research-tools.spec、run-accept.e2e | Protocol **bundle 级判据**：effort 合同/投影/策略行投影（通道/worker/预算 cap；fail-loud）/批准链/plan 引用/audit hash/版本快照 + `projectionOf`/卡文 + `methodLibraryEntryOf`（条目解析复用 pack `foldLibrary`，文件缺失=undefined / 条目缺失=null；无 IO） |
| lib/gates/strategy-core.ts | protocol-audit-core、strategy-core.spec | Strategy 投影（K/O/G/B）纯派生：Protocol + plan + topics → 通道/worker/角色/拓扑/门/预算；不读模型/会话 |
| lib/analyze/stream-diagnostics-core.ts | stream-diagnostics、stream-diagnostics.spec | 模型活动会话筛选（活动事件预筛后再按日志 mtime 取最近 N）+ 尝试时间线投影（assistant/message 计成功、assistant/attempt 计失败/无落面，终态三判 alive-or-idle/recovered/dead） |
| lib/shared/run-state.ts | ask-drive、bundle-sessions、cdp-ask.entry、crash-recovery-replay.spec、hitl-answer、live-incident、resume-kickoff、run-e2e、run-state.spec、session-events、session-replay、watch-run | run 操作面状态谓词 |
| lib/shared/agent-preset.ts | node-gate-session-gates、run-state、run-state.spec、run-trajectory-core、session-replay | vendor `agentPreset` Session 投影的 shared 折叠（header init + 逐条 `agent-preset/selected` apply，last wins；BUG-890/891） |
| lib/shared/turn-shape.ts | run-state、rebuild-guard、turn-shape.spec | 回合形状纯谓词唯一正本（turn/start 多于 turn/end = 仍开着）：run 观测面与 run-driver 在飞守卫共用；零依赖，故无 tsx 的驱动壳也能 import |
| lib/channel/rebuild-guard.ts | run-driver、rebuild-guard.test | host 漂移自愈前的在飞守卫：近窗会话里"开回合 + 5 分钟内写过"= 阻碍；停着的开回合（HITL 挂着）不阻碍（重启不终局化，BUG-009）；读不出且刚写过 = 保守阻碍 |
| lib/gates/run-source-node.ts | run-context-node.spec、run-gate-cli、schema-scan | node:fs 的 RunSource 适配器：list/read/version；ENOENT → missing，其余 → unreadable；行窗口与 eof 语义对齐 vendor workspaceFiles |
| lib/shared/env.ts | cdp-ask.entry、clean-room、gates.e2e、mutation.e2e、client-hitl.entry、client-load.entry、cli-exit.e2e、cockpit-locale.entry、critic-calibration-probe、defaults-probe、discipline-probe、doctor.e2e、entry-chain-probe、env-credentials.spec、exploratory-session、l4-lite.e2e、lifecycle.entry、mcp-contract.entry、mcp-sdk-e2e-probe、method-library-probe、pack.e2e、plan-card-stats、preset.e2e、producer-fidelity-probe、product-boot.entry、provider-error-stats、record-role-fixture、release.entry、rerun-triage-probe、run-accept.e2e、run-e2e、session-replay、snapshot-replay.entry、snapshot-replay-halt.e2e、snapshot-release-verdict.e2e、team-preflight.e2e、wave-execution-probe、workspace-isolation.entry | 子进程环境清洗（scrubbedEnv/withModelKey）+ home 前置两档（requireDevHome 拒日用 home / requireEnvHome 只要求 DSH_HOME 在场、不判开发 home）+ 真模型档前置（requireCredentials/credentialsPresent——凭据卫生） |
| lib/harness/playwright.ts | browser-cache.spec、client-hitl.entry、client-load.entry、cockpit-locale.entry、exploratory-session、hitl-answer、install-browser、product-boot.entry、session-replay、snapshot-replay.entry | Playwright 启停支撑 + `playwrightPackageDirs`（安装脚本与 import 同源）+ `attachConsoleTripwire`（支持 opt-in 审计白名单与 `isExpectedNonGitChanges404`）+ `pinBrowserClock` |
| lib/harness/scripted-messages-mock.ts | mcp-contract.entry | 零外部依赖脚本化 Anthropic Messages SSE Mock（监听 `127.0.0.1:0`，支持多步异构 `tool_use` 序列与入站请求记录，供无头 SDK/MCP keyless 端到端测试） |
| lib/harness/source-identity.ts | baseline-preflight.test、client-load.entry | 证据源身份纯核（`commit` / `dirty`，git runner 注入）；`client-load-latest.json` 与失败 meta 据此把浏览器证据锚定到具体提交 |
| lib/harness/browser-tripwire.ts | browser-tripwire.spec、playwright、product-boot.entry、cockpit-locale.entry、snapshot-replay.entry、client-hitl.entry | DSH 0.3.0 浏览器四重控制台绊线（`web boot: warning`/`connection lost`/`gap repair`/`discontinuous`）、可审计 `ignoreConsoleError`/`ignoredConsoleErrors` 记账（`isExpectedNonGitChanges404`）、HTTP 失败账（`createHttpFailureWatch` / `isBenignBrowserHttpNoise`）与固定日历 `Date` 代理纯核 |
| lib/harness/settings-leak.ts | settings-leak.test、cockpit-locale.entry | cockpit-locale S30 的消费级设置泄漏判据（`settingsLeakHits`）：只认独立 `Shortcuts` 标签行，不再用裸 `/Shortcuts/i` 误伤「Interaction and shortcuts」分组（BUG-1237） |
| lib/harness/exploratory-overlay.ts | exploratory-overlay.spec、exploratory-session | 探索测试专用 overlay 组装器（`buildExploratoryOverlay`：`allowMutableLocale` 剥离顶层 locale、`inspector` 追加三合一观测栈并与 `boot-run-body.sh` 双向对账）与 `runExploratoryLifecycle` 异常安全 `finally` 清理纯核 |
| lib/harness/exploratory-session.ts | client-load.entry、（探索脚本） | `withExploratorySession` 真浏览器探索会话一键壳（收口 seed materialize / overlay / bootWeb / Chromium / tripwire / WS harness / 关弹窗 / `setLocale` / `setTheme` / `openSession` / `finally` 资源释放；SMOKE_ONLY） |
| lib/harness/browser-cache.ts | playwright、browser-cache.spec | 浏览器缓存目录判据（macOS/Linux/Windows 三态 + `PLAYWRIGHT_BROWSERS_PATH` 覆盖） |
| lib/harness/baseline-preflight.ts | baseline-preflight.test、preset.e2e | 四底线可跑性预检（①静态 / ②真挂载 / ③真浏览器 / ④干净室安装）：逐条给「能不能跑 + 缺什么 + 用哪条命令补」，纯只读不启服务；`bootstrap.sh --check`（shell 调用 CLI，非 import）打印全表，preset.e2e 的 keyless 档拿 ② 行当前置（缺件 exit 2 不是断言红） |
| lib/harness/host-health.ts | client-load.entry、host-health.spec | 真浏览器冒烟的主机健康判据（freeMB / load-per-CPU）：预检与失败归因都把环境红归为 NOT-RUN（exit 2），不伪装产品红 |
| lib/shared/cdp-driver.ts | cdp-probe、scene-capture | 裸 CDP 驱动 |
| lib/analyze/session-replay.ts | session-replay、session-replay.spec | 历史会话定位/元信息/判读整形纯函数（跨组枚举、id 优先、标题歧义如实报候选；会话→工作区靠首事件 cwd） |
| lib/analyze/scene-pack.ts | scene-capture、scene-pack.spec | 场景包读取/列示与 `--export-zip`（DSH `session/list` + `/api/session.export`）纯核（五件套概要如实——缺件与坏 meta 不静默；mtime 降序） |
| lib/channel/inject-reconcile.ts | cdp-probe、inject-reconcile.spec、resume-kickoff | 注入消息「落盘对账」判据（BUG-021 正修：日志里出现本条 user/message 才算送达；时间下界防同文假阳） |
| lib/probes/probe-send-target.ts | cdp-ask.entry、cdp-probe、probe-send-target.spec | 提交按钮判定纯函数（BUG-021 正修：send 家族六标签状态机 + **stop 家族拒点** + composer 邻近窗；页面只读 DOM 与执行点击） |
| lib/shared/final-version.ts | final-version.spec、node-gate-delivery-gate、node-gate-reader-gate、node-gate-run-gates、node-gate-session-gates、protocol-audit、run-accept、run-dashboard-core、run-receipt、schema-scan-core、verdict-audit | 终稿版本文件名的唯一判据（纯判据从 pack `src/lib/final-target.ts` 取；目录扫描 = final/ 与 readable-vN、bundle 终稿文本回退 `finalTextFromBundle`）；旧 vN 正则的机械漂移锁 = `tests/run/gates/final-version.spec.ts` |
| lib/shared/probe-status-tab.ts | cdp-probe、probe-status-tab.spec、session-replay | 右栏「研究状态」页签判定纯函数：胶囊按**标题 span 逐字**匹配（拒绝描述串入 / 近似标题）、页签体只认 `[data-sidebar-right-tab]`（不拿会话正文当观察面） |
| lib/shared/probe-index.ts | f-repo、probes/_index.ts、probe-index.spec、smoke-contract.test | 探针索引纯函数（递归扫描 `probes/`、解析头注六字段、按域分组渲染；门禁 probe-registry 消费同一渲染；索引不复制判据/不证明长文） |
| lib/channel/run-channel.ts | run-driver、run-driver-contract.spec | run 通道驱动判据纯函数：web.log → 当前 GUI URL（取最后一条横幅）、浏览器面 verdict → 呈交判决（GREEN / RED / NOT-RUN）；BUG-435 热载就绪判据：首页 HTML → boot graph、镜像 stat → 期望 rev（vendor artifactRevision 同公式）、graph rev 比对 |
| lib/channel/mirror-sync.ts | mirror-sync.spec、run-driver | 漂移恢复快路径分类判据（BUG-435）：exports["./client"] → client 产物身份；漂移集分 client/doc/host 三桶（未知默认 host，fail-safe）；CLI 供 boot-run-body.sh sync_mirror 消费（host 桶非空 = exit 1 拒绝就地同步） |
| lib/channel/resume-kickoff.ts | resume-kickoff.spec、run-kickoff | 续跑注入的决策与写盘时序（BUG-505）：活等待（timeout:-1）在发送前拒绝且 bundle 零改动；§Decisions 记账只在会话日志对账到本条 user/message 之后落 |
| lib/channel/ask-drive.ts | ask-drive.spec、hitl-answer、resume-kickoff、run-e2e | 代答读窗与谓词 |
| lib/shared/workspace-root.ts | bundle-sessions、hitl-answer、plan-card-stats、provider-error-stats、run-gate-cli、run-trajectory、runtime-clean、schema-scan、session-events、session-log、watch-run、workspace-root.spec | dev 工作区根解析（flag → DSH_RUN_WORKSPACE → 仓内默认）+ vendor 同形 `projectKey(cwd)` 会话组（D38 C1：替代数据根/组名各写一份；legacy substring 兜底） |
| lib/shared/web-ui-nav.ts | cdp-probe、client-hitl.entry、client-load.entry、cockpit-locale.entry、exploratory-session、hitl-answer、library-fold.spec、session-replay、snapshot-replay.entry、web-ui-nav-bilingual.test、web-ui-nav.spec | 观察面侧栏会话定位**唯一正本**（2026-10-21 收拢，六处私有版退役）：data-row-key 主锚（session:\<id\>/workspace: 行键）+ 折叠组展开（expandGroup，data-row-key 主 + 类名兜底）+「Show N more」逐层 + 搜索兜底（结果无行键→按文本点）；类名扫描降级为兜底——两套选择器各有实红教训，裁决依据 = 模块头注；零依赖 page 鸭子类型；CDP 边界 = 纯常量 SHOW_MORE_SESSIONS_PATTERN / PREVIEW_NOTICE_PROBE_JS 供 cdp-probe evaluate 字符串消费（后者 = 首屏 Preview Notice 遮罩的探测与关闭，keyless 钉 = web-ui-nav.spec）；真浏览器证据归消费方冒烟档（client-load.entry） |
| lib/analyze/unconsumed-evidence.ts | unconsumed-evidence、unconsumed-evidence.spec | B1 机械基座：evidence/ 未进 findings.md 的差集投影（critic 差集出题的操作侧对账；CLI 壳 = probes/analyze/unconsumed-evidence） |
| lib/gates/acceptance-check.ts | acceptance-check、acceptance-check.spec、bundle-scale-cross-check.spec | 收活判据机械求值：PASS/FAIL/UNVERIFIED 三态（DeerFlow acceptance_criteria keyless 移植，判不了永不静默放行；CLI 壳 = checks/run-gates/acceptance-check） |
| lib/gates/bundle-path.ts | evidence-audit-core、provenance、acceptance-check、verdict-audit、provenance.spec | bundle 内相对路径 containment 正本：resolve 词法 + realpath 都在根内（BUG-867） |
| lib/shared/hitl-provenance.ts | ask-drive.spec、client-hitl.entry、hitl-answer、hitl-provenance.spec、node-gate-witness.spec、resume-kickoff | 代答 provenance 写盘（BUG-014 正修——代理模拟显式记账；BUG-017 题面富集） |
| lib/shared/local-date.ts | backlog-gc、export-dist、hitl-answer、local-date.spec、local-date-usage.test、resume-kickoff、runtime-clean、schema-scan-core、schema-scan.spec | 人读日期行本地口径（与 bash date 同源；BUG-017 / BUG-416 正修——UTC slice 凌晨窗口差一天；守卫 = local-date-usage.test 扫 tools/checks 的 UTC 切片） |
| lib/gates/bundle-date-sanity.ts | bundle-date-sanity.spec、run-accept | run bundle 未来日期检查（操作侧验收前哨——r1-license 29 处未来日期事故的机械面；消费语境 = run-accept 行） |
| lib/harness/vendor-artifacts.ts | baseline-preflight、cdp-ask.entry、client-hitl.entry、client-load.entry、cockpit-locale.entry、defaults-probe、discipline-probe、entry-chain-probe、exploratory-session、l4-lite.e2e、lifecycle.entry、loader-smoke.support、mcp-contract.entry、mcp-sdk-e2e-probe、method-library-probe、preset.e2e、producer-fidelity-probe、product-boot.entry、release.entry、session-replay、snapshot-replay.entry、team-preflight.e2e、vendor-artifacts.spec、wave-execution-probe、workspace-isolation.entry | vendor 构建产物自检 + 两个前置 helper（`requireVendorBin` 机制基线不在位 / `requireVendorArtifacts` boot 前产物自检，均 exit 2 = 未跑语义） |
| lib/repo/note-tree.ts | c-notes、note-tree.test | Agent Note 树结构唯一正本（对齐 vendor `scripts/agent-note-tree.ts`）：生命周期闭集 + class 六类闭集 + 深度恰三层 + 文件名语法 + INDEX 禁令；闭集只此一份，三处门禁共用同一 walker |
| lib/repo/note-owner.ts | c-notes、note-owner.test | Agent Note 承接边纯判据：implemented 双向承接边（出链或现行面入链）+ rejected 活 `docs/` 强制入链（防否决件沦为隐身孤岛） |
| lib/repo/backlog-liveness.ts | backlog-liveness.test、f-repo、staged-change-pairing | 问题卡、缺陷、调研、方法与归档索引的结构合同；被 verify 入口与 keyless 回归消费 |
| lib/repo/backlog-archive-ledger.ts | a-docs、asset-ledger、backlog-archive-ledger.test、backlog-gc、backlog-gc-core、backlog-gc-core.test、backlog-history、backlog-liveness、escape-ledger、escape-ledger.test、f-repo、gates-cases、note-owner、staged-change-pairing、staged-change-pairing.test | `_backlog/_archived/ledger.json` L1 瘦身冷账本校验、BUG 号区间/查询解析与冷反引号指针校验（含 `loadBacklogLedger` 读盘入口） |
| lib/repo/backlog-gc-core.ts | backlog-gc-core.test、backlog-gc | 热窗归档淘汰、CLI 严格参数解析、Fail-Closed 入链保护、溯源链接降级、永久守卫归一抽取与指针账本裁剪纯算法 |
| lib/repo/staged-change-pairing.ts | staged-change-pairing.test、f-repo | 暂存区成对变更判据（归档卡↔Note、ui.expected↔lastRewrite、冷账本含 `permanentGuards` 与 `epochs` 的单调棘轮）；纯函数，git 由门禁注入 |
| lib/repo/git-env.ts | context、write-boundary-check、gates.e2e、client-load.entry、json-ratchet-index、type-escape-ratchet | verify 子进程 git 环境两态正本：index 面保留 `GIT_INDEX_FILE`，worktree/子模块面全剥（BUG-793/811） |
| lib/repo/test-placement.ts | f-repo、pack-mirror.test、test-lanes.test、test-owner-mirror.test、test-placement.test | tests 落点闭集：全集 − 已知子集 = 空（未知子树/深度/平铺根 = 红；BUG-191/200） |
| lib/repo/pack-surface.ts | b-pack-surface、gate-core-four-state.test | pack surface 四方同步与 Host 引擎护栏纯判据核（`string \| null` 全输入 fail-loud） |
| lib/repo/root-layout.ts | f-repo、gate-core-four-state.test、root-layout.test | 根目录顶层白名单判据：`git ls-files` 顶层 ↔ 登记簿双向对账 + 批准证据（kind / role / approved / 点名该路径的 Note）+ worktree untracked 非忽略 scratch 根面（2026-12-27 扩展） |
| lib/repo/doc-prose-paths.ts | doc-prose-paths.test | 散文路径枚举薄壳（枚举正本 = doc-surface；BUG-204 的 API 不动） |
| lib/repo/doc-surface.ts | a-docs、f-repo、doc-prose-paths、note-paths、doc-surface-shapes.test | live 文档可读面的唯一枚举器：形态台账（SHAPES / COMMAND_FORMS）↔ 订单案例对账、命令归一（env 前缀 / `./` / 包装器 / `&&` / heredoc / 缩进 / YAML 折叠块）、退役根判据 |
| lib/repo/note-paths.ts | a-docs、backlog-gc、f-repo、note-paths.test | Agent Note 现在时段路径合同判据：节过滤器（历史证据节不读）+ 两条原理性放行（历史节 / 负知识句宾语）+ 盘面 ∪ 搬家簿解析；live 文档与 notes 共用 `pathExistsForDoc` 一个解析器 |
| lib/repo/doc-counts.ts | a-docs、doc-counts.test | 资产计数名词闭集（count-free 判据面正本）+ 硬计数 token 抽取 |
| lib/repo/docs-reference.ts | a-docs、b-pack、f-repo、render-docs-reference、docs-reference.test | `docs/reference/*.generated.md` 三份参考物与 `escape-rate-ledger.md` 纯生成/新鲜度判据 + `commands.md` ↔ `package.json` 双向校验 |
| lib/shared/skill-golden.ts | record-skill-golden、skill-golden.test | skill 正文 sha256 清单与漂移判据（快照 B 只比 catalog） |
| lib/channel/start-lock.ts | start-channel、start-lock.test | 启动互斥：原子 mkdir + 每次取得的独有 owner 文件；release 仅删除本代文件并 rmdir，无在线 stale 接管；两个入口由 start-channel 统一持有 |
| lib/channel/profile-guard.ts | run-driver、profile-guard.test | run-driver 的非默认 profile 守卫：默认 profile 放行，其余 fail-loud（显式 `--allow-stale-profile` 才继续） |
| lib/channel/profile-rebuild-decision.ts | profile-rebuild-decision.test | profile 损坏重建放行纯决策（无痕迹=重装；有痕迹未放行=拒；`DSH_RUN_REBUILD=1`=备份→重建→恢复）与 `tools/channel/boot-run-body.sh` 契约检查 |
| lib/gates/findings-core.ts | evidence-audit-core、findings-contract.spec、guards-effect.spec、markdown-metamorphic-oracle.spec、node-gate-run-gates、protocol-core、review-contract、skill-parser-contract.spec、template-contract.spec、text-encoding-equivalence.spec、topics-contract.spec、topics-parsing.spec、verdict-audit-core | findings gap 四态 / lenses / lens_gaps 差集 / scope_role 闭集 |
| lib/gates/review-contract.ts | node-gate-delivery-gate、review-contract.spec | review 覆盖表（topic × lens）+ CRITICAL 与 readiness 交叉 |
| lib/gates/plan-gate.ts | node-gate-contracts.spec、node-gate-core、plan-gate.spec、skill-parser-contract.spec、template-contract.spec、text-encoding-equivalence.spec | plan 图硬结构（环/悬空/重号/自依赖）+ owner/kind/lifecycle/剩余工作/版本快照 |
| lib/harness/role-picker.ts | client-load.entry、role-picker.test | 角色选择器纯判据：四研究角色连续相邻 + Method Editor（D37）；逐角色 C 归场景级 |
| lib/repo/pack-deps.ts | b-pack-deps、package-contract.spec、pack.e2e、pack-deps.test | 发布物依赖闭包 = peers：源码静态 import + 构建产物 require/动态 import()/.d.ts import 正向、死 peer 反向（host-row 显式 allowlist）、DSH-tag peer 范围 = engines.dsh、client inject 闭包 |
| lib/repo/publish-manifest.ts | bundle-composition.vendor.spec、export-dist、pack.e2e、publish-manifest.test | 发布 manifest 收口：剥离 devDependencies/scripts、workspace 协议检查与 `isBrowserBundleFormatFalsePositive` 过滤 |
| lib/harness/clean-room.ts | release.entry、lifecycle.entry、mcp-contract.entry、mcp-sdk-e2e-probe | 干净室安装矩阵：仓外 home / 钉版 dsh / tarball 安装 / 解析祖先 / 版本合同 / 起 web |
| lib/harness/clean-room-policy.ts | clean-room、clean-room-policy.test、lifecycle.entry、release.entry | 干净室纯判据：仓外 home、版本 ∈ engines、profile 解析不落仓根、peer 全集派生 |
| lib/repo/shipped-surface.ts | b-pack、doctor.e2e、export-dist、lifecycle.entry、package-contract.spec、pack.e2e、record-type-closure、runtime-layout.test、shipped-surface.test | 发布面自足判据正本：随包文本零 dev 引用（歧义根只认真实子目录）、README 用户段零开发命令、`files` = `exports.types` 反投影、tarball 顶层/类型集合对账 + 子路径/运行期 JS/新增行单一派生源 |
| lib/repo/redirect-ledger.ts | a-docs、backlog-gc-core、backlog-liveness、note-paths、redirect-ledger.test、staged-change-pairing | 搬家账本链式解析：append-only 后旧条目的 `to` 可再次成为 `from`，解析走到最终落点；环/过深/重复 from fail-loud |
| lib/probes/direct-authorization-boundary.ts | entry-chain-probe、entry-chain-probe.spec | 按授权范围执行、无需重复请批的词面判定；由探针与 keyless 回归消费 |
| lib/harness/replay-workspace.ts | replay-scene、replay-workspace.spec、snapshot-replay.entry | 场景世界树终态比对（vendor `workspace.final` 语义的本仓落地）：`workspace.expected/` 是独立 oracle（`.empty` = 空终态唯一表示），按文件集合 + 相对路径 + 字节数判、symlink 拒绝；声明 `workspaceFinal` 的 case 在隔离 cwd 回放后逐项对账；重写只走 `--update-workspace-expected --why` |
| lib/harness/replay-scene.ts | migrate-replay-fixtures、replay-fixtures.spec、replay-pins.spec、replay-project.spec、replay-request.spec、replay-scene.spec、snapshot-replay.entry | 场景声明消费者：roster/版本/来源形状/路径校验（缺件、串角色、垃圾锚点 fail-loud）+ 场景集发现（`replay/*/snapshot.json` 全集、防空语料、--face 全名定向） |
| lib/shared/replay-project.ts | migrate-replay-fixtures、record-role-fixture、replay-project.spec、replay-request、replay-request.spec、snapshot-replay.entry | fixture 投影（归一化**不动点**，规则正本 = vendor session-snapshot）：剥正文 `seq`/`time` 包络、header 身份令牌化、位置根精确串替换、time-context 结构令牌；写入侧与比对侧共用，投影幂等（守卫 = replay-project.spec） |
| lib/shared/replay-pins.ts | migrate-replay-fixtures、record-role-fixture、replay-fixtures.spec、replay-pins.spec、replay-request.spec、replay-scene、snapshot-replay.entry | 请求面 pin 的形态正本：`{{tools}}`/`{{system}}` 令牌 + 可读侧车（`tool-schemas.expected.json` / `system-prompt.expected.txt`，0.3.0 起 system 可多块、块间 `<!-- system/message block N -->` 标记）的抽取、序列化、解析与还原；还原侧把「令牌无 pin / 声明了没人用」都判红（比对面不许静默变小） |
| lib/shared/replay-request.ts | producer-fidelity-probe、record-role-fixture、replay-request.spec、snapshot-replay.entry | 组装请求面逐条比较：persona、header 全序列、四处 user/message 注入——两侧进入前都已是投影态（shared/replay-project），比对恒等、零正则；另含 A·spine 回环脊柱比对（`loopSpine`/`compareLoopSpine`）与回合落定 / 脚本位全消费判据 |
| lib/harness/snapshot-mode.ts | snapshot-readonly.test、snapshot-replay.entry | 快照 smoke 模式判据：只读/刷新互斥、`DSH_SNAPSHOT` 只认 replay、刷新必须 `--why` |
| lib/repo/smoke-lane.ts | run-lane、smoke-lane.test、cli-exit-contract.test | smoke 车道选择：lane/tier 过滤、support 不进车道、默认 ci∪nightly + `--all`；无匹配消息带修正入口 |
| lib/test-infra/test-index.ts | render-test-index、test-index.test、test-owner-mirror.test、pack-mirror.test、test-surface.test | 测试 ↔ 源码 owner 索引生成：模块 → owner → 直接 import 的测试（生成物 = tests/INDEX.generated.md；生成器 = tools/record/render-test-index.ts） |
| lib/shared/profile-health.ts | profile-health.spec、record-role-fixture、snapshot-replay.entry、team-preflight.e2e | dev profile 版本与镜像新鲜度预检：团队层版本 == 运行时 dsh 版本且安装副本关键文件与包源一致；缺席/落后/陈旧 → 明确 exit 2 + 重建指令（BUG-066/080） |
| lib/shared/startup-hint.ts | startup-hint.spec、web-banner | boot 失败归因：识别日志里的 incompatible/exemption，指出 profile 未随 pin 重钉（BUG-066） |
| lib/harness/client-load-select.ts | client-load-reference.support、client-load-select.spec | client-load 绑定会话选择（只认 lead 根；防富 coach 会话假红，BUG-142） |
| lib/harness/port-reclaim-policy.ts | port-reclaim、probe-port-policy.test、port-reclaim.spec | 端口 listener 身份纯判据与行为探针退避/整组收割纯编排（含沙箱 `ps EPERM` 时基于 `lsof` 强 DSH 句柄 + 监听端口回退核验；遇占口回落临时端口；无子进程依赖，BUG-104/113/136） |
| lib/harness/run-lock.ts | client-load.entry、release.entry、run-lock.spec、snapshot-replay.entry | 冒烟脚本进程级运行锁：存活拒跑、陈旧锁接管、释放（共享 DSH_HOME 的脚本互斥） |
| lib/harness/replay-network-offline.cjs | snapshot-replay.entry | 回放 A 层离线闸 preload：非 loopback DNS(lookup/resolve*)/connect 立即失败；只作用于 dsh 主进程（BUG-064/067） |
| lib/harness/replay-network-offline-policy.cjs | replay-network-offline.spec | 离线闸纯判据（isLoopback/isDshMain；无 node:net 依赖，测试可直引） |
| lib/harness/replay-network-offline-policy.d.cts | replay-network-offline.spec | `.cjs` 判据核的类型声明（tests 面关闭 allowJs 后，严格面消费 `.cjs` 的精确签名） |
| lib/harness/port-reclaim.ts | client-load.entry、cockpit-locale.entry、critic-calibration-probe、defaults-probe、demo-showcase、discipline-probe、entry-chain-probe、exploratory-session、method-library-probe、preset.e2e、producer-fidelity-probe、product-boot.entry、release.entry、rerun-triage-probe、wave-execution-probe、workspace-isolation.entry、snapshot-replay.entry、run-e2e | 端口收割执行器与探针端口准备/整组清理（按端口杀 + `ps EPERM` 时回退 `lsof` 句柄校验 + 三轮验证释放 + 占口回落空闲端口，BUG-136） |
| lib/harness/process-group.ts | process-tree、replay-lifecycle.spec、run-lock.spec、snapshot-lifecycle.e2e、snapshot-replay.entry、snapshot-replay-halt.e2e | 给 detached 子进程组发有界 SIGTERM → SIGKILL，等待 `kill(-pid, 0)` 报 ESRCH 才确认静默；EPERM 不当作已退出。另提供纯进程树归属判断，供 spec 直引。 |
| lib/harness/process-tree.ts | client-load.entry、release.entry、snapshot-replay.entry | 读取当前进程父子表（确认 listener 属于本场子进程树）与进程启动时刻（run-lock pid 复用探针）；ps 不可用时返回未知/null。 |
| lib/harness/replay-lifecycle.ts | replay-lifecycle.spec、snapshot-replay.entry | 快照回放子进程所有权：中断或清理未确认后拒绝新场景，清理串行，只释放被停句柄。 |
| lib/harness/e2e-sandbox.ts | cdp-ask.entry、client-hitl.entry、critic-calibration-probe、defaults-probe、discipline-probe、e2e-sandbox.test、entry-chain-probe、l4-lite.e2e、mcp-contract.entry、mcp-sdk-e2e-probe、method-library-probe、preset.e2e、producer-fidelity-probe、record-role-fixture、rerun-triage-probe、team-preflight.e2e、wave-execution-probe | 端到端/真模型验证隔离沙箱：`runtime/smoke-workspace/e2e-<label>-<pid>-<time>/{home,workspace}`（dev home 只读 seed 凭据/profile；exit 0 自清，失败/`--keep`/`E2E_SANDBOX_KEEP=1` 留现场，owner.json 供审计） |
| lib/channel/session-lock-scan.ts | check-session-locks、live-incident、live-incident-core、live-incident-core.spec、session-lock-probe、session-lock-scan.spec | 隔离 `DSH_HOME/sessions` `session.lock` 活 FD 持锁解析、端口关联、三态判别与 fail-loud 撞锁格式化纯核（绝不按文件存在判占，零子进程） |
| lib/harness/session-lock-probe.ts | check-session-locks、live-incident、runtime-clean | `session.lock` 活持锁与 TCP LISTEN 扫描薄执行器（调用 `lsof`，消费 `session-lock-scan`） |
| lib/channel/dev-blackbox.ts | dev-blackbox.spec、index、live-incident、live-incident-core、web-harness | dev-only 黑匣子事件脱敏、归一化、有界环形缓冲、按体积单备轮转 jsonl 与耐损尾读纯核（零子进程/网络） |
| lib/analyze/live-incident-core.ts | live-incident、live-incident-core.spec、web-harness | 一键活态现场诊断聚合与渲染纯核：`resolveIncidentScope`（仅 `--home` 独立作用域防串台）、控制面与幽灵监听对照、`session.lock` 持锁、黑匣子快照、活跃会话尾部、`web.log` / `startup-*.log` 脱敏摘要、`pluginInventory/list` 汇总与顶层确定性 `summarizeLiveIncident`；CLI 壳 = probes/analyze/live-incident |
| lib/shared/path-hygiene.ts | node-gate-session-gates、path-hygiene、path-hygiene.spec、release.entry、run-accept、run-receipt、schema-scan-core | 本机 home 路径纯文本检测（Unix/macOS/Windows 前缀；行号；豁免 evidence 原文摘录块）+ `portableBundlePath`（bundle 内绝对路径 → `drt_<slug>/…` 可移植标签；bundle 外 → null） |
| lib/shared/secret-scan.ts | run-accept、secret-scan、secret-scan.spec | 高置信凭据形态检测（sk-/ghp_/AKIA/PRIVATE KEY/Bearer）；只报 path/line/kind，不回显原文 |
| lib/test-infra/selftest-library.ts | library-fold.spec | 「研究配置」面板/library-fold 自测例库单一正本：12 形态条目（四字段/部分/空值/旧格式/混居/重名/空条目/杂项行/续行/缩进），两处共用防形态漂移 |
| lib/test-infra/method-presets.ts | library-fold.spec、method-index.spec、method-presets-contract.spec、method-presets.spec | research-brief skill「方法预设」表的唯一解析入口（表头/行列数/防空集 fail-loud）——内置名单不再各写一份手写副本 |
| lib/test-infra/keyless-imports.ts | asset-ledger、boot-timer.test、test-index、test-index.test、test-owner-mirror.test、pack-mirror.test、client-surface.test、layering.test、smoke-imports.test、test-lanes.test、test-surface.test | 只读 import 检查（解析器 = typescript 纯函数；company keyless-imports@59551f2 移植）——调用表达式解析 + 本地 import 闭包图 |
| lib/test-infra/e2e-sandbox-isolation.ts | e2e-sandbox-isolation.test | E2E 产物隔离静态守卫：扫描 `checks/smoke`、`probes`、`tools/record` 中 `session/create` 调用，必须走 e2e-sandbox 或登记允许清单（两份自带隔离入口在白名单） |
| lib/harness/gates-cases.ts | gates.e2e、verify-gates.test、doc-surface-shapes.test、d-vendor | 门禁自测的注入案例表（纯 fs mutate；git add 由驱动壳统一执行）与 pin-agreement 排除面正本 |
| lib/harness/gates-cli.ts | gates.e2e、gates-cli.spec | gates.e2e 的 flag/数值输入归一（--case/--jobs 两形状，空值/未知参数 exit 2）与有界并发（BUG-195/203） |
| lib/repo/fix-evidence.ts | backlog-gc-core、backlog-liveness、fix-evidence.test、markdown-metamorphic-oracle.spec、staged-change-pairing | bug 修复卡实证合同：改动/红证/绿证 + 可重放红证/测试资产；活跃 修复落地 与归档共用 |
| lib/test-infra/workspace-parsers.ts | ci-routing.test、ci-workflow、citation-linkify.spec、critic-calibration-probe、exploratory-overlay.spec、markdown-mask-conformance.spec、markdown-mask-diff.spec、note-scan.test、plan-mdast.spec、record-ci-oracle、replay-fixtures.spec、skill-parser-contract.spec、text-fold.spec、verdict-conformance.spec、workspace-parsers.test | 锁定在 `node_modules/.pnpm` 内的外部纯函数解析器加载器（`yaml@2` + `mdast-util-from-markdown@2`；防向上穿透宿主机目录） |
| lib/repo/note-scan.ts | c-notes、note-owner、note-scan.test、markdown-mask-conformance.spec | notes 门禁的 Markdown 块级扫描：复用 `src/lib/markdown-mask.ts` 单一正本，与 `mdast` 直接在测试进程内逐行对账（BUG-169/175/178/179/183/185） |
| lib/test-infra/asset-ledger.ts | asset-ledger.test、guard-ledger.test、record-asset-ledger | 测试资产组合账生成器：lane/class/cost/uniqueClaim/oracleType/sunset（AST 自动推导 oracleType，禁手写 OVERRIDES）；与盘上测试和守卫账双向对账 |
| lib/test-infra/mutation-core.ts | mutation-core.test、mutation.e2e | 零 Stryker 确定性策展变异目录与唯一命中校验核（40 个非等价变异体，支持 `--file`/`--id` 定向） |
| lib/test-infra/ci-workflow.ts | ci-jobs.test、ci-routing.test、ci-workflow-oracle.test、ci-workflow.test、model-workflow.test、record-ci-oracle、smoke-registry.test | GitHub Actions 执行面与写入侧规范门：`yaml@2` 解析 `on:`/`jobs:`/`needs` + `bash -eo pipefail` 执行面 + `ciWorkflowRunProblems`（BUG-172/184/187/190） |
| lib/test-infra/smoke-assets.ts | smoke-assets.test、smoke-registry.test、smoke-oracle-surface.test、smoke-cost-budget.test | `checks/smoke` 顶层分类（普通文件/目录/symlink/其它）与扁平合同违规项；symlink 不再静默消失（BUG-176） |
| lib/shared/artifact-freshness.ts | artifact-freshness.test、lifecycle.entry、export-dist、release-check、e-workspace、probe-runs | `_dist` 产物 mtime 不早于 pack 源/构建（src/lib/presets/content/core.patch/locale-*/package）；旧 tarball → exit 2（BUG-174） |
| lib/shared/overlay-freshness.ts | overlay-freshness.test、render-overlay、e-workspace、critic-calibration-probe、defaults-probe、discipline-probe、method-library-probe、producer-fidelity-probe、rerun-triage-probe、wave-execution-probe | 源码域 `research.overlay.yml` 纯 fs 渲染与新鲜度校验核（零子进程，供门禁与 6 支 pack 探针 preflight 共用） |
| lib/harness/run-accept-fixture.ts | run-accept.e2e、run-accept-fixture.spec | claim 夹具的 review/readiness 文本（D51 同源：有声明 = declaration/PASS，缺声明 = missing/红） |
| lib/gates/run-accept-args.ts | run-accept、node-gate-delivery.spec | run-accept 纯参数前置判据：未知旗标、`--sessions` 缺值、`--repair --no-write` 互斥（BUG-1216/1217；不 spawn） |
| lib/gates/run-gate-cli.ts | evidence-audit、node-gate、silent-zone-audit | run-gate 三壳共用前置：`resolveRunGateTarget`（`--sessions` 解析 → DSH_HOME dev-home 判定 → `--latest` 枚举 → bundle 定位，失败 exit 2）+ `createSessionLogReader`（zstd 日志 reader，失败契约 `skip`/`empty` 按壳参数化）；gate 名与用法行由调用方传入，文案逐字保形 |
| lib/gates/node-gate-core.ts | bundle-scale-cross-check.spec、node-gate、node-gate-delivery.spec、node-gate-leads.spec、node-gate-session.spec | bundle 判据聚合；唯一导出 = `gateBundle`，领域门直接 import 各自模块 |
| lib/gates/silent-zone-core.ts | bundle-scale-cross-check.spec、silent-zone-audit、silent-zone-core.spec | 静默区播报判据核（BUG-491）：静默区边界（HITL1/计划卡 → HITL2）、可见文本谓词、真人消息豁免基准（区内 + 非 `[guard:` 注入 + 整回合）、契约日断代；判型/绑定复用 pack `askKindOf`、`plan-card.ts`、`scanWitnessLogs`，不另立第二套语义 |
| lib/shared/node-gate-contracts.ts | hitl-answer、ask-drive.spec、node-gate-contracts.spec、node-gate-delivery-gate、node-gate-delivery.spec、node-gate-reader-gate、node-gate-run-gates、node-gate-session-gates、plan-gate、readiness-declaration.spec、review-readiness.spec、verdict-audit、verdict-audit-core、verdict-conformance.spec | 交付日期合同（含 findings/topics/plan 三门 2026-11-18 纪元）、readiness 与 decisions 行解析 |
| lib/shared/node-gate-session-gates.ts | ask-drive.spec、bundle-sessions、node-gate-core、node-gate-delivery-gate、node-gate-witness.spec、node-gate-delivery.spec、node-gate-session.spec、run-accept 、silent-zone-core 、silent-zone-core.spec | HITL、present 与 §Decisions 会话门 |
| lib/gates/node-gate-run-gates.ts | node-gate-contracts.spec、node-gate-core、node-gate-leads.spec、node-gate-session.spec、findings-contract.spec、text-encoding-equivalence.spec | leads、版本与标题退化门 |
| lib/gates/node-gate-delivery-gate.ts | node-gate-core、node-gate-delivery.spec、readiness-declaration.spec、run-receipt.spec | 门A 交付完整性判据 |
| lib/gates/node-gate-reader-gate.ts | node-gate-core、node-gate-reader.spec、research-tools.spec | 门C 读者版合同：同版/六节/长度/无来源路径；数字子集只 WARN；旧场/quick_factual 豁免 |
| lib/gates/schema-scan-core.ts | markdown-metamorphic-oracle.spec、node-gate-contracts、node-gate-contracts.spec、node-gate-core、node-gate-delivery-gate、node-gate-reader-gate、node-gate-run-gates、node-gate-session-gates、protocol-audit、run-accept、run-bundle-charter.spec、run-receipt.spec、schema-scan、schema-scan.spec、silent-zone-core、verdict-audit | 节点 I/O 契约在场级断言判据核（交付日/研究类型/条件件豁免/断代定红——从 run-gates 下沉修 lib→入口层反向依赖） |
| lib/analyze/run-dashboard-core.ts | evaluation-contract.test、run-dashboard、run-dashboard-html、run-dashboard.spec | M2 run 观察面解析/场景/模型纯管线（全 fail-soft；HTML 渲染 = run-dashboard-html，CLI/watch/写盘归壳） |
| lib/analyze/run-dashboard-html.ts | run-dashboard、run-dashboard.spec | M2 run 观察面 HTML 渲染薄壳（纯字符串拼接；矩阵/统计来自 core，不读盘） |
| lib/gates/evidence-audit-core.ts | agent-eval.spec、evidence-audit、evidence-audit.spec、producer-fidelity、provenance.spec、skill-parser-contract.spec、template-contract.spec、text-encoding-equivalence.spec | 证据溯源审计判据核心（readLog 注入同上） |
| lib/gates/verdict-audit-core.ts | bundle-scale-cross-check.spec、cross-surface-matrices.spec、prevention-negative-corpus.spec、research-tools.spec、verdict-audit、run-accept、verdict-audit.spec、verdict-audit-fixture.spec、skill-parser-contract.spec、text-encoding-equivalence.spec | claim 级裁决判据核心：claims/verdicts 形状与键集、覆盖（critical 全有结论性裁决）、raw 原文重解析（raw 带 ```json 围栏时只剥一层解析，原文比对不放宽）、逐字一致（跨轮单调）、child preset/depth/只读；`parseSessionFacts` = 真实 v4 日志线形 → 会话事实（CLI 只做定位/解压），readiness 读法复用 node-gate 同源 |
| lib/gates/provenance.ts | evidence-audit-core、provenance.spec | 离线来源证明：kind/URL/路径 + sha256 + 时间 + 通道 + 切片；local-file 哈希核对 |
| lib/analyze/run-inventory-core.ts | run-inventory、run-inventory.spec | 只读保留期折算（逐场文件数/字节/最老；合计；1024 进制格式化） |
| lib/channel/runtime-clean-core.ts | runtime-clean、runtime-clean.spec、runtime-layout.test | 运行区布局闭集与清理/审计纯判据：四桶契约 + 白名单容器/缓存/滚动/实验根 + 子树最新 mtime 保留期；在飞锁/symlink/未知名/穿越 fail-closed |
| lib/shared/run-receipt.ts | node-gate-delivery-gate、prevention-negative-corpus.spec、run-accept、run-bundle-charter.spec、run-receipt.spec、text-encoding-equivalence.spec | 交付回执（delivered/manifest/acceptance）纯生成与校验：present 取最新版本化、语料根写可复算标签、final/audit/reader 哈希复算（门A/门C 消费） |
| lib/repo/wide-suppress.ts | f-repo、wide-suppress.test | 词法注释级宽抑制检查核（跳过字符串/模板/正则字面量；拦截 `eslint-disable`/`oxlint-disable` 块抑制、`@ts-nocheck`/`@ts-ignore` 与无规则行内抑制） |
| lib/repo/lint-rule-fingerprint.ts | b-pack-lint、gate-core-four-state.test、lint-rule-fingerprint.test | `.oxlintrc.json` 规则集指纹核（规范化 sha256：`plugins`/`categories`/`options.typeAware`/`ignorePatterns`/全部规则含显式 `off` 均入指纹）+ 规模画像；门禁入口防篡改的唯一判据 |
| lib/test-infra/run-silent-core.ts | run-silent、run-silent-core.test | Vitest 输出解析与防空跑判据（兼容 node:test TAP/Spec 历史格式）：`executed_tests > 0`、`fail/cancelled == 0`、`skipped/todo == 0`，剔除零命中空文件包装 |
| lib/test-infra/worker-budget.ts | b-pack-lint、gates.e2e、mutation.e2e、run-lane、run-lint、run-silent、src-coverage、verify、worker-budget.test | 多仓同机 CPU worker/线程预算（`max(1, min(4, floor(cores / 2)))`，`DR_TEST_WORKERS` / `DR_LINT_THREADS` 覆盖）与 POSIX 单调 `nice 10` 让路（`DR_TEST_NICE=0` 关闭）；根 `vitest.config.ts` 同样消费本模块 |
| lib/harness/change-scope-route.ts | pre-commit-scope、change-scope-route.test | `pre-commit` 暂存改动面路由器：按改动目录选跑 `--only` 门禁与域内快速测试（重型全仓 TS Compiler 与全量类型门留 Push CI） |
| lib/harness/pre-commit-paths.ts | pre-commit-scope、change-scope-route.test | 暂存路径 Git 参数与 NUL 分隔结果解析 |
| lib/harness/json-parse-ratchet.ts | change-scope-route、change-scope-route.test、no-raw-json-parse.test、json-ratchet-index、json-ratchet-index.e2e | JSON.parse 棘轮扫描域、基线与超额检查 |
| lib/harness/json-ratchet-index.ts | — | 预提交读取索引 blob 的 JSON 棘轮入口 |
| lib/harness/viewport-geometry.ts | client-load-audit.support、viewport-geometry.spec | 真浏览器物理几何（水平溢出/右缘裁切/压扁/`elementFromPoint` 遮挡）、活 DOM 选择器命中率与 `@media print`/活 DOM 对比度（`rgb`/`rgba` 与 `color-mix` 序列化 `color(srgb ...)`、不可解析色 fail-loud）纯裁决核 |
| lib/analyze/first-attempt.ts | agent-eval.spec、first-attempt.spec、run-trajectory-core | 穿透 Retry-Masking 的首次尝试成功率核（工件一次成型/URL 首访/Critic r1→终态/aligned timings） |
| lib/probes/eval-stats.ts | agent-eval.spec、eval-compare、eval-stats.spec、probe-runs | 无偏 pass@k / pass^k U-statistic、Wilson 95% CI、Newcombe-Wilson 优效/非劣效判定、版本三元组锁、定分母 M_old 条件 NFR 与摘要对比纯核 |
| lib/probes/collateral-check.ts | defaults-probe、eval-stats.spec、method-library-probe、rerun-triage-probe、wave-execution-probe | 目标外工作区文件附带损伤检查（before/after 哈希 + dsh-workspace-changes 日志对账，`Mb = 0`） |
| lib/probes/judge-calibration.ts | bundle-composition.vendor.spec、critic-calibration-probe、judge-calibration.spec、probe-contracts | Critic 评委混淆矩阵（TPR/TNR/leniency/Youden J）、Agresti-Coull 95% CI、防抵消漂移门禁与 `@deepseek-ai/dsh-llm-pi-ai` 异源路由构造纯核 |
| lib/probes/probe-runs.ts | critic-calibration-probe、defaults-probe、discipline-probe、entry-chain-probe、eval-stats.spec、method-library-probe、probe-contracts、producer-fidelity-probe、rerun-triage-probe、wave-execution-probe | 行为探针多轮采样（`--runs` / `--json`）、`explain-the-number` 噪底/离散度/主因归因与三元组聚合汇总壳 |
| lib/probes/probe-contracts.ts | critic-calibration-probe、defaults-probe、eval-stats.spec、method-library-probe、rerun-triage-probe、wave-execution-probe | 行为探针共用契约常量与纯构建/判分器（禁用工具闭集、rerun v3 夹具与否定排除计数、method-library Q2 判分、eval_set_sha 与无矛盾失败汇总，替代源码正则接线） |
| lib/probes/transcript-audit.ts | critic-calibration-probe、defaults-probe、discipline-probe、entry-chain-probe、method-library-probe、producer-fidelity-probe、rerun-triage-probe、transcript-audit.spec、wave-execution-probe | 行为探针 DSH V4 JSONL 会话日志工具调用核真纯核（零 IO）：必读/必载技能须 `!isError`，禁区路径/越界/禁工具企图即红 |
| lib/probes/producer-fidelity.ts | producer-fidelity-probe、producer-fidelity.spec | 离线冻结夹具 Producer 端（Analyst/Lead）忠实度评测纯核（零网络、零子进程）：8 字段/引文覆盖率/实体边界/零断链/盲审抽检包 |
| lib/harness/write-boundary.ts | d-vendor、write-boundary-check、write-boundary.test | Git `pre-commit` 写边界裁决纯核（禁提交脏 `vendor/dsh/`、`notes/archived/` 冻结历史改动、凭据及 `.claude/` / `CLAUDE.md`） |
| lib/repo/escape-ledger.ts | escape-ledger.test、docs-reference | 带分母月度逃逸率台账校验与 Markdown 渲染纯核 |
| lib/repo/client-domain-graph.ts | client-domain-graph.test | `src/client/` 三层单向域拓扑守卫核（TS AST 抽取静态/动态相对引用，禁兄弟域互调、Layer 0 倒灌与非装配越界） |
| lib/repo/export-jsdoc.ts | export-jsdoc.test | `package.json#exports` 可达公开 API 的 JSDoc 完备性守卫核（入口协调，`restrictedPackages`） |
| lib/repo/export-jsdoc-scan.ts | export-jsdoc、export-jsdoc.test | 公开导出 JSDoc AST 解析与单作用域声明完备性扫描器 |
| lib/repo/language-discipline.ts | language-discipline.test | 全仓 `.mjs`/`.js`/`.cjs`/`.sh` 与无后缀 shebang 脚本的零新增停血线、永久闭集例外核 |
| lib/repo/no-unknown-casts.ts | no-unknown-casts.test、type-escape-ledger | 测试树 `as unknown` / `<unknown>` AST 语法指纹棘轮核（支持 `--prune` 销账） |
| lib/repo/type-escape-ledger.ts | semantic-guardrails.test、type-escape-ledger.test、type-escape-ratchet | 非 seam 类型逃逸的逐 occurrence 账本、元数据校验与只降不升比较核；seamCaps 封顶 |
| lib/repo/client-vocab.ts | b-pack-vocab、client-vocab.test | V7 客户端中文词典禁止词词法扫描核（零外部依赖，跳过注释只扫字符串与模板字面量，与 `client-vocab` 门禁同源） |
| lib/shared/unknown-readers.ts | a-docs、artifact-freshness、ask-drive、b-pack、backlog-archive-ledger、backlog-gc、cdp-ask.entry、channel-cache、channel-start.e2e、ci-workflow、client-load-audit.support、client-load.entry、client-load-resilience.support、d-vendor、defaults-probe、demo-showcase、dev-blackbox、doc-surface、docs-reference、e-workspace、entry-chain-probe、escape-ledger、eval-stats、evidence-audit-core、exploratory-session、export-dist、export-jsdoc、first-attempt、hitl-answer、hitl-provenance、inject-reconcile、judge-calibration、l4-lite.e2e、lifecycle.entry、llm-stream-tee-core、method-library-probe、method-library-tool.e2e、no-unknown-casts、node-gate-session-gates、pack-deps、plan-card、preset.e2e、probe-status-tab、producer-fidelity、producer-fidelity-probe、protocol-audit、protocol-audit-core、protocol-core、provenance、provider-errors、publish-manifest、record-archive-seal、record-ci-oracle、record-role-fixture、record-type-closure、redirect-ledger、release-check、release.entry、replay-pins、replay-project、replay-request、rerun-triage-probe、resume-kickoff、review-contract、root-layout、run-accept、run-accept.e2e、run-dashboard-html、run-driver、run-e2e、run-kickoff、run-receipt、run-trajectory-core、runtime-clean、runtime-clean-core、session-events-core、shipped-surface、silent-zone-core、snapshot-replay.entry、team-preflight.e2e、transcript-audit、type-escape-ledger、type-escape-ratchet、unknown-readers.test、vendor-typert-emit、vendor-artifacts、verdict-audit-core、wave-execution-probe、workspace-parsers | 外部数据边界（JSON / CLI / env / 子进程输出 / RPC 载荷）收窄唯一正本（ts-03 收口）：isRecord / recordOf / objectOf / arrayOf / fieldOf / textOf（Strict / OrNull / String / StringOrEmpty 变体同族）/ stringsOf / numberOf；语义约定见模块头注（数组不算记录、对象显式 JSON 序列化、不可序列化退空串） |
