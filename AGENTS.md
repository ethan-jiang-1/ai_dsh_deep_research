# AGENTS.md — 仓库入口与常驻指令

DSH Deep Research：插件包 [`packages/deep-research-pack`](packages/deep-research-pack/AGENTS.md) 提供 4 个研究角色 preset（Lead / Scout / Analyst / Critic）+ Method Editor（[roles.md §5](docs/contracts/roles.md)）+ 2 个 worker profile（`research-worker` / `research-wave`），协作主通道 = DSH 原生 Agent Teams；运行形态 = custom profile `deep-research`（[run-forms.md](docs/contracts/run-forms.md)），方法论内核映射自 codex harness（[methodology-mapping.md](docs/contracts/methodology-mapping.md)）。

## 入口链（唯一正本）

> **先分流**：按 [docs/README.md §先分流](docs/README.md) 选行。**改本仓**按 3 步 1 跳直达：

1. **架构与文档规范**：[docs/architecture.md](docs/architecture.md) · [docs/README.md](docs/README.md) · [docs/AGENTS.md](docs/AGENTS.md)（首次克隆先看 [docs/guides/bootstrap.md](docs/guides/bootstrap.md)）。
2. **按改动面找 owner**：
   - 插件包（`presets/`、`content/`、`src/`）：[packages/deep-research-pack/AGENTS.md](packages/deep-research-pack/AGENTS.md) · [presets.md](docs/contracts/presets.md) · [client-ui.md](docs/contracts/client-ui.md) · [data-model.md](docs/contracts/data-model.md)
   - run 通道 / 发布 / 入库：[run-ops.md](docs/guides/run-ops.md) · [release.md](docs/contracts/release.md) · [git-boundary.md](docs/contracts/git-boundary.md)
   - 治理 / 代码规范：[docs/policy.md](docs/policy.md) · [code-discipline.md](docs/contracts/code-discipline.md)（跨轮澄清才走 `_backlog/`，非实施前置门）
3. **验证与收尾**：[docs/testing.md](docs/testing.md) · [docs/guides/dev-loop.md](docs/guides/dev-loop.md)（持久决定需评审才建 [notes/proposed/](notes/proposed/) RFC）。

**工作流速览**：research 调研结论先显性化为 `_backlog/issues/` 卡再动高风险触面（`待落地` 非授权；`修复就绪` = P1/P2 修复授权，P0/合同/pack 公共行为走 `等人拍板`）→ 落地 → 机械不跳 + 双轴自审（[reviewing-a-delivery](.agents/skills/reviewing-a-delivery/SKILL.md)）→ 同变更自归档。bug 翻 `修复落地/已修` 必写 `json fix-evidence`；细则见 [_backlog/AGENTS.md](_backlog/AGENTS.md)。

## 布局

