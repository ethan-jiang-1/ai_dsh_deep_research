# 文档枢纽（`docs/`）

维护「DSH Deep Research 插件」**现行架构与合同**。**单向依赖**：可链 `notes/` 与源码，不链 `_backlog/` 探索卡（仅限 `_backlog/triggers.md` 与池入口）。

## 先分流：用它还是改它

**运行模型**：DSH bundle 插件 + custom profile `deep-research`（[run-forms.md](./contracts/run-forms.md)）；**本地 tarball（`file:`）**，npm / Discover 为 staged；启动 `dsh --profile deep-research`（只留安装形状诊断 doctor）。安装合同 = [`product-manual.md`](../tools/release/product-manual.md) → [`_dist/安装手册.md`](../_dist/安装手册.md)。

| 意图 | owner | 首个动作 |
|---|---|---|
| "用它/装到 DSH"（安装用户） | [`安装手册`](../_dist/安装手册.md) · [pack README](../packages/deep-research-pack/README.md) · [run-forms](./contracts/run-forms.md) | 建 profile（首次）→ `dsh plugin --profile deep-research add file:<tgz>` |
| "本仓启动/开跑/续跑" | [run-ops](./guides/run-ops.md) | `node tools/channel/run-driver.ts up`（起/复用 + 验面 + 交 URL） |
| "换 profile/装现有 web/诊断" | [run-forms](./contracts/run-forms.md) · [`安装手册`](../_dist/安装手册.md) | 新名建 profile（勿重 `--from-default-profile`）；`dsh-deep-research-doctor` |
| "首次克隆跑起来" | [bootstrap](./guides/bootstrap.md) | §1 装依赖/env/空 `research-workspace` → §2 构建 vendor → `pnpm verify && pnpm test` |
| "验挂载/安装/单点机制" | [dev-loop](./guides/dev-loop.md) · [probe-playbook](./guides/probe-playbook.md) | `checks/smoke/*.entry.ts` / `preset.e2e.ts`；单点先看 [探针索引](../probes/INDEX.generated.md) |
| "改插件/文档/选测试" | [plugin-authoring](./guides/plugin-authoring.md) · [dev-loop](./guides/dev-loop.md) · [testing](./testing.md) | 查影响面、入口链与最低可见层；目录归属见 [policy](./policy.md) |

**开跑前置**：安装需 `engines.dsh`/`engines.node` 与凭据；开发需 `pnpm install` + `bash tools/build/vendor-build.sh` + 凭据 + 端口空闲（3083）+ `research-workspace` 已注册，命令 = [guides/dev-loop.md §2](./guides/dev-loop.md)。

**歧义裁定**：未指 home 时安装用 `$DSH_HOME`、开发用 `runtime/harness-home`（`source tools/env.sh`）；"启动一下"走 `run-driver.ts up`，在飞 run 处置见 [run-ops §0](./guides/run-ops.md)。

## 30 秒按问题找入口

