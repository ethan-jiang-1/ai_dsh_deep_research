---
status: 待落地
opened: 2026-12-21
---

# 推敲：Phase 0 — 壳核分离（白名单作用域收口）与 `sdk-preset` 拆弹 HITL2 自动化 Pilot

> 立卡：2026-12-21 ｜ 状态：待落地 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：否
> 去向：implemented — `notes/implemented/architecture/2026-12-21-core-shell-decoupling-and-sdk-pilot.md`（计划路径，交付与 Note 同变更关闭；业务验收 owner：用户）

**问题与期望结果：** 要让 `dsh-deep-research-pack` 在不破坏人类独立 Web 体验的前提下，能被 `dsh --profile deep-research-sdk`（基于 `sdk-preset`）干净无警告地拉起并被 Phase 1 的 `mcp/` 服务驱动，必须先消除本包 5 处「假设独占整个 profile」的耦合，并用**零人工、无 API Key 的自动化 Pilot**（真 `deep-research-sdk` + `ScriptedMessagesSseServer`）实证 `lead` 挂载、Agent Teams 开启、HITL1/`timeout: -1` HITL2 拆弹、`validatePresentGuard` 校验与 `disposed → resumeSession` 断点续跑全链路成立。
**当前情况：** 已完成 DSH 0.3.0-rc.4 源码审计、12 轮红蓝对抗、两路独立中立审校与 T0–T4 零人工自动化测试设计，见研究题 [cross-plugin-service-architecture](../research/cross-plugin-service-architecture/README.md)。
**未决问题：** 无架构未决项；等待用户对本卡下达实施授权（`待落地` 不是实施授权）。
**下一步：** 用户确认授权后，按本卡方案与验收标准执行 Phase 0 改造并跑通 Pilot 自动化验证，作为 [Phase 1 卡](2026-12-21-phase1-root-mcp-service-and-auto-testbed.md) 的前置绿灯。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - 受影响合同页：[docs/architecture.md](../../docs/architecture.md)、[docs/contracts/presets.md](../../docs/contracts/presets.md)、[docs/contracts/run-forms.md](../../docs/contracts/run-forms.md)、[docs/contracts/approval-ux.md](../../docs/contracts/approval-ux.md)、[docs/testing.md](../../docs/testing.md)。
  - `notes/rejected/` 核对：无与壳核分离或 `sdk-preset` 冲突的否决项。
  - 既有门禁耦合核对（经红队源码实证）：
    - `checks/lib/repo/shipped-surface.ts:273-283`（`ALLOWED_TOP_LEVEL`）需登记 `core.patch.yml`；
    - `checks/smoke/pack.e2e.ts:326` 硬编码 `typeSpecifiers.length === 8` → **`classifyHitlCard` 从既有根入口 `src/index.ts`（`.`）再导出，不新增第 9 个带 `types` 的 export 子路径**，零破坏发布闭包；
    - `checks/verify/gates/b-pack.ts`（`row-deps`）与 `b-pack-deps.ts`（`yamlPatchFiles`）同步纳入 `core.patch.yml`；
    - `checks/verify/gates/b-pack.ts:288-303`（`role-list-sync`）禁止在 `tests/` 手写 ≥3 个角色名字面量数组 → 测试用例复用 `checks/lib/shared/roles.ts` 读盘枚举；
    - 新增 `probes/behavior/` 探针须写齐 6 个头注字段并跑 `node probes/_index.ts --write` 刷新 `probes/INDEX.generated.md`（该 Pilot 探针在 Phase 1 落地 `checks/smoke/mcp-contract.entry.ts --suite=sdk-wire` 后吸收退役）。
- **不在本卡范围（Out of Scope）：**
  - 不新增根目录 `mcp/` 与 `dsh-deep-research-mcp` 服务包（归 [Phase 1 卡](2026-12-21-phase1-root-mcp-service-and-auto-testbed.md)）；
  - 不新增剥离 `dsh.client` 的独立 `./host` 子路径（同进程 Web 共住属 Phase 2；无头 `sdk-preset` 下 `dsh.client` 根本不会加载）；
  - 不改 `vendor/dsh/` 任何文件；不改人类独立 Web 产品的 `cordis.patch.yml` 与 Orca UI 行为。

## 方案与取舍

