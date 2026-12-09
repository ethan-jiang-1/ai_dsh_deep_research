# Agent Note: vendor pin 升至 dsh-v0.2.2-rc.5 与 dsh-deep-research-pack 0.4.0 架构迁移

Status: implemented

归宿：`vendor/dsh` submodule 升至官方 tag `dsh-v0.2.2-rc.5`（`9c2670d3bc`）；`dsh-deep-research-pack` 发版 `0.4.0`（`engines.dsh: ">=0.2.2-rc.5 <=0.2.2"`、`engines.node: ">=24.9.0"`），原生拥抱 DSH 0.2.2 具名 `subagent` + 内置 Agent Teams 并退役 `agent-team-profile`。

## Problem

DSH `0.2.2-rc.5` 移除了实验包 `@deepseek-ai/dsh-experimental-agent-team-profile` 与 `spawn_teammate`，把 Agent Teams 合流为会话级 opt-in 的原生能力（`dsh-base`/`dsh-web-app`），并同步调整了多项宿主与客户端契约：`SessionController.inspect` 迁移为 `sessionQuery.observeSession`、`sessionProjections.register` 改为异步并返回 `handle`（卸载后保留 `refs === 0` 用于 checkpoint）、`DeepSeekFetchApiOptions` 切换 `{ auth, guidance }`、`agentTeam` 投影移除 `members`、`fs-observation-policy` 默认关闭、新增全局 `skill-office`、以及 `web-search-credential-modes` 在无凭据时不注册 `web_search`。旧 `0.3.10` 在 `0.2.2-rc.5` 下编译、装配、运行与安装均不可用。

## Decision

1. **队友形态切换为 0.2.2 原生具名 `subagent(agent_preset=scout|analyst|critic)`**：不再复用 `0.2.1` 退役的 `spawn_teammate` 克隆 Lead 过渡模式；Lead 挂载 `tool-subagent-control`（`interrupt: true`），`scout`/`analyst`/`critic` 挂载 `tool-subagent-control`（`interrupt: false`）并运行各自独立 preset 组合与 `presets/<role>/skills`，回报地址统一为 `ROOT_AGENT_NAME = "lead"`（架构合同见 [docs/architecture.md](../../../docs/architecture.md)）。
2. **Host 仅对 `lead` 根会话自动开启 `team/mode`**：在 [src/index.ts](../../../packages/deep-research-pack/src/index.ts) 监听 `agent/created`（`origin !== 'subagent'`、`preset === 'lead'`、启动态或历史 0.2.1 无 `team/mode` 恢复态），尊重显式 `team/mode: { enabled: false }`，使 `method-editor` 与独立非 Lead 根会话保持零 Team 污染（由 [host-projection-plugin.spec.mjs](../../../tests/pack/contract/host-projection-plugin.spec.ts) 负控把守）。
3. **版本门锁定 `0.4.0` + `engines.dsh: ">=0.2.2-rc.5 <=0.2.2"`**：严拒 `0.2.1` 与 `0.2.2-rc.4` 以下，平滑承接 `0.2.2-rc.5` → `0.2.2` 正式版，严拦 `0.2.3-alpha.1` 及以上（合同见 [docs/contracts/release.md](../../../docs/contracts/release.md)，边界测试见 [host-compat.spec.mjs](../../../tests/pack/contract/host-compat.spec.ts) 与 [version-range.spec.mjs](../../../tests/pack/scripts/version-range.spec.ts)）；同步退役 `@deepseek-ai/dsh-experimental-agent-team-profile`，实现单包安装。
4. **写盘护栏与产品面净化**：在 `cordis.patch.yml` 显式保留 `fs-observation-policy`（`disabled: false`）保护多代理并发写 `drt_<slug>/`；禁用 `0.2.2` 新增全局 `skill-office`（`disabled: true`）同时保留 `office-kit` 右栏预览（出厂面契约见 [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md)）；在 `preset-surface.ts` 用 SlotCore `priority: -1` 仅遮蔽 `conversation.input.model.options` 的 `agent-team` 开关，保留 `ui-agent-team` 原生共享任务板。
5. **Client 成员发现收敛至 `subagentCatalog` + `useSessionStatus` / `subagentTiming`**：抽象纯函数核 `src/lib/events/team-members.ts`（单测见 [team-members.spec.mjs](../../../tests/cockpit/lib/events/team-members.spec.ts)），以 `subagentTiming.lastTurnCompleted === false` 承接失败态投影，屏蔽 `mode === 'external'` 的无意义 `follow` 并静默降级 `subagent/not-found` 历史已清理子会话。
6. **治理面洁癖**：`pin-agreement` 门禁豁免冻结归档 `_backlog/_archived/`（与历史 `notes/` 一致，纯函数正本落在 [gates-cases.mjs](../../../checks/lib/harness/gates-cases.ts) 并由 [verify-gates.test.mjs](../../../tests/checks/harness/verify-gates.test.ts) 守护；治理合同见 [docs/policy.md](../../../docs/policy.md) 与 [docs/reference/discipline-matrix.md](../../../docs/reference/discipline-matrix.md)）。

## Alternatives considered

