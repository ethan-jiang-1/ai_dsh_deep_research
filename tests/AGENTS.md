# AGENTS.md — keyless 回归与夹具（证据放置）

`tests/` 拥有 **keyless 回归**：`pnpm test`（命令正本 = [package.json](../package.json)）。
它验证契约、纯函数、解析、折算与渲染输出的确定性行为；宿主挂载、浏览器交互与模型行为另取
分级冒烟证据（[docs/testing.md](../docs/testing.md)）；上游对应物 = DSH `snapshots/AGENTS.md` 的“证据住在被它证明的对象旁边”。

## 分域（2026-10-20 用户指令：目录映射源代码）

`pnpm test` 聚合两条 keyless 车道：`tests/**/*.spec.mjs`（进程内 spec）+ `tests/checks/*/*.test.mjs`（门禁自身）。
`fixtures/` 与 `_tmp/` 不在两条发现面内；新测试按**被测面**入域，不放在 `tests/` 顶层：

| 目录 | 映射的源代码/面 | 放什么 |
|---|---|---|
| `run/` | run 通道、run 状态、HITL、run 门与审计、观察/回放、观测/probe | `checks/lib/<owner>/` 的回归；`run/` 内按 owner 分层（`analyze/` `gates/` `channel/` `harness/` `probes/` `shared/`），与源码同名 |
| `cockpit/` | pack client 观察面与其折算 | `client/` = `src/client` 判据、React 故障矩阵与 DSH 生产原语装配（`Context`/`SlotRegistry`/`LocaleRuntime`/`SidebarRightTabRegistry`）；`lib/` = pack `src/lib` 折算回归（仅真实 CSS 几何与打包连线归 `*.entry`，见 [D60](../docs/decisions.md#d60)） |
| `pack/` | pack 结构、preset、导出与部署 | `content/` `startup/` `defaults/` `fetch-fallback/` = 同名 surface；`scripts/` = pack 脚本；`contract/` = 包级产品合同（subject 只涉及本包）；presets/export/deploy 形状 |
| `contracts/` | **产品级合同**：断言同时钉 ≥2 个面（pack × run bundle × vendor/DSH 惯例 × 方法映射） | `*.spec.mjs` 平铺；与 `pack/contract/`（只涉及本包）二选一，判据看断言对象不看 import |
| `checks/` | **门禁自身**与测试基础设施 | `<owner>/*.test.mjs`；owner 与 `checks/lib/<owner>/` 同名（`analyze/` `channel/` `harness/` `repo/` `shared/` `test-infra/`）；根层零平铺；`pnpm test:checks` 只收这一层 |
| `vendor/` | vendor **源码**契约（组合层 Loader、设置 schema） | 不在默认 glob；跑 `pnpm test:vendor`（根 tsconfig 源映射，fresh clone 无 vendor 构建可跑） |
| `fixtures/` | 构造样本与冻结录制语料 | 测试/smoke 消费；taxonomy = [fixtures/README](fixtures/README.md) |

- **命名与归域**：域内文件名 = 被测模块名 + `.spec.mjs`（如 `run/shared/run-state.spec.mjs` ↔ `checks/lib/shared/run-state.mjs`）；checks 用 `<owner>/<check>.test.mjs`。
  一文件测多个面按**主语**归域，跨域合同放 `contracts/`——pack `src/lib` 的 run 族折算（journal-wire 类）归 `run/`，跨 `checks/lib` 与 pack 的驾驶舱数据面（method-presets 类）归 `cockpit/`；与 verify 门禁同源的双断言面（`pack/presets.spec` ↔ `role-list-sync`/`preset-structure`/`row-deps`/`pack-bundle-compat`）登记在该测试头注。
- **owner 镜像（2026-11-15 run / 2026-11-18 checks）**：`run/<owner>/` 与 `checks/<owner>/` 都与 `checks/lib/<owner>/` 同名，根层零平铺；`run/` 收 run owners，`checks/` 只收 `analyze`/`channel`/`harness`/`repo`/`shared`/`test-infra`（`gates`/`probes` 回归属 `tests/run`）。
  checks 落点规则：单 owner 依赖 → 该 owner；2+ owner → `shared/`；无 `checks/lib` 依赖的仓库级合同 → `repo/`。索引 = [INDEX.generated.md](INDEX.generated.md)（对账 [test-index](checks/test-infra/test-index.test.mjs)、契约 [test-owner-mirror](checks/shared/test-owner-mirror.test.mjs)）。
- **pack 镜像（2026-11-15）**：`src/lib/<domain>/` ↔ `tests/cockpit/lib/<domain>/`（`run`/`plan`/`events`/`method-library`/`review`/`workspace`/`shared`；`faces.json` 留 `src/lib` 根）、`src/client/<sub>/` ↔ `tests/cockpit/client/<sub>/`、`src/<surface>/` ↔ `tests/pack/<surface>/`。
  `tests/cockpit/shared/` 收跨 sub 的 client spec；跨根例外（`tests/contracts`、`tests/run`）在 [pack-mirror](checks/shared/pack-mirror.test.mjs) 头注登记。

## 放置规则（一处证据一个家）

- **`tests/`**：进程内契约测试与守卫（`*.spec.mjs`）；门禁自身住 `tests/checks/<owner>/*.test.mjs`；断言对象是仓库里的自控文件；
- 域内共享助手（非测试）住 `tests/<domain>/<name>-helpers.mjs`（glob 之外；只放夹具定位/临时目录，不放断言）。
- **`tests/fixtures/`**：构造样本与经整理、人审冻结的录制回放语料；由测试或独立回放 smoke
  消费。原始运行日志、报告与抓取证据归 `runtime/smoke-workspace/`、`research-workspace/` 的
  `drt_*`/`archive/`，夹具不自动进入默认测试 glob；
- 真模型/浏览器/网络/子进程检查走独立 smoke；默认回归无凭据可跑。`layering` 守卫五件套 =
  提及级禁物 + 解析级调用（[lib/keyless-imports](../checks/lib/test-infra/keyless-imports.mjs)——夹具
  字符串不咬）+ import 闭包图（传递引入也红；从 `checks/` 树只许 import `lib/`，pack
  `src/lib` 纯件另由闭包图背书）+ 命令钉 + 有家句。违规样本只住 `fixtures/`，不回头污染域。

## 写测试时

- **覆盖边界 + 减法都有契约**：`checks/lib` 每个模块要么有直测、要么在 [test-surface](checks/test-infra/test-surface.test.mjs) 的 `SMOKE_ONLY` 登记"为什么只能 smoke"；覆盖率 = `pnpm test:coverage`（观察面，不设百分比门禁）；未使用 import / 未导出顶层声明由 [no-unused-code](checks/repo/no-unused-code.test.mjs) 机械清点（checks/、tools/、tests/、pack src/；只证零引用，删副作用初始化前人工确认）；
- **选层先读技能**：新增任何测试资产前先加载 [adding-a-test-asset](../.agents/skills/adding-a-test-asset/SKILL.md)（五步决策 + 五台阶 + 按对象类型选台阶 + 分布自检）；加持有端口/子进程/临时目录/全局态/异步 teardown 的用例另读其 [reliability 参考](../.agents/skills/adding-a-test-asset/references/reliability.md)。
- **D60 优先下沉与反弱化**：新增测试资产先查 [DSH 原生测试武器库](../docs/testing.md#dsh-native-test-weapons)（`W1–W5` 覆盖 `vendor/dsh/packages/test-support/` 全家桶，在 `pnpm test` 秒级跑完；E2E 只是发现雷达，[宪章](../docs/testing.md#e2e-radar-charter)）；禁止 `.skip`/`.only`/`.todo` 弱化用例（`test-lanes` 机械封禁）；
- **命名即申报**：`*.spec.mjs` 进 spec 车道、`tests/checks/*/*.test.mjs` 进门禁车道（各自 glob 选中，`layering`/`test-lanes` 钉 keyless 与后缀）——
  新检查先想清它是不是 keyless 契约证据再命名；支援件住 `lib/`、`fixtures/`（glob 之外，
  import 不注册测试）；
- **verify the world**：断言重读文件或观察持久状态，不信"代码里已经设好了"；
- **判据测试 = 不变量 + 变异矩阵**：被测对象是「从散文/自由输入里判一个值」时，覆盖缺/空/非法/互斥/旧形态/编码变体，断言「任何组合下不许悄悄选一个」；手写例子只算回归（方法 = [_backlog/methods/judgment-design.md](../_backlog/methods/judgment-design.md)）。
- **新契约测试带反证**：同 diff 注入回归看红（改夹具 / 松判据 / 删断言）再还原——只交付绿 = 不知道测试会不会咬人；
  声称守卫具体事故（标题带 BUG-nnn）须留「负例留证/夹具留证」块（机械面 = `guard-red-record`）；
- **改夹具先想红**：夹具语义由消费它的契约测试钉住（node-gate / schema-scan 的用例即永久反证
  记录）——改夹具应预期变红，绿了说明钉歪了；
- 新契约（手册谓词、门禁登记、模板形状）→ 同 diff 加测试，并在
  [docs/testing.md](../docs/testing.md) 的对应面登记；
- 测试描述行为，不描述"正确性"：行为变了就同 diff 改断言，不留下与代码打架的旧断言。