1. **研究预设作用域严格白名单化（零污染其他 preset）**：
   - `packages/deep-research-pack/src/content/manual-filter.ts`：`shouldInjectManual` 改为基于盘上研究 preset/worker 名单的白名单（排除 `method-editor`）；任何未知/外部 preset（如 `deals`、`standard`）严格返回 `""`；
   - `packages/deep-research-pack/src/guards/index.ts`：在 `tools.guard`、`tools/pre-execute`、`tools/execute`、`tools/post-execute`、`agent/pre-step` 入口增加 `isResearchCaller(id)` 前置短路，非研究 preset 零开销透传；
   - `packages/deep-research-pack/src/index.ts`：冷/热会话标题兜底按研究预设白名单过滤；并从 `.` 入口再导出 `classifyHitlCard`（正本住 `src/lib/events/research-projection.ts`，区分 `'hitl1_intake' | 'hitl1_plan' | 'hitl2_delivery' | 'clarification'`）。
2. **导出无头内核配置层 `core.patch.yml`（按 DSH 真实 `localPackageNames` 装配）**：
   - 新增 `packages/deep-research-pack/core.patch.yml`（加入 `package.json` `exports` / `files` 与 `shipped-surface.ts` 白名单）：包含无头核心 Host 行（`fs-observation-policy`、`session-query-sqlite`、`llm-deepseek` 重试、`research-fetch-fallback`、`research-content`、`research-defaults`、`research-guards`、Host 半 `dsh-deep-research-pack`，以及 `- id: skill-office / disabled: true`），**不包含** 25 条 UI 禁用行、`research-startup`、`default: lead`、全局 `web` 强覆写与 `permission` 删档；
   - 独立 `deep-research-sdk` profile 的 `dsh.profile.bundles` **只保留官方 3 项**（`dsh-base`/`dsh-sdk-app`/`dsh-sdk-preset`），将 `dsh-deep-research-pack` 装在 `dependencies`（不入 `bundles`），启动时通过多 `--patch` 依次叠加 `core.patch.yml` + 7 个 `presets/workers/*.patch.yml` + 独立运行 overlay（设 `default: lead`、按需配 `web`、关闭 `sdk-app` 自带 `action-cards` / `creation-recommendations` / `plugin-recommendations`）。
3. **零人工、免 Key 自动化 Pilot（`ScriptedMessagesSseServer` + 真 `deep-research-sdk`）**：
   - 新增 ~100 行纯 `node:http` 的 `checks/lib/harness/scripted-messages-mock.ts`（监听 `127.0.0.1:0`，对接 `POST /v1/messages` + `DEEPSEEK_BASE_URL` 环境变量路由，突破 `dsh-llm-mock-server` 单一静态 tool call 限制）；
   - 新增 `probes/behavior/sdk-preset-hitl-pilot.probe.ts`（走 `e2e-sandbox` 隔离沙箱，keyless）：先注册 `approval/request`（越权 fail-closed `rejected`）与 `user-question/ask` 监听再 `initialize`，全自动验证：① `lead` 与 `session_search` 真实挂载且零 `skill-office` / 零 `research-startup` 警告；② HITL1-A → HITL1-B → `timeout: -1` HITL2 拆弹 → 真 `validatePresentGuard` 通过并写盘 `final/v1.md`；③ 负控：未 `PASS` 调 `present` 被真 `validatePresentGuard` 拒绝；④ L2 `suspend` 走 **`disposed` 关进程（验 OS PID 退出、零多余 LLM step、零 `goal` 续轮）→ `session/resume` 断点续跑交付**。

## 判据形状

- **权威事实**：研究预设成员集 = 盘上 `{presets,workers}/*.patch.yml` 枚举（不硬编码）；HITL 细粒度类型 = `classifyHitlCard`（结构化 `question.id` 优先 + 锚定文案回落，单源住 `research-projection.ts`）。
- **读取方**：`research-content`、`research-guards`、Host 标题对账与 Phase 1 `HitlResolver`。
- **坏输入**：未知/空/外部 preset → 白名单返回非研究身份（零注入、零拦截、零改名）；`classifyHitlCard` 遇缺失/未知文案 → 显式返回 `'clarification'`。
- **旧形态**：`manual-filter.ts` 原「未知 preset 默认注入」为单插件假设，直接替换并补非研究 preset 负例。
- **反证**：正负变异矩阵（复用 `checks/lib/shared/roles.ts` 枚举 × `{deals, standard, '', null}`）+ Pilot 真 `validatePresentGuard` 拒绝负例 + `disposed` 零多余请求负例（N1/N2/N3/N5/N8/N12）。

