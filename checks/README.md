# checks/ · judge 面职责索引

> 维护面：**judge**——装裁决入口（`verify/`、`smoke/`、`run-gates/`、`release/`），不装只读投影（→ [`probes/`](../probes/README.md)）与导出/清理（→ [`tools/`](../tools/README.md)）。
> 非面支撑：`lib/`（维护层公共库）、`test/`（车道 runner）、根面配置 JSON。规则与例外正本 = [docs/policy.md](../docs/policy.md)；命令与前置 = [guides/dev-loop.md §2](../docs/guides/dev-loop.md)；子树纪律 = [AGENTS.md](AGENTS.md)；夹具分类 = [tests/fixtures/README.md](../tests/fixtures/README.md)。

## 顶层目录与组级面表

| 路径 | 面 | 职责 |
|---|---|---|
| `verify/` | judge | L0 结构门禁聚合入口（`verify.ts` + `context.ts` + `gates/{a-docs,b-pack*,c-notes,d-vendor,e-workspace,f-repo}.ts`），台账见 [gates-ledger.generated.md](../docs/reference/gates-ledger.generated.md) |
| `smoke/` | judge（`*.support.ts` 非面） | 分级冒烟（`*.e2e.ts` 真进程、`*.entry.ts` 真浏览器/profile/tarball）；频次与预算登记簿 = [smoke/registry.json](smoke/registry.json) |
| `run-gates/` | judge | run bundle 机械门与审计（`node-gate` / `schema-scan` / `evidence-audit` / `verdict-audit` / `protocol-audit` / `silent-zone-audit` / `path-hygiene` / `secret-scan` / `run-accept` / `acceptance-check`） |
| `release/` | judge | 发布前版本/tag/产物一致性裁决（`release-check.ts`） |
| `test/` | 非面（runner） | 测试车道调度器（`run-lane.ts`） |
| `lib/` | 非面（支撑库） | 按消费者域分组的维护层公共库（见下节，不再手抄逐文件消费表） |

## 根面配置与指令件

| 文件 | 消费方与作用 |
|---|---|
| `AGENTS.md` | 子树常设指令（写门禁、范围纪律、命名即车道） |
| `doc-budgets.json` | 常驻文档 UTF-8 字节上限（`doc-budgets` 门禁） |
| `root-layout.json` | 仓根顶层条目白名单（`root-layout` 门禁） |
| `test-path-redirects.json` | 搬家/退役路径重定向簿（仅服务冻结历史层 `md-links` 解析） |
| `type-escape-baseline.json` | `src/` 与 `tests/` 类型逃逸豁免账本（只降不升，`pre-commit` 与 `semantic-guardrails` 消费） |
| `no-unknown-casts-baseline.json` | `tests/**/*.ts{,x}` 的 `as unknown` 词法指纹基线 |
| `waiver-metadata.json` | 存量重定向与 `unknown` 强转的 owner / 到期日 / 审批人元数据 |

## smoke/ 主要入口（全集以 [registry.json](smoke/registry.json) 为正本）

- **L1/L2 与发布安装**：`preset.e2e.ts`、`release.entry.ts`、`lifecycle.entry.ts`、`product-boot.entry.ts`、`doctor.e2e.ts`、`pack.e2e.ts`、`handoff.e2e.ts`、`workspace-isolation.entry.ts`。
- **真浏览器 / 回放 / 工具**：`client-load.entry.ts`、`cockpit-locale.entry.ts`、`snapshot-replay.entry.ts`、`method-library-tool.e2e.ts`、`stream-fault.e2e.ts`、`fetch-fallback.e2e.ts`、`channel-start.e2e.ts`、`run-accept.e2e.ts`。
- **门禁自测与变异**：`gates.e2e.ts`（支持 `--gate=<name>` / `--case=<id>`）、`mutation.e2e.ts`（40 个策展非等价变异体）。
- **真模型档**：`l4-lite.e2e.ts`、`team-preflight.e2e.ts`、`client-hitl.entry.ts`、`cdp-ask.entry.ts`（闭集正本 = `smoke-contract.test.ts`）。
- **支援件**：`*.support.ts`（夹具 materialize、Chromium audit/resilience、Loader 冒烟装配）。

## lib/ 域目录总览（消费关系以 import 图与 [tests/INDEX.generated.md](../tests/INDEX.generated.md) 为正本）

不再手抄 180+ 行单文件消费矩阵（消除 Wave 1 前的 58.9 KB 漂移面）。按消费者域直查：

| 子目录 | 职责 |
|---|---|
| `lib/shared/` | 跨面公共纯核（角色、frontmatter、CLI/退出码、端口、zstd、会话日志、原子安全写 `safe-write`、web harness、本地日期、probe index） |
| `lib/repo/` | 仓结构与治理纯核（内容预算、内容完整性 `content-integrity`、文档路径/参考生成、发布锚、Note 树、客户端域图 `client-domain-graph`、模块入口边界 `module-entrypoint-graph`、宽抑制、类型逃逸、skill 金标准） |
| `lib/gates/` | run bundle 判据纯核（`node-gate-core`、`protocol-core`/`protocol-audit-core`、`strategy-core`、`evidence-audit-core`、`verdict-audit-core`、`schema-scan-core`、`silent-zone-core`、`acceptance-check`、`bundle-path`） |
| `lib/harness/` | 冒烟/CI/Hook 支撑（`gates-cases`、`change-scope-route`、`e2e-sandbox`、`playwright`、`browser-tripwire`、`write-boundary`、`baseline-preflight`、`vendor-artifacts`、`smoke-checks`） |
| `lib/channel/` | run 通道与镜像同步（`run-channel`、`channel-cache`、`channel-reuse`、`mirror-sync`、`rebuild-guard`、`run-e2e`、`ask-drive`、`dev-home`、`runtime-clean-core`） |
| `lib/analyze/` | 只读取证与诊断纯核（`bundle-sessions`、`run-trajectory-core`、`session-events-core`、`provider-errors`、`stream-diagnostics-core`、`session-replay`、`scene-pack`、`unconsumed-evidence`） |
| `lib/probes/` | 探针判据纯核（`eval-stats`、`judge-calibration`、`producer-fidelity`、`collateral-check`、`llm-stream-tee-core`、`probe-send-target`） |
| `lib/test-infra/` | 测试基础设施纯核（`worker-budget`、`run-silent-core`、`test-index`、`smoke-lane`） |