- **在 `0.2.2` 上硬塞旧 `spawn_teammate` 兼容壳或继续让队友克隆 Lead**：违背上游合流方向，保留手工 `read SKILL.md` 与角色越权风险，拒绝。
- **放宽 `engines.dsh` 同时覆盖 `0.2.1` 与 `0.2.2`**：两代插件导出、Host API 与 Team 契约不兼容，强行兼容会产生双份运行时分支；改为冻结 `0.3.10` 服务 `0.2.1`、`0.4.0` 专供 `>=0.2.2-rc.5 <=0.2.2`。
- **禁用整个 `ui-agent-team` 插件**：会丢失原生 Subagents 面板共享任务板；改为保留 `ui-agent-team` 并仅遮蔽模型菜单中的开关项。
- **批量篡改 `_backlog/_archived/` 历史文档里的 `dsh-v0.2.1-rc.5` 过 `pin-agreement`**：破坏历史记录真实性；改为让门禁豁免冻结归档子树并补正反例单测。
- **同 diff 顺带迁移 `ctx.contextMenus` 与重写 `ResearchSidebarShell`**：`0.2.2` 官方明文保留现有外部菜单槽且零废弃告警，`sidebar.session.action` 仅 HOC 装饰无法接管主钮文案；留待后续独立专题，避免无关重构扩大风险面。

## Consequences

- **单包零 N2 实验依赖**：用户安装减负为单一 `dsh-deep-research-pack-0.4.0.tgz`（不再需要外部 `@deepseek-ai/dsh-experimental-agent-team-profile`），`doctor.mjs` 对升级自 `0.2.1` 的旧 profile 仅作只读遗留包卸载提示。
- **组合层 + guards 双层角色隔离**：`scout`/`analyst`/`critic` 队友原生运行各自独立 preset 组合（物理不含 `ask_user_question`/`create_goal`/`present`/`interrupt_agent`）并直载自身 skills，`method-editor` 零 Team 工具污染。
- **后续独立债项**：`sidebar.workspaces.session.menu.item` / `sidebar.right.tab.menu.item` 迁至 `ctx.contextMenus` 留待后续独立切片处理；`0.2.2` 正式版发布后可直接沿用 `engines.dsh: ">=0.2.2-rc.5 <=0.2.2"` 无需再发紧急补丁。

## 实际跑过的验证

- **L0 静态、构建与回归（全绿）**：
  - `bash tools/build/vendor-build.sh --clean`：exit 0，`vendor/dsh` 工作树零改动（`vendor-clean` 绿）
  - `pnpm build && pnpm typecheck && pnpm lint`：exit 0（765 文件 0 warnings / 0 errors）
  - `pnpm verify`：62/62 门禁全绿（含 `vendor-pin` / `vendor-clean` / `pin-agreement` / `align-ledger` / `surface-disabled-sync` / `row-deps` / `pack-deps` / `dist-tarball`）
  - `pnpm test`：`test:spec` 2202/2202 + `test:checks` 357/357 全绿
  - `pnpm test:vendor`：9/9 全绿（含 `bundle-composition` 与 `loader-composition`）
- **L1 / L2 真装配、真浏览器与安装形态（全绿）**：
  - `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts`：5 角色 + 2 worker 真挂载全绿、零 `office*` 技能污染
  - `node checks/smoke/fetch-fallback.e2e.ts`：4/4 通过（含 `0.2.2` `DeepSeekFetchApiOptions` 本地 mock server `Authorization: Bearer` 实证）
  - `node checks/smoke/doctor.e2e.ts`：ALL PASS
  - `node tools/channel/demo-showcase.ts --check`：CHECK PASS
  - `node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home`：63/63 真 Chromium 断言全绿（含模型菜单零 Team 开关暴露 DOM 实证；零 `pageerror` / 零 `console.error` / 零异常 HTTP）
  - `node checks/smoke/release.entry.ts --install-only` & `node checks/smoke/lifecycle.entry.ts`：ALL PASS（单包干净室装/启/卸闭环）
  - 实机全局 `dsh`（`0.2.2-rc.5`）隔离临时 `DSH_HOME` 安装 `_dist/安装手册.md` 同目录的 0.4.0 tarball（由 `node tools/release/export-dist.ts` 生成；tarball gitignored）+ `--dump-config` + `dsh-deep-research-doctor --install-only`：ALL PASS
- **快照证据层与真模型协作闭环（全绿）**：
  - `tools/record/record-role-fixture.ts` 在 `0.2.2-rc.5` 上重录全部 5 角色快照，实录工具面逐角色验证（`lead` 28 工具含 `team_task_*`/`subagent`/`interrupt_agent`；`scout`/`analyst` 16 工具；`critic` 20 工具；`method-editor` 7 工具零 Team 污染）
  - `node --import tsx/esm checks/smoke/snapshot-replay.entry.ts`：ALL PASS（5 场景 A/B/C 三层 58/58 项全绿）
  - `node checks/smoke/l4-lite.e2e.ts`：ALL PASS（全 5 角色含 `method-editor` 真模型响应 + `scout` `web_search` 真实工具调用）
  - `DSH_SMOKE_PORT=3169 node checks/smoke/team-preflight.e2e.ts`：ALL PASS（真模型 Lead 派生具名 `probe-scout` (`agent_preset=scout`) + `probe-analyst` (`agent_preset=analyst`) + `research-worker`，队友均原生挂载各自角色 preset 并经 `send_message({ agent: "lead" })` 回报闭环）