| 问题 / 目标 | 直达入口 |
|---|---|
| 刚 clone，装依赖 / 构 vendor / 激活 hooks | [bootstrap.md](./guides/bootstrap.md) |
| 零 Key 示范与 DSH 能力全景 | [dsh-showcase.md](./guides/dsh-showcase.md) |
| 跨插件 MCP（source-only） | [mcp/README.md](../mcp/README.md) |
| 总分层、组合面、Agent Teams 与工具面 | [architecture.md](./architecture.md) |
| 改 `presets/`、`content/` 或角色职责 | [presets.md](./contracts/presets.md) · [roles.md](./contracts/roles.md) · [research-customization.md](./guides/research-customization.md) |
| 改 Web 驾驶舱、`src/client/` 或 `src/lib/` | [client-ui.md](./contracts/client-ui.md) · [cockpit-registry](./reference/cockpit-registry.generated.md) |
| 跑研究卡住 / 白屏 / HITL / 漂移 / 查日志 | [run-ops.md](./guides/run-ops.md)（任务矩阵 + 症状→测试） |
| 选验证层 / L0–L4 判据 / 三环四账五关 | [testing.md](./testing.md) · [gates-ledger](./reference/gates-ledger.generated.md) |
| 查历史 ADR / 否决路线 | 受影响 [contracts/](#2-系统与领域契约contracts) 挂链 → [notes/rejected/](../notes/rejected/AGENTS.md) · [notes/](../notes/AGENTS.md)（`.rgignore` 屏蔽 `archived/`） |
| 查 `pnpm` 命令 / 目录归属 | [commands.md](./reference/commands.md) · [policy.md](./policy.md) |

## 文档地图

最大深度 2 层，零数字前缀；ADR 理由与否决正本住 [notes/](../notes/AGENTS.md)（`.rgignore` 屏蔽 `notes/archived/`）。

### 1. 顶层锚点（`docs/`）

| 文档 | 职责 |
|---|---|
| [AGENTS.md](./AGENTS.md) | 文档标准：3 分区、写作规则、字节预算与 slop 清单 |
| [architecture.md](./architecture.md) | 总架构：repo 形态、`harness(bundle)`、组合面与工具面 |
| [testing.md](./testing.md) | 验证宪法：L0–L4、判据形状与三环四账五关 |
| [policy.md](./policy.md) | 治理合同：DSH 纪律分工、意图载体总图、三面合同 |

### 2. 系统与领域契约（`contracts/`）

| 文档 | 职责 |
|---|---|
| [presets.md](./contracts/presets.md) | `presets/` 与 `content/` 按寿命分家、四槽三层 |
| [client-ui.md](./contracts/client-ui.md) | 驾驶舱架构、数据通道与红线 |
| [data-model.md](./contracts/data-model.md) | Agent Loop 驱动链、四类状态、恢复与交付 |
| [release.md](./contracts/release.md) | 版本唯一源、tag、handoff 锚与发布序 |
| [roles.md](./contracts/roles.md) | 四研究角色 + Method Editor + 2 workers |
| [methodology-mapping.md](./contracts/methodology-mapping.md) | codex → DSH 映射与取舍账（L3） |
| [run-forms.md](./contracts/run-forms.md) | M1–M3 形态、六轴 owner 与首屏工作区 |
| [git-boundary.md](./contracts/git-boundary.md) | Git 入库三问、根目录准入、tracked 生成物与跨环境 |
| [runtime-layout.md](./contracts/runtime-layout.md) | `runtime/` 四桶契约与清理边界 |
| [code-discipline.md](./contracts/code-discipline.md) | 全仓代码语言宪法、双速 Lint/JSCPD、闭集例外与停血守卫 |
| [approval-ux.md](./contracts/approval-ux.md) | 启动/运行正常路径零审批 UX 与极端例外 |

### 3. 操作手册（`guides/`）

| 文档 | 职责 |
|---|---|
| [bootstrap.md](./guides/bootstrap.md) | fresh-clone 准备、双 home 与 vendor 构建 |
| [dev-loop.md](./guides/dev-loop.md) | 反馈双门、六步闭环、门禁分层、任务路由与命令 |
| [run-ops.md](./guides/run-ops.md) | 任务矩阵、run-driver、HITL、恢复与排障 |
| [plugin-authoring.md](./guides/plugin-authoring.md) | DSH 词汇、S0–S3 阶梯、证据阶梯与影响面 |
| [research-customization.md](./guides/research-customization.md) | 引擎与思路分界、换行业配方、第 0 层定制 |
| [dsh-showcase.md](./guides/dsh-showcase.md) | 零 Key 示范（`pnpm demo`）与 DSH 组合性 |
| [probe-playbook.md](./guides/probe-playbook.md) | 真实边界探针定义、何时用与头注协议 |

### 4. 纯查表与自动生成参考（`reference/`）

| 文档 | 职责 |
|---|---|
| [package-catalog.generated.md](./reference/package-catalog.generated.md) | 包目录（生成）：exports/patch/roles/skills/slots |
| [commands.md](./reference/commands.md) | 命令字典：`package.json` 双向校验 |
| [glossary.md](./reference/glossary.md) | 术语对照：本项目 ↔ DSH ↔ `vendor/dsh` |
| [cockpit-registry.generated.md](./reference/cockpit-registry.generated.md) | 驾驶舱注册表（生成）：`src/{client,lib}/` |
| [gates-ledger.generated.md](./reference/gates-ledger.generated.md) | 门禁台账（生成）：L0 门禁域与覆盖 |
| [discipline-matrix.md](./reference/discipline-matrix.md) | 纪律矩阵：逐源三态与重审清单 |
| [escape-rate-ledger.md](./reference/escape-rate-ledger.md) | 月度逃逸率台账（生成；分母与归因） |
| [external.md](./reference/external.md) | 外部参考仓钉版与吸收落点 |
| [alignment-ledger.json](./reference/alignment-ledger.json) | `vendor/dsh` 源面对账 |
| [_backlog/](../_backlog/README.md) · [snapshots/](../snapshots/README.md) | 探索池与场景回放金样 |

## 决策记录与延伸

正本：[notes/](../notes/AGENTS.md) · [notes/rejected/](../notes/rejected/AGENTS.md) · [glossary.md](./reference/glossary.md) · [external.md](./reference/external.md)。
