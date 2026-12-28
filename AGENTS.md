# AGENTS.md — 仓库入口与常驻指令

DSH Deep Research：[`packages/deep-research-pack`](packages/deep-research-pack/AGENTS.md) 提供 Lead / Scout / Analyst / Critic + Method Editor（[roles.md](docs/contracts/roles.md)）及 2 worker profile；协作 = DSH 原生 Agent Teams；运行 = profile `deep-research`（[run-forms.md](docs/contracts/run-forms.md)）。

## 入口链

> 先按 [docs/README.md](docs/README.md) 分流，3 步 1 跳直达：

1. **架构与规范**：[docs/architecture.md](docs/architecture.md) · [docs/README.md](docs/README.md) · [docs/AGENTS.md](docs/AGENTS.md)（首跑 [docs/guides/bootstrap.md](docs/guides/bootstrap.md)）。
2. **owner**：插件包 [packages/deep-research-pack/AGENTS.md](packages/deep-research-pack/AGENTS.md)（[presets.md](docs/contracts/presets.md) · [client-ui.md](docs/contracts/client-ui.md) · [data-model.md](docs/contracts/data-model.md)）；通道/发布 [run-ops.md](docs/guides/run-ops.md) · [release.md](docs/contracts/release.md) · [git-boundary.md](docs/contracts/git-boundary.md)；治理 [docs/policy.md](docs/policy.md) · [code-discipline.md](docs/contracts/code-discipline.md)。
3. **验证与收尾**：[docs/testing.md](docs/testing.md) · [docs/guides/dev-loop.md](docs/guides/dev-loop.md)（需评审才建 [notes/proposed/](notes/proposed/)）。

高风险调研结论先建 `_backlog/issues/` 卡（`待落地` 非授权；P1/P2 bug 翻 `修复就绪` 即授权，P0/合同/pack 公共行为走 `等人拍板`），修完写 `json fix-evidence` 并同变更自归档（[_backlog/AGENTS.md](_backlog/AGENTS.md)）；交付做双轴审查（[reviewing-a-delivery](.agents/skills/reviewing-a-delivery/SKILL.md)）。

## 布局

| 路径 | 职责与入口 |
|---|---|
| [`README.md`](README.md) · [`CONTRIBUTING.md`](CONTRIBUTING.md) | 门面与贡献指南（[`_dist/安装手册.md`](_dist/安装手册.md)） |
| [`packages/deep-research-pack/`](packages/deep-research-pack/AGENTS.md) | `presets/` + `workers/` + `content/`（研究手册与模板）+ `cordis.patch.yml` + `src/`（[catalog](docs/reference/package-catalog.generated.md)） |
| [`mcp/`](mcp/AGENTS.md) | `dsh-deep-research-mcp`（source-only/private） |
| [`docs/`](docs/README.md) | 顶层 5 锚点 + `contracts/` + `guides/` + `reference/` |
| [`notes/`](notes/AGENTS.md) | `proposed/` → `implemented/` → `archived/`；`rejected/` |
| [`_backlog/`](_backlog/AGENTS.md) | `issues/`、`bugs/`、`research/`、`methods/`、[`triggers.md`](_backlog/triggers.md)、`_archived/` |
| [`.agents/skills/`](.agents/skills/) | 仓级技能（命中先读 `SKILL.md` 全文） |
| [`checks/`](checks/AGENTS.md) | **judge**：`verify/`、`smoke/`、`run-gates/`、`release/`、`lib/`（[README](checks/README.md)） |
| [`probes/`](probes/README.md) | **show**：`behavior/`、`browser/`、`analyze/`、`stream/`（[INDEX](probes/INDEX.generated.md)） |
| [`tools/`](tools/README.md) | **operate**：`channel/`、`build/`、`record/`、`release/`、`clean/`、`hooks/`、`env.sh` |
| [`tests/`](tests/AGENTS.md) | **oracle**：keyless Vitest 4（[INDEX](tests/INDEX.generated.md)） |
| [`snapshots/`](snapshots/README.md) | 回放金样（`snapshot-replay.entry`） |
| `research-workspace/` | gitignored 工作区：`method-library.md`、`drt_<slug>/`、`archive/`、`_abandoned/`、`drafts/` |
| `vendor/dsh/` | pinned `dsh-v0.3.0-rc.4` @ `22a53e17f6`（**绝对只读**） |
| `runtime/` · `_dist/` | gitignored 运行态（[runtime-layout.md](docs/contracts/runtime-layout.md)）；安装包与手册 |

