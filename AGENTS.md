# AGENTS.md — 仓库入口与常驻指令

DSH Deep Research 仓库：DSH 插件包 [`packages/deep-research-pack`](packages/deep-research-pack/AGENTS.md) 提供 4 个研究角色 preset（Lead / Scout / Analyst / Critic）+ Method Editor（[roles.md §5](docs/contracts/roles.md)）+ 2 个 worker profile（`research-worker` / `research-wave`），协作主通道 = DSH 原生 Agent Teams。
本包是 DSH bundle 插件（运行环境 = 用户自建 custom profile `deep-research`，[run-forms.md](docs/contracts/run-forms.md)），方法论内核映射自 codex Deep Research harness（[methodology-mapping.md](docs/contracts/methodology-mapping.md)）。

## 入口链（唯一正本——其余文件只指回本节）

> **先分流**（用它 vs 改它）：按 [docs/README.md §先分流](docs/README.md) 选行。安装 / 启动 / 跑研究到这一步即可开工；**改本仓**按下方 3 步最小路径直达（1 跳，不绕路）：

1. **先看总架构与文档规范**：[docs/architecture.md](docs/architecture.md)（系统分层与组合面）· [docs/README.md](docs/README.md)（文档枢纽与 30 秒找入口）· [docs/AGENTS.md](docs/AGENTS.md)（文档写作与字节预算）；首次克隆先跑 [docs/guides/bootstrap.md](docs/guides/bootstrap.md)。
2. **按改动面直达 owner**：
   - 改插件包（`presets/`、`content/`、`src/`）：[packages/deep-research-pack/AGENTS.md](packages/deep-research-pack/AGENTS.md) · [docs/contracts/presets.md](docs/contracts/presets.md) · [docs/contracts/client-ui.md](docs/contracts/client-ui.md) · [docs/contracts/data-model.md](docs/contracts/data-model.md)；
   - 改 run 通道 / 排障：[docs/guides/run-ops.md](docs/guides/run-ops.md)；改发布 / 入库：[docs/contracts/release.md](docs/contracts/release.md) · [docs/contracts/git-boundary.md](docs/contracts/git-boundary.md)；
   - 改流程 / 治理 / 目录归属：[docs/policy.md](docs/policy.md) · 语言/Lint/停血规范：[code-discipline.md](docs/contracts/code-discipline.md)（需跨轮澄清才走 `_backlog/`，Backlog 不是实施前置门）。
3. **按改动面选验证与收尾**：[docs/testing.md](docs/testing.md)（L0–L4 五面与三环四账五关）· [docs/guides/dev-loop.md](docs/guides/dev-loop.md)（任务型路由表、门禁分层与收尾五件；持久决定需显式评审才在 [notes/proposed/](notes/proposed/) 建立 RFC）。

**工作流速览**：`_backlog` 推敲（需预研先 research；issue 按 notes 准入；bug 先按机制聚类）→ 定性（`待落地` 不是授权；`修复就绪` = P1/P2 修复授权，P0/触面走等人拍板）→ 落地（[dev-loop.md](docs/guides/dev-loop.md)）→ 机械不跳 + 按风险对抗自审（[reviewing-a-delivery](.agents/skills/reviewing-a-delivery/SKILL.md)）→ **同变更自归档**（不候点名；「收口」= 已完结项清扫）。细则 = [_backlog/AGENTS.md](_backlog/AGENTS.md)。
日常 commit 链 = `pnpm verify` + `pnpm test`；push 前由 `pre-push` 自动跑增量 `pnpm typecheck`（CI 仍拥有全量面）；改门禁只跑 `gates.e2e --gate=<name>`；bug 翻 `修复落地/已修` 须同变更写 `json fix-evidence`（规则 = [_backlog/AGENTS.md](_backlog/AGENTS.md)）。

## 布局

