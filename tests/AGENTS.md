# AGENTS.md — keyless 回归与夹具（证据放置）

`tests/` 拥有 keyless 回归（`pnpm test`，命令正本 = [package.json](../package.json)），验纯函数、契约、解析与折算；挂载、浏览器与模型行为另取冒烟证据（[docs/testing.md](../docs/testing.md)）。

## 分域（目录映射源代码）

`pnpm test` 单进程聚合 `tests/**/*.spec.{ts,tsx}` + `tests/checks/*/*.test.ts` + `tests/vendor/*.vendor.spec.ts`；`fixtures/` 与 `_tmp/` 不在发现面内，新测试按被测面入域（根层零平铺）：

| 目录 | 映射的源代码/面 | 放什么 |
|---|---|---|
| `run/` | run 通道、状态、HITL、run 门、观察/回放、probe | `checks/lib/<owner>/` 回归，按 owner 分层（`analyze`/`gates`/`channel`/`harness`/`probes`/`shared`） |
| `cockpit/` | pack client 观察面与折算 | `client/`（`src/client` 判据、故障矩阵、原语装配）+ `lib/`（`src/lib` 折算）；真实 CSS 几何与打包连线归 `*.entry`（[雷达宪章](../docs/testing.md#e2e-radar-charter)） |
| `pack/` | pack 结构、preset、导出与部署 | `content`/`startup`/`defaults`/`fetch-fallback`、`scripts/` 与包级 `contract/` |
| `contracts/` | 跨 ≥2 个面的产品级合同 | `*.spec.ts` 平铺（与包级 `pack/contract/` 按断言对象区分） |
| `checks/` | 门禁自身与测试基础设施 | `<owner>/*.test.ts`（`analyze`/`channel`/`harness`/`repo`/`shared`/`test-infra`）；`pnpm test:checks` 只收本层 |
| `vendor/` | vendor 源码契约 | 随 `pnpm test` 聚合（可单跑 `pnpm test:vendor`；fresh clone 无 vendor 构建可跑） |
| `fixtures/` | 构造样本与冻结语料 | 测试/smoke 消费（[fixtures/README](fixtures/README.md)） |

- **命名与镜像**：文件名为 `<module>.spec.ts` 或 `<owner>/<check>.test.ts`；`run/` 与 `checks/` 镜像 `checks/lib/<owner>/`（索引 [INDEX.generated.md](INDEX.generated.md)，守卫 [test-index](checks/test-infra/test-index.test.ts)、[test-owner-mirror](checks/test-infra/test-owner-mirror.test.ts)）。
- **pack 镜像**：`src/lib/<domain>/` ↔ `tests/cockpit/lib/<domain>/`、`src/client/<sub>/` ↔ `tests/cockpit/client/<sub>/`、`src/<surface>/` ↔ `tests/pack/<surface>/`；跨根例外登记 [pack-mirror](checks/test-infra/pack-mirror.test.ts) 头注。

## 放置规则

- **`tests/`**：进程内契约测试与守卫（断言对象为仓内自控文件）；域内共享助手为 `tests/<domain>/<name>-helpers.ts`。
- **`tests/fixtures/`**：构造样本与冻结回放语料；原始运行产物归 `runtime/smoke-workspace/` 或 `research-workspace/`。
- 真模型/浏览器/网络/子进程检查走独立 smoke；默认回归无凭据可跑。`layering` 五件套 = 提及级禁物 + 解析级调用（[keyless-imports](../checks/lib/test-infra/keyless-imports.ts)）+ import 闭包图（禁从 `checks/` 驱动面导入）+ 命令钉 + 有家句。违规样本仅住 `fixtures/`。

## 写测试时

- **覆盖与减法**：`checks/lib` 模块须有直测或在 [test-surface](checks/test-infra/test-surface.test.ts) `SMOKE_ONLY` 登记；零引用清理 = [no-unused-code](checks/repo/no-unused-code.test.ts)；覆盖率观察 = `pnpm test:coverage`。
- **选层技能**：新增资产先读 [adding-a-test-asset](../.agents/skills/adding-a-test-asset/SKILL.md)（含异步/进程可靠性时读其 `references/reliability.md`）。
- **E2E 下沉与反弱化**：优先选用 [DSH 原生测试武器库](../docs/testing.md#dsh-native-test-weapons)（`W1–W5`）；禁止 `.skip`/`.only`/`.todo`（`test-lanes` 封禁）。
- **命名即申报**：`*.spec.{ts,tsx}` 进 spec、`tests/checks/*/*.test.ts` 进门禁车道；支援件放 `lib/` 或 `fixtures/`。
- **verify the world**：重读文件或观察持久状态，不信自报。
- **判据测试**：自由输入判定须覆缺/空/非法/互斥/旧形态/编码变体，断言不悄悄择一。
- **新契约测试带反证**：同 diff 注入回归看红再还原；标题带 `BUG-nnn` 须在文件头保留「负例留证/夹具留证」注释（Wave 1 已退役独立门禁）。
- **改夹具先想红**：改夹具应预期变红；新契约同 diff 加测试并登记 [docs/testing.md](../docs/testing.md)；行为变更同 diff 改断言。