## 验收标准

| Behavior | Class | Input/state | Pass/fail signal | Negative/recovery | Evidence owner | Human judgment |
|---|---|---|---|---|---|---|
| 非研究 preset 零手册污染 | Deterministic logic | 盘上枚举全部研究 presets/workers（经 `checks/lib/shared/roles.ts`）× `{method-editor, deals, standard, '', null}` | 研究角色返回预期手册；非研究/未知/空全部严格返回 `""` | 负控 N1：`'deals'` 返回非空即红 | `tests/pack/` Vitest spec（`pnpm test`） | 无 |
| 非研究 preset 零守卫/熔断/标题干扰 | Deterministic logic + Orchestration | 真 Host `guards` 与 `index.ts` 分别以 `'deals'` 与 `'lead'` 触发 8 次工具失败、写操作与 `turn/end` | `'deals'` 全部透传且不被改名；`'lead'` 正常触发熔断、守卫与兜底命名 | 负控 N2：`'deals'` 触发熔断或被改名即红；`'lead'` 漏拦即红 | `tests/pack/guards/` + `tests/pack/contract/`（`pnpm test`） | 无 |
| `classifyHitlCard` 四态判型与根包再导出 | Deterministic logic | HITL1-A / HITL1-B / HITL2（中英与 id）/ 未知歧义问 / 畸形对象；从 `dsh-deep-research-pack` 根入口 import | 精确返回 4 态枚举，原 `hitlKindFromArgs` 兼容，且 `pack.e2e` `typeSpecifiers.length === 8` 保持通过 | 畸形/开放题误判为 `hitl2_delivery` 即红 | `tests/run/` 或 `tests/pack/` + `checks/smoke/pack.e2e.ts` | 无 |
| `core.patch.yml` 独立装载与人类 Web 壳零退化 | Orchestration | ① 真 Loader 验 `core.patch.yml`；② 人类 `cordis.patch.yml` 跑 `preset.e2e`、`client-load.entry`、`release.entry --install-only` | `core.patch.yml` 无 UI 禁用/无 `startup`/无 `default: lead`/无全局 `web` 覆写且已禁用 `skill-office`；人类 L0/L1/L2 全绿 | 往 `core.patch.yml` 混入 `ui-sidebar: disabled` 或漏白名单时 `pack.e2e`/`verify` 红 | `tests/vendor/bundle-composition.vendor.spec.ts` + `pnpm verify` + `preset.e2e` + `client-load.entry` + `release.entry` | 无 |
| 真 `deep-research-sdk` + `ScriptedMessagesSseServer` 全自动免 Key Pilot | Orchestration | 隔离沙箱 `runtime/smoke-workspace/e2e-mcp-*` + `listen(0)` Scripted Mock + 真 `dsh --profile deep-research-sdk`（`bundles` 仅官方 3 项 + 多 `--patch`） | ① 零 `research-startup` pending 警告、零 `skill-office`、`session_search` 真实在场；② 自动过 HITL1-A/B/`timeout: -1` HITL2 并落盘 `final/v1.md` + `§Decisions`；③ `disposed` 关进程验 OS PID 退出 + 零多余 LLM step + `resumeSession` 续跑交付 | 负控 N3/N5/N8/N12：未 `PASS` 调 `present` 被真 `validatePresentGuard` 拒绝；越权 `approval/request` 返 `rejected`；改回 `{ cancelled: true }` 时 Mock 抓到多余 step 报红 | `probes/behavior/sdk-preset-hitl-pilot.probe.ts`（keyless，同步登 `probes/INDEX.generated.md`） | 仅需用户确认 Pilot 绿灯后放行 Phase 1 |

## 关闭条件

- 上述 `## 验收标准` 全部机器项绿灯且负控（N1/N2/N3/N5/N8/N12）先红后绿留证完备；
- `source tools/env.sh && pnpm verify && pnpm test && pnpm typecheck` 全绿；
- 写出 `notes/implemented/architecture/2026-12-21-core-shell-decoupling-and-sdk-pilot.md` 并在同变更将本卡归档至 `_backlog/_archived/settled_issues/`。