| 路径 | 职责与直达入口 |
|---|---|
| [`README.md`](README.md) · [`CONTRIBUTING.md`](CONTRIBUTING.md) | 人类门面与开源贡献指南（完整安装合同 = [`_dist/安装手册.md`](_dist/安装手册.md)） |
| [`packages/deep-research-pack/`](packages/deep-research-pack/AGENTS.md) | DSH 插件包：`presets/` + `workers/` + `content/`（随包只读研究手册与 run 模板）+ `cordis.patch.yml` + `src/{index.ts,host,content,startup,defaults,fetch-fallback,guards,client,lib,doctor,method-library-tool.ts,method-library-io.ts,session-log-fallback.ts,session-title-fallback.ts}`（驾驶舱正本 = [client-ui.md](docs/contracts/client-ui.md)）+ `scripts/doctor.mjs`（诊断转发壳） |
| [`mcp/`](mcp/AGENTS.md) | 独立 MCP 服务包 `dsh-deep-research-mcp`（source-only/private，未进 0.4.22 发布链；stdio / Streamable HTTP + 三级 `HitlResolver` + `mcp/sandbox/` 模拟沙箱 + `mcp/tests/unit/` T0 回归） |
| [`docs/`](docs/README.md) | 现行架构与合同（最大 2 层、零数字前缀）：顶层 5 锚点（`README` / `AGENTS` / `architecture` / `testing` / `policy`）+ `contracts/` + `guides/` + `reference/`（含 3 份 `.generated.md` 自动参考） |
| [`notes/`](notes/AGENTS.md) | 开发记忆与决策理由：`proposed/`（需评审 RFC）→ `implemented/`（活决定）→ `archived/`（冻结，含事故复盘）；`rejected/`（否决+重启条件） |
| [`_backlog/`](_backlog/AGENTS.md) | 问题澄清与证据池：`issues/`、`bugs/`、`research/`、`methods/`、[`triggers.md`](_backlog/triggers.md)、`_archived/`（手册 = [_backlog/README.md](_backlog/README.md)） |
| [`.agents/skills/`](.agents/skills/) | 仓级开发技能（换 pin / 加角色 / 写门禁 / 跑 run / 改轨道 / 交付自审 / 用探针 / 复现故障），命中 description 先读 `SKILL.md` 全文 |
| [`checks/`](checks/AGENTS.md) | **judge** 裁决面：`verify/`、`smoke/`（`*.e2e.ts` / `*.entry.ts`）、`run-gates/`、`release/`（`release-check`）；非面支撑 = `lib/`、`test/`、配置 JSON（索引 = [checks/README.md](checks/README.md)） |
| [`probes/`](probes/README.md) | **show** 证据面：`behavior/`、`browser/`、`analyze/` 与 `stream/` 预载仪器（索引 = [`probes/INDEX.generated.md`](probes/INDEX.generated.md)，指南 = [probe-playbook.md](docs/guides/probe-playbook.md)） |
| [`tools/`](tools/README.md) | **operate** 运维面：`channel/`、`build/`、`record/`、`release/`、`clean/`、`hooks/`（`pre-commit` / `pre-push` = judge 例外）与 `env.sh` |
| [`tests/`](tests/AGENTS.md) | **oracle** 回归层（keyless Vitest 4：`*.spec.{ts,tsx}` + `tests/checks/*/*.test.ts`；layering 五件套守卫；索引 = [`tests/INDEX.generated.md`](tests/INDEX.generated.md)） |
| [`snapshots/`](snapshots/README.md) | 场景证据层：录制会话与 `snapshot.json`（消费 = `snapshot-replay.entry`） |
| `research-workspace/` | dev 工作区实例（角色会话 cwd；用户工作区 = 任意目录；gitignored 整树占位，不入库——边界 = [git-boundary.md](docs/contracts/git-boundary.md)）：`method-library.md`、`drt_<slug>/`、`archive/`、`_abandoned/`、`drafts/` |
| `vendor/dsh/` | pinned submodule（tag `dsh-v0.3.0-rc.4` @ `22a53e17f6`，**绝对只读铁律**；仅人类显性要求下同步上游调整；机制唯一权威） |
| `runtime/` · `_dist/` | `runtime/`（纯 gitignored 运行态，契约 = [runtime-layout.md](docs/contracts/runtime-layout.md)）；`_dist/`（tracked [`安装手册.md`](_dist/安装手册.md) 与 `market.json` + gitignored tgz） |

子树 `AGENTS.md` 七份（`docs/` · `checks/` · `notes/` · `packages/deep-research-pack/` · `mcp/` · `tests/` · `_backlog/`）只放该子树专属指令。搜索限定 `packages/`、`tests/`、`checks/`、`docs/` 与活跃 `notes/`（仓根 `.rgignore` 默认排除 `notes/archived/`、`_backlog/_archived/`），不扫 `vendor/`、`runtime/`、`packages/*/lib/`。

