# Agent Note: 壳核分离（白名单作用域与无头 `core.patch.yml`）及 `sdk-preset` 无头自动化 Pilot

Status: implemented

## Problem

`dsh-deep-research-pack` 原先默认以单插件姿态独占整个 Web profile（`cordis.patch.yml` 混含 25 条 UI 禁用行、`research-startup`、`default: lead`、全局 `web` 覆写与 `permission` 删档），并在运行时隐含三处耦合：
1. `manual-filter.ts` 采用黑名单（仅排除 `method-editor`），任何外部或未知 preset（如 `deals`、`standard`）都会被注入研究手册。
2. `guards/index.ts` 与 `src/index.ts` 未按研究预设白名单短路，共住或跨插件场景下外部 preset 会被深研连败熔断与标题兜底接管。
3. HITL 卡片细粒度分类（`hitl1_intake` / `hitl1_plan` / `hitl2_delivery` / `clarification`）未暴露给外部服务复用，且尚无零真模型、无人工介入的真实 `dsh --profile deep-research-sdk` 运行时验证，无法证明无头装载、`timeout: -1` HITL2 拆弹与 L2 `disposed → session/resume` 断点续跑在 DSH `0.3.0-rc.4` 下成立。

## Decision

- **盘上派生单一预设真源与严格白名单隔离（[research-presets.ts](../../../packages/deep-research-pack/src/host/research-presets.ts)）**：
  - 从盘上 `presets/*.patch.yml` ∪ `workers/*.patch.yml` 动态枚举受管预设集，零硬编码角色名；
  - [manual-filter.ts](../../../packages/deep-research-pack/src/content/manual-filter.ts) 改为严格白名单，外部/未知/空预设（含 `deals`、`standard`、`method-editor`）返回空串；
  - [guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) 在 4 处工具钩子入口对外部根及其子代理短路，同时识别顶层受管研究根（`lead`）派生的未来新角色队友继续受守卫约束；[src/index.ts](../../../packages/deep-research-pack/src/index.ts) 冷/热会话标题兜底同步跳过外部预设。
- **非插件纯辅助导出 `./hitl`（[hitl.ts](../../../packages/deep-research-pack/src/hitl.ts)）**：
  - 在 [research-projection.ts](../../../packages/deep-research-pack/src/lib/events/research-projection.ts) 新增 `classifyHitlCard` 四态分类（结构化 `question.id` 优先 + 锚定选项文案回落，未知一律返回 `'clarification'`），原 `hitlKindFromArgs` 委托它保持零重复正则；
  - 遵循 Cordis 函数插件入口零额外值导出铁律（`semantic-guardrails.test.ts`），通过独立子路径 `./hitl` 导出 `classifyHitlCard` 与 `HitlCardKind`，并同步类型闭包与 `pack.e2e` 9 入口严格 `NodeNext`（`skipLibCheck: false`）校验。
- **无头内核配置层 `core.patch.yml`（[core.patch.yml](../../../packages/deep-research-pack/core.patch.yml)）**：
  - 仅保留无头运行必需 Host 行（禁用 `skill-office`、开启 `fs-observation-policy`、`session-query-sqlite`、`llm-deepseek` 重试策略及 `research-{fetch-fallback,content,defaults,client,guards}`），剥离全部 UI 禁用行、`research-startup`、`default: lead`、全局 `web` 与 `permission` 删档；
  - 独立 `deep-research-sdk` profile 的 `dsh.profile.bundles` 保持官方 3 项（`dsh-base` / `dsh-sdk-app` / `dsh-sdk-preset`），将 `dsh-deep-research-pack` 放进 profile `dependencies`（由 `installedProfilePackageNames` 解析），通过多 `--patch` 叠加 `core.patch.yml` + 7 个 preset/worker patch + 独立运行 overlay（设 `default: lead` 并禁用 `action-cards` / `creation-recommendations` / `plugin-recommendations`）。
- **零人工、keyless 真实 DSH SDK Pilot（[scripted-messages-mock.ts](../../../checks/lib/harness/scripted-messages-mock.ts) + [sdk-preset-hitl-pilot-probe.ts](../../../probes/behavior/sdk-preset-hitl-pilot-probe.ts)）**：
  - 用 ~190 行纯 `node:http` 脚本化 Anthropic Messages SSE Mock（监听 `127.0.0.1:0`，经 `DEEPSEEK_BASE_URL` 接管 `llm-deepseek`）驱动真实 `dsh --profile deep-research-sdk` 子进程，一次实证 C1 无头零告警、C2 HITL1-A/HITL1-B/HITL2 拆弹、C3（N12）提前 `present` 被真 `deep-research-guards` 拒绝、C4（N8）越界写盘被 `fs-sandbox` 与 `[guard:no-sandbox-escalation]` 双拦截、C5（N5）L2 `disposed` 关进程确认 OS PID `ESRCH` 且零额外 LLM step 后由全新进程 `session/resume` 收口。

## Alternatives considered

- **在 `src/index.ts`（`.` 入口）直接再导出 `classifyHitlCard`**：触发 `semantic-guardrails.test.ts` 的 Cordis 函数插件入口零额外运行时值导出约束；改用非插件独立子路径 `./hitl` 保持入口职责纯净并使公开发布类型闭包仅增加 1 个极简 `lib/types/hitl.d.ts`。
- **把 `dsh-deep-research-pack` 写进 `deep-research-sdk` 的 `dsh.profile.bundles`**：会自动激活完整 Web 壳 `cordis.patch.yml`，触发 28+ 条 UI 落空告警及 `research-startup` 悬空等待 `sessionController`；改走 `dependencies` + 多 `--patch` 叠加 `core.patch.yml` 实现零告警无头启动。
- **L2 挂起时回复 `user-question/ask` `{ cancelled: true }`**：经实测负控（N5）证实 `{ cancelled: true }` 会把 `ASK_CANCELLED` 作为工具错误喂回活进程 Lead，触发 `step + 1` 额外 LLM 调用；改走 `disposed` 直接关闭子进程并确认 `ESRCH`，待外部答复后再新起进程 `session/resume`，实证零多余 LLM step。

## Consequences

- 人类独立 Web 壳 `cordis.patch.yml` 零改动、零退化（`preset.e2e` 5 角色 + 2 worker 全真挂载、`release.entry --install-only` 干净室安装验收、`pack.e2e` 103 条目 publint/NodeNext 全部通过）。
- N1（手册白名单）、N2（guards 与标题兜底外部预设短路）、N5（`{ cancelled: true }` 泄露额外 LLM step）、N8（越界写盘与提权双拦截）、N12（提前 `present` 被真 `validatePresentGuard` 拒绝）均完成真红 → 真绿实证。
- 临时探针 [sdk-preset-hitl-pilot-probe.ts](../../../probes/behavior/sdk-preset-hitl-pilot-probe.ts) 将在 Phase 1 落地 MCP 契约冒烟（`sdk-wire` 套件）时吸收退役。