| 路径 | 职责与直达入口 |
|---|---|
| [`README.md`](README.md) · [`CONTRIBUTING.md`](CONTRIBUTING.md) | 人类门面与贡献指南（安装合同 = [`_dist/安装手册.md`](_dist/安装手册.md)） |
| [`packages/deep-research-pack/`](packages/deep-research-pack/AGENTS.md) | 插件包：`presets/` + `workers/` + `content/`（随包只读研究手册与模板）+ `cordis.patch.yml` + `src/`（[package-catalog](docs/reference/package-catalog.generated.md) · [client-ui](docs/contracts/client-ui.md)）+ `scripts/doctor.mjs` |
| [`mcp/`](mcp/AGENTS.md) | 独立 MCP 包 `dsh-deep-research-mcp`（source-only/private，未进 0.4.28 发布链；stdio/HTTP + `HitlResolver` + `mcp/sandbox/` + T0 回归） |
| [`docs/`](docs/README.md) | 现行架构与合同（最大 2 层，零数字前缀）：顶层 5 锚点 + `contracts/` + `guides/` + `reference/` |
| [`notes/`](notes/AGENTS.md) | 决策记忆：`proposed/` → `implemented/` → `archived/`（冻结）；`rejected/`（否决 + 重启条件） |
| [`_backlog/`](_backlog/AGENTS.md) | 澄清与证据池：`issues/`、`bugs/`、`research/`、`methods/`、[`triggers.md`](_backlog/triggers.md)、`_archived/`（[_backlog/README.md](_backlog/README.md)） |
| [`.agents/skills/`](.agents/skills/) | 仓级开发技能（命中 description 先读 `SKILL.md` 全文） |
| [`checks/`](checks/AGENTS.md) | **judge** 裁决面：`verify/`、`smoke/`、`run-gates/`、`release/` 与支撑库 `lib/`（[checks/README.md](checks/README.md)） |
| [`probes/`](probes/README.md) | **show** 证据面：`behavior/`、`browser/`、`analyze/` 与 `stream/` 仪器（[`probes/INDEX.generated.md`](probes/INDEX.generated.md) · [probe-playbook](docs/guides/probe-playbook.md)） |
| [`tools/`](tools/README.md) | **operate** 运维面：`channel/`、`build/`、`record/`、`release/`、`clean/`、`hooks/` 与 `env.sh` |
| [`tests/`](tests/AGENTS.md) | **oracle** 回归层（keyless Vitest 4 + `layering` 五件套；[`tests/INDEX.generated.md`](tests/INDEX.generated.md)） |
| [`snapshots/`](snapshots/README.md) | 场景回放金样（消费 = `snapshot-replay.entry`） |
| `research-workspace/` | dev 工作区（gitignored 占位——[git-boundary.md](docs/contracts/git-boundary.md)）：`method-library.md`、`drt_<slug>/`、`archive/`、`_abandoned/`、`drafts/` |
| `vendor/dsh/` | pinned submodule（tag `dsh-v0.3.0-rc.4` @ `22a53e17f6`，**绝对只读铁律**；机制唯一权威） |
| `runtime/` · `_dist/` | `runtime/`（gitignored 运行态，[runtime-layout.md](docs/contracts/runtime-layout.md)）；`_dist/`（tracked [`安装手册.md`](_dist/安装手册.md) 与 `market.json` + gitignored tgz） |

子树 `AGENTS.md` 七份只放本树规则。搜索限定 `packages/`、`tests/`、`checks/`、`docs/` 与活跃 `notes/`（`.rgignore` 默认排除 `notes/archived/`、`_backlog/_archived/`），不扫 `vendor/`、`runtime/`、`packages/*/lib/`。

## 最小命令表（详序 = [bootstrap.md](docs/guides/bootstrap.md)；全量 = [commands.md](docs/reference/commands.md)）

| 场景 | 命令 | 口径与前置 |
|---|---|---|
| Fresh clone 首跑 | `nvm use && git submodule update --init vendor/dsh && pnpm install && source tools/env.sh && mkdir -p research-workspace` | Node `^24.22.3 \|\| >=26.13.1` + 依赖 + 隔离 `DSH_HOME` + hooks + 空工作区（`hooks-active`；口径 = guides/dev-loop.md §2） |
| 构建 vendor 产物 | `bash tools/build/vendor-build.sh` | `pnpm test` / L1 / L2 / `typecheck` / run 通道前置（换 pin 加 `--clean`） |
| 安装真浏览器前置 | `pnpm run browser:install` | 首次跑 `client-load`/`product-boot` 前装 Chromium（缺 = exit 2） |
| L0 结构与回归 | `source tools/env.sh && pnpm verify && pnpm test` | keyless；`test` = `spec + checks + vendor + mcp` 单进程；`docs:gen` / `docs:check` 同步参考 |
| 类型与静态检查 | `pnpm typecheck && pnpm lint:type-aware && pnpm lint && pnpm dup && pnpm release:check` | `typecheck`（只读 `typecheck:noemit`）与 `lint:type-aware` 需 vendor 产物；`pre-push` 跑增量 `typecheck`；`dup` 零克隆 |
| 启动研究 run 通道 | `node tools/channel/run-driver.ts up` | 固定次序 profile → `plugin add` → `dsh --profile` → 工作区；勿手起 `dsh`（[run-ops.md](docs/guides/run-ops.md)） |