## 最小命令表（fresh clone 详序 = [docs/guides/bootstrap.md](docs/guides/bootstrap.md)；全量字典 = [docs/reference/commands.md](docs/reference/commands.md)）

| 场景 | 命令 | 口径与前置 |
|---|---|---|
| Fresh clone 首跑 | `nvm use && git submodule update --init vendor/dsh && pnpm install && source tools/env.sh && mkdir -p research-workspace` | 切 Node `^24.22.3 \|\| >=26.13.1`（`.nvmrc`）+ 装依赖 + 隔离 `DSH_HOME` + 激活 `pre-commit` / `pre-push` + 建 gitignored replay 工作区占位（`hooks-active` 前置；口径 = guides/dev-loop.md §2） |
| 构建 vendor 产物 | `bash tools/build/vendor-build.sh` | L0 回归（`pnpm test`）/ L1 / L2 / `pnpm typecheck` / `pnpm dsh` / run 通道前置（单纯 `pnpm verify` 可无构建；换 pin 加 `--clean`） |
| 安装真浏览器前置 | `pnpm run browser:install` | 首次/换机跑 `client-load`/`product-boot` 前；与 harness 同源的 Playwright CLI，装 Chromium（缺浏览器 = exit 2） |
| L0 结构与回归 | `source tools/env.sh && pnpm verify && pnpm test` | keyless，每次收尾必跑（首次须先 `source tools/env.sh`、建空 `research-workspace` 并按上行构建 vendor；`test` = `spec + checks + vendor + mcp` 单进程；`docs:gen` / `docs:check` 刷新参考生成物） |
| 类型与静态检查 | `pnpm typecheck && pnpm lint:type-aware && pnpm lint && pnpm dup && pnpm release:check` | `typecheck`（只读查跑 `pnpm typecheck:noemit`）与 `lint:type-aware` 需 vendor 产物（CI `typecheck` job 同口径）；`lint` = 极速档别名；`dup` = 零克隆门槛；`release:check` 验版本/tag 一致性 |
| 启动研究 run 通道 | `node tools/channel/run-driver.ts up` | 自 `source`；固定次序 profile → `plugin add` → `dsh --profile` → 工作区；勿手起 `dsh`（操作 = [run-ops.md](docs/guides/run-ops.md)） |

**意图鉴别**：「启动/起一下/给我看看这个插件」= 上表那一行（本仓研究通道，一条命令出 URL，host 漂移自愈），不是 harness 的插件装卸面（`plugin_manager` / Cordis 插件技能管的是当前 profile 的插件条）；加载细节 = [running-a-research-run](.agents/skills/running-a-research-run/SKILL.md) §1。
**代理起通道（DSH/Cursor 工具沙箱）**：`source tools/env.sh && node tools/channel/run-driver.ts up` 只用默认 `workspace-write`（`DSH_HOME` 在仓内 `runtime/`）；**禁止** `sandbox_permissions: danger-full-access`——会误弹全权审批。用户请求本身已是当轮授权（[dev-loop.md §0](docs/guides/dev-loop.md)），不得再「请批启动」。

## 硬红线（只读、隔离、密钥、Notes 与纪律）

<a id="dsh-源码机制权威在哪"></a>
1. **`vendor/dsh/` 绝对只读铁律（最高宪章）**：`vendor/dsh/`（tag `dsh-v0.3.0-rc.4` @ `22a53e17f6`）是唯一机制权威，**绝对不论如何不许碰 `vendor/dsh/` 任何文件或擅自更改其钉版**（`vendor-pin` / `vendor-clean` + pre-commit 写边界守卫把守）。
   对 `vendor/dsh/` 的任何调整**必须且只能**同时满足：① **人类提出确定性、显性化的明确要求**（严禁 Agent 自行决定调整、打补丁或擅用 `ALLOW_VENDOR_PIN_BUMP=1`）；② **唯一允许手段 = 同步官方上游 `https://github.com/deepseek-ai/deepseek-harness.git`**（[bumping-vendor-pin](.agents/skills/bumping-vendor-pin/SKILL.md)，严禁任何本地提交、fork 分叉、私有补丁或改指非上游源）。全局 `which dsh` 不作依据；仓外参考仓登记在 [docs/reference/external.md](docs/reference/external.md)。