搜索限定 `packages/`、`tests/`、`checks/`、`docs/` 与活跃 `notes/`（`.rgignore` 排除归档），不扫 `vendor/`、`runtime/`、`packages/*/lib/`。

## 最小命令表（全量 = [commands.md](docs/reference/commands.md)）

| 场景 | 命令 | 口径 |
|---|---|---|
| 首跑 | `nvm use && git submodule update --init vendor/dsh && pnpm install && source tools/env.sh && mkdir -p research-workspace` | Node `^24.22.3 \|\| >=26.13.1` + hooks（口径 = guides/dev-loop.md §2） |
| 构建 / 浏览器 | `bash tools/build/vendor-build.sh` / `pnpm run browser:install` | `test`/`typecheck`/L1/L2 前置；换 pin 加 `--clean` |
| L0 与静态 | `source tools/env.sh && pnpm verify && pnpm test && pnpm typecheck && pnpm lint:type-aware && pnpm lint && pnpm dup && pnpm release:check` | keyless；`docs:gen` / `docs:check` 同步参考 |
| 研究 run 通道 | `node tools/channel/run-driver.ts up` | 勿手起 `dsh`（[run-ops.md](docs/guides/run-ops.md)）；「启动/看看插件」走此（不是 `plugin_manager` 插件装卸面） |

代理起通道用默认 `workspace-write`；禁 `danger-full-access`。

## 硬红线

<a id="dsh-源码机制权威在哪"></a>
1. **`vendor/dsh/` 绝对只读**：仅人类确定性显性要求下，唯一手段 = 同步官方上游 `https://github.com/deepseek-ai/deepseek-harness.git`（禁擅用 `ALLOW_VENDOR_PIN_BUMP=1` 或分叉，[bumping-vendor-pin](.agents/skills/bumping-vendor-pin/SKILL.md)）。
2. **双 home 与密钥**：`source tools/env.sh` 锁 `runtime/harness-home/`，不动 `~/.dsh`；禁提交凭据（`REAL_MODEL` = [smoke-contract.test.ts](tests/checks/shared/smoke-contract.test.ts)）。
3. **ADR 二步找法**：① 受影响 `docs/contracts/*.md` 或顶层合同；② 扫 `notes/rejected/` 与活跃 `notes/`（[notes/AGENTS.md](notes/AGENTS.md)）。
4. **纪律与证据**：[discipline-matrix.md](docs/reference/discipline-matrix.md) · 命名即车道（[testing.md](docs/testing.md)）· [CONTRIBUTING](CONTRIBUTING.md#development-charter)。
5. **预算与根布局**：不建 `.claude/`/`CLAUDE.md`；上限 [doc-budgets.json](checks/doc-budgets.json)；顶层条目冻结，增改删先与人类确认并登记 [root-layout.json](checks/root-layout.json)（untracked scratch 移至 `runtime/` 或 `$TMPDIR`；[git-boundary.md](docs/contracts/git-boundary.md)）。
6. **沙箱与零审批 UX**：测试会话/bundle 用 [e2e-sandbox.ts](checks/lib/harness/e2e-sandbox.ts)（禁写入 `runtime/harness-home` 或 `research-workspace`）；正常路径禁弹审批，禁 `approval: never` 消弹（[approval-ux.md](docs/contracts/approval-ux.md)）。