**意图鉴别**：「启动/起一下/看看插件」= 上表 `run-driver.ts up`（出 URL + 漂移自愈），不是 `plugin_manager` 插件装卸面（细节 = [running-a-research-run](.agents/skills/running-a-research-run/SKILL.md) §1）。
**代理起通道**：只用默认 `workspace-write`（`DSH_HOME` 在仓内 `runtime/`）；**禁止** `sandbox_permissions: danger-full-access`。用户请求已是当轮授权（[dev-loop.md §0](docs/guides/dev-loop.md)），不再「请批启动」。

## 硬红线（只读、隔离、密钥、Notes 与纪律）

<a id="dsh-源码机制权威在哪"></a>
1. **`vendor/dsh/` 绝对只读铁律**：`vendor/dsh/`（`dsh-v0.3.0-rc.4` @ `22a53e17f6`）为唯一机制权威，禁改任何文件或擅动钉版（`vendor-pin`/`vendor-clean` + pre-commit 守卫）。
   调整须同时满足：① 人类确定性、显性要求（严禁擅用 `ALLOW_VENDOR_PIN_BUMP=1`）；② 唯一手段 = 同步官方上游 `https://github.com/deepseek-ai/deepseek-harness.git`（[bumping-vendor-pin](.agents/skills/bumping-vendor-pin/SKILL.md)，禁本地提交/分叉/补丁）。外部参考见 [external.md](docs/reference/external.md)。
2. **双 home 隔离与凭据**：`source tools/env.sh` 锁开发态进 `runtime/harness-home/`，不动 `~/.dsh`；禁提交凭据。
   真模型档闭集正本 = [smoke-contract.test.ts](tests/checks/shared/smoke-contract.test.ts)（`REAL_MODEL`），凭据放 `runtime/harness-home/.credentials.yaml`。
3. **ADR 二步找法与按需写 Note**：① 读受影响域 `docs/contracts/*.md` 或顶层合同（挂靠 `implemented/` 与 `rejected/`）；② 扫 `notes/rejected/` 并搜活跃 `notes/`。仅持久决定理由须同变更写 Note 并原地挂链（无中央决策表）；取代/复活核销见 [notes/AGENTS.md](notes/AGENTS.md)。
4. **DSH 纪律与证据匹配**：逐源三态正本 = [discipline-matrix.md](docs/reference/discipline-matrix.md)（fail-loud · model-visible ⟺ logged · registrations are effects · plugins not loop changes · verify the world · 先红后绿 · 未跑 ≠ 通过）；路由 = [dev-loop.md §2](docs/guides/dev-loop.md)，命名即车道（[testing.md §2.3](docs/testing.md)），宪章 = [CONTRIBUTING](CONTRIBUTING.md#development-charter)。
5. **预算与编辑本文件**：不建 `.claude/` 或 `CLAUDE.md`；常驻字节上限见 [checks/doc-budgets.json](checks/doc-budgets.json)（下放 → 压缩 → 升顶，正本 = [docs/AGENTS.md](docs/AGENTS.md)）。术语见 [glossary.md](docs/reference/glossary.md)。
6. **根目录准入**：顶层结构冻结；增改删任何会进 git 的根条目须先与人类确认并同变更登记 [`checks/root-layout.json`](checks/root-layout.json)（`root-layout` 拦未跟踪且未 gitignore 的根 scratch 目录，请移至 `runtime/` 或 `$TMPDIR`；正本 = [git-boundary.md](docs/contracts/git-boundary.md)）。
7. **E2E 产物进沙箱**：建会话或写 run bundle 的测试/探针一律用 [e2e-sandbox.ts](checks/lib/harness/e2e-sandbox.ts)（`runtime/smoke-workspace/e2e-*`），整条 run E2E 用 `runtime/instances/*`，禁写入 `runtime/harness-home` 或 `research-workspace`（[runtime-layout.md](docs/contracts/runtime-layout.md) §3 · [e2e-sandbox-isolation.test.ts](tests/checks/test-infra/e2e-sandbox-isolation.test.ts)）。
8. **正常路径零审批 UX**：启动/运行/角色工具与指令不得触发 DSH 审批弹窗；写入与命令效应留在用户工作区，审批保持 fail-closed 安全网，禁以 `approval: never` 或 `danger-full-access` 消弹（[approval-ux.md](docs/contracts/approval-ux.md)）。