2. **双 home 隔离与凭据红线**：`source tools/env.sh` 把开发态锁进 `runtime/harness-home/`，不动日用 `~/.dsh`；永不提交凭据。
   **keyless** = 无凭据可跑（含 `preset.e2e` 真挂载与 `release.entry --install-only`）；**真模型档**闭集正本 = [smoke-contract.test.ts](tests/checks/shared/smoke-contract.test.ts)（`REAL_MODEL`），凭据配在 `runtime/harness-home/.credentials.yaml`（`DEEPSEEK_API_KEY` 同时服务 chat 与 web 搜索）。
3. **全仓 ADR 二步找法与按需写 Note（一处事实一个家）**：开工查“选了什么 + 为何不选别的”一律走二步——① 读受影响域的 `docs/contracts/*.md` 或顶层合同（`docs/{architecture,testing,policy}.md`，原地 1 跳挂靠域内核心 `implemented/` 与全部 `notes/rejected/`）；② 扫 `notes/rejected/` 目录树 + 搜活跃 `notes/`（`.rgignore` 默认屏蔽 `archived/`）。只有承载持久决定理由的变更才**同一变更**写 Note 并原地挂链到所属活合同页（不设中央手写决策总表；机械/局部编辑豁免）；取代/复活核销与毕业改写见 [notes/AGENTS.md](notes/AGENTS.md)。
4. **DSH 全局纪律与证据匹配**：全量逐源三态正本 = [docs/reference/discipline-matrix.md](docs/reference/discipline-matrix.md)（fail-loud · model-visible ⟺ logged · registrations are effects · plugins not loop changes · verify the world · 新门禁/契约测试先红后绿 · 未跑 ≠ 通过）。
   证据路由 = [dev-loop.md §2](docs/guides/dev-loop.md)，单点机制先看 [probes/](probes/README.md)，**命名即车道**（[testing.md §2.3](docs/testing.md)），研发宪章 = [CONTRIBUTING §Development charter](CONTRIBUTING.md#development-charter)。
5. **编辑本文件与预算红线**：根 `AGENTS.md` 只留每轮常驻指令（不建 `.claude/` 或 `CLAUDE.md`），常驻文档 **UTF-8 字节上限**由 [checks/doc-budgets.json](checks/doc-budgets.json) 把守（超限处置序：下放 → 压缩 → 同变更登记理由升顶，正本 = [docs/AGENTS.md](docs/AGENTS.md)）。术语速查见 [docs/reference/glossary.md](docs/reference/glossary.md)。
6. **根目录准入（tracked 顶层白名单）**：根目录结构 = 冻结面。新增 / 改名 / 删除任何**会进 git** 的根条目（目录或根文件）**必须先与人类商量**；同意后同变更在 [`checks/root-layout.json`](checks/root-layout.json) 登记（path / kind / role / approved + 点名该路径的决策 Note），门禁 `root-layout` 未登记即红。运行区根目录（`runtime/`、`research-workspace/` 等 gitignored）不受约束（正本 = [git-boundary.md](docs/contracts/git-boundary.md)）。

7. **E2E/测试产物只进测试沙箱**：会建会话或写 run bundle 的测试/探针一律用 [e2e-sandbox.ts](checks/lib/harness/e2e-sandbox.ts) 在 `runtime/smoke-workspace/e2e-*`（成功自清、失败/`--keep` 留现场）；整条 run 的 E2E 用 `runtime/instances/*`，不得把测试会话/run bundle 写进 `runtime/harness-home` 或 `research-workspace`（GUI「未分组」污染）；口径 = [runtime-layout.md](docs/contracts/runtime-layout.md) §3，守卫 = [e2e-sandbox-isolation.test.ts](tests/checks/test-infra/e2e-sandbox-isolation.test.ts)。用户请求的端到端验证/清理按当前会话授权直接执行（默认 `workspace-write`），不另发批准/权限请求。

8. **启动与运行正常路径零审批 UX（产品铁律）**：插件正常启动与运行——含宿主启动 / doctor / run 通道、研究角色工具与注入给角色的指令——不得触发 DSH 审批弹窗；模型可见的写入与命令效应留在用户工作区（随包只读内容可读），终端用户形态的建 profile / 装包 / 配凭据由用户前置完成。审批仍是 fail-closed 安全网；极端例外须显式、可理解、最小且不循环，不得用 `approval: never` 或 `danger-full-access` 消弹。合同 = [approval-ux.md](docs/contracts/approval-ux.md)。
