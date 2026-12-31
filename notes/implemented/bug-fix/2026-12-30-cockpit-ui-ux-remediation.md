# Agent Note: 驾驶舱全量 UI/UX 审计修复与不变量边界（Wave 1–4）

Status: implemented

## Problem

两轮全界面实机扫描（Round 1 活工作区 S01–S10 78 张截图 + Round 2 隔离沙箱动态/HITL/打印/英文 27 张截图，共计 105 张实机证据）证实，在原有自动化门禁全绿的情况下，研究驾驶舱仍存在 53 项实证问题：

1. **事实诚信与跨会话隔离漏洞**：`review/readiness.json` 校验失败（`invalid`）被折算成「缺席」并向用户泄露 Agent SOP 指令；单版 `final/vN.md` 无法回退读取同目录合法的 `final/brief.json`；状态页在断流或终稿缺失并发时仍输出「自主推进 / 无需操作」与 `criticHealing`；从 Hub 打开孤儿/`_abandoned` 档案会与当前活跃会话右栏生成同名「终稿」页签且无只读警示；历史 v2 `delivered.json` 被统一判成 `invalid` 红错。
2. **宿主槽位、快捷键与安全边界**：输入框默认占位语沿用上游编程助手文案，全局快捷键 `Primary+Shift+U` 与 DSH `0.3.0-rc.4` `ui-workspace` 的 `session.toggleRead` 在全部 4 套 profile 冲突导致失效；多 HTML 终稿切版会连带重读主报告；浏览器验收探针对中文「预览版说明（0.2 版本）」非叶子标题与 `aria-labelledby` 模态存在假绿与误点全页 `Continue` 的风险；`client-load.entry.ts` 维护了与 `browser-tripwire.ts` 脱节的本地 `benignAbort` 白名单。
3. **只读上游边界混淆**：`remote-connection` 设置入口、`/api/changes.summary` 404、`ui-chat` 宽表裁切与折叠摘要重叠等现象归属只读 `vendor/dsh/`，若缺乏集中台账易误导后续会话添加脆弱 DOM CSS 补丁。

## Decision

在不修改只读 `vendor/dsh/`、不新增 `docs/contracts/client-ui.md §5.2` 私有 DOM CSS 接缝的前提下，固化以下长期规则与边界：

1. **`readiness.json` 五态真实分流与跨面透传**：`run-bundle-scan.ts` 不再把 `invalid` / `empty` 折叠为 `null`；`src/domain.ts`（`readinessOfSources`）与 `mcp/src/bundle/internal/bundle-inspector.ts` 同步透传 `declarationState` / `declarationDetail`（严禁 `null` 混用进 `DomainArtifactState`）；`readiness-declaration.ts` 只向用户报告可核验的判定冲突原因，不泄露 Agent SOP 修复指令；状态页对缺口卡单独披露 `evidenceGapCount`（`另含 {count} 份缺口记录`），已交付态 `TrackRail` 不再停留在 `current`。
2. **`brief.json` 单版回退与多版防冒充**：`briefTargetOf`（`src/lib/run/internal/final-target.ts`）仅在 `final/` 内存在唯一 `vN.md` 且无任何显式 `brief-v*.json` 时允许回退读取 `final/brief.json`；一旦存在多版本或版本冲突，仍返回 `null` 严禁跨版本冒充。
3. **状态页 Hero 逆境优先序**：`streamDead`、`finalMissing`、`hitlPending` 优先级严格高于常规推进态与 `reviewVerdict === 'fail'`；断流或终稿缺失期间不得输出「无需操作」，且 `criticHealingStateOf` 同步返回 `'none'`。
4. **孤儿 / 归档 / 已停放报告只读隔离（`D3=A`）**：从 Hub 打开无归属会话的报告允许在当前窗口预览，但必须通过 `ResearchFinalTitle` 与顶部 `final-readonly-context-banner` 明示来源与只读身份，与当前会话终稿物理区分。
5. **首屏收件台去重（`D2=A`；2026-12-31 已随 [方案 3A Note](../feature/2026-12-31-blank-start-screen-subtraction-and-collapsed-hitl.md) 整体退役）**：当时 `StartCard` 启用 `excludeInboxShown` 并通过 `inboxClickableSessionIdsOf` 排除收件台可点击卡片；2026-12-31 方案 3A 完整退役首屏收件台与 `StartCard` 最近研究条后，该去重机制已一并退场，`StartCard` 仍保持不对可变快照引用手写 `useMemo` 的 React Compiler 纪律。
6. **DSH `0.3.0` 公开槽位与无冲突快捷键**：输入框占位语经公开槽位 `conversation.input.placeholder`（`ResearchInputPlaceholder.tsx`）双语覆盖，零私有 CSS hack；`deepResearch.status` 改绑 `Primary+Shift+S`，避开 `ui-workspace` 对 `Primary+Shift+U` 的占用。
7. **沙箱 HTML 静态优先与免重载切换**：终稿 HTML 视图保持 `<iframe sandbox="">` 安全红线不变；多 HTML 时默认优先静态可读版（如 `report-v2.html`），并由 `final-bundle-state.ts` 的 `html-switched` 状态迁移与独立 abortable 控制器切换 HTML，不触发 `doc-reset` 重读主报告。
8. **历史 v2 回执兼容不削弱严格解码**：`src/lib/run/bundle.ts` 导出共享 `isLegacyDeliveredReceipt(raw)` 供 `runs-catalog.ts` 识别合法历史 v2 `{ bundle, version, files }` 回执，避免误报红错；主路径 `decodeDeliveredReceipt` 保持严格校验，且 `gate.status === 'FAIL'` 与坏 JSON 仍明确拒收。
9. **Web `remote-connection` 例外与上游边界台账（`D1=A`）**：保留桌面端自动隐藏的 Web 配对页，不修改四方禁用同步门禁；所有确认归属 `vendor/dsh/` `0.3.0-rc.4` 的只读现象集中登记于 [client-ui.md §6.1](../../../docs/contracts/client-ui.md#61-上游-dsh-030-只读边界观察台账)。
10. **单一浏览器噪声白名单与模态限定关闭**：`client-load.entry.ts` 删除本地 `benignAbort`，统一调用 `checks/lib/harness/browser-tripwire.ts` 的 `isBenignBrowserHttpNoise`（仅放行只读 `workspaceFiles/(list|read|stat)` `net::ERR_ABORTED` 与非 git `changes.summary` 404，写请求取消必判红）；`checks/lib/shared/web-ui-nav.ts` 将非叶 `h1,h2,h3` 与关闭钮查找严格限定在命中 `[role="dialog"], [aria-modal="true"]` 内，命中模态时绝不回退全页点击同名 `Continue`/`继续` 按钮。

## Alternatives considered

- **为打开孤儿 / `_abandoned` 报告自动新建空白会话（`D3=B`）**：可物理避开当前右栏，但每次只读浏览都会在工作区制造垃圾空会话。否决，改用显式标题与顶部只读隔离警示带（`D3=A`）。
- **用私有 DOM CSS 隐藏上游编程助手占位语**：违反 `docs/contracts/client-ui.md §5.2` 禁止新增宿主私有 DOM CSS 接缝的约束，且随上游 class 改名即失效。否决，改走官方 `conversation.input.placeholder` 公开槽位。
- **在 `cordis.patch.yml` 禁用 `remote-connection`（`D1=B`）**：会切断 Web 端局域网/跨设备浏览器配对能力，且桌面端上游已自动隐藏。否决，保留并在合同 `§2.0`/`§6.1` 记录边界。
- **放宽 `decodeDeliveredReceipt` 直接吞掉历史 v2 或 `FAIL` 回执**：会把坏 JSON 与审查失败误报成正常交付，破坏真实性底线。否决，改用独立 `isLegacyDeliveredReceipt` 只在目录视图做兼容性判定。
- **保留 `client-load.entry.ts` 本地 `benignAbort`**：容易与共享 `browser-tripwire.ts` 漂移，产生双事实源与过宽豁免（违反 RS1/RS7）。否决，收敛为单源复用。

## Consequences

- **所得**：消除 5 项 P0/高危事实与串台漏洞及 40 余项 UI/UX/响应式/打印/英文/无障碍缺陷；`pnpm verify` 39/39 与扩充后的 `OBS-01` / `OBS-02` 真实 Chromium 冒烟直接锁死主要回归面；跨面消费者（`pack` / `domain.ts` / `mcp` / `checks`）保持单一事实源。
- **代价与约束**：`tests/fixtures/client-load-home/workspace/research-workspace/archive/drt_obs02-*` 因仓根 `.gitignore:22` 忽略 `research-workspace/` 而采用 `git add -f` 追踪（`f-repo` 门禁仅禁根 `research-workspace/`）；`directory-browse-wiring.ts` 的 `canFallbackOnTimeout` 维持严格 fail-closed 探测（探测失败即报超时而不盲开弹窗）。

## Verification

- 构建与静态：`pnpm --filter dsh-deep-research-pack build && pnpm docs:gen && node tools/release/export-dist.ts`、`pnpm verify`（39/39）、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（0 clones，553 文件 / 131,849 行）、`pnpm release:check`（`OK version=0.4.28`）。
- 单元与负控：`pnpm test` 全量首轮 378/382 文件通过（3 处新断言与本地化文案不一致已修正，`host-capability-matrix.spec.ts` / `runs-view-ownership.spec.ts` / `web-ui-nav.spec.ts` 重跑 22/22 通过；未改动的 `mcp/tests/unit/service-idempotency.spec.ts` 并发负载时序断言单跑 57/57 通过）；另含 `final-lifecycle.spec.ts`、`start-card.spec.ts`、`status-state.spec.ts`、`brief-deck.spec.ts`、`brief-fold.spec.ts`、`browser-tripwire.spec.ts`、`hitl-resolver.spec.ts` 等负控。
- 真浏览器与干净室：`checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home`（含全部 7 条 `OBS-02` 断言）、`checks/smoke/cockpit-locale.entry.ts`（9/9）、`preset.e2e.ts`、`pack.e2e.ts`、`release.entry.ts --install-only`、`snapshot-replay.entry.ts --read-only --layers a,b`。
- 视觉前后复核：`runtime/ui-ux-full-audit/sweep-round2.ts`（`29/31` 到达，`shortcuts: { afterS: true, afterG: true, afterD: true }`、`directoryBrowseEscClosed: true`、`outsideClickClosedMenu: true`），实目审阅 `r2-en-01-landing.png`、`r2-en-07a-hub-runs.png`、`r2-en-08-mobile390.png`、`r2-14b-print-status.png`（2 处 MISS：`r2-en-02` 默认全自动→胶囊按设计隐藏；`r2-09-directory-browse` 在 UI-21 修复后 native 宿主不再误弹应用内目录弹窗，sweep 旧期望，非缺陷）。

## Deferred

- `UX-05` 交付胶囊 300ms HoverCard：因 `FinalToolbar` 已提供零 hover 直达「过程 → / 分屏」，本轮不新增悬停层。
- `UX-07` 极微文案残余（如字段省略说明 / 模板占位符自动全选）与移动端方法库内层 `[New]` 按钮折行，留待后续自然改动顺带收敛。
- `UI-30` 上游 `DisclosureRow` hover 箭头与 DSH `Toast` 定位，随上游 `vendor/dsh` 升 pin 复核。
- 双轴审查局限：本轮审查双子代理运行于单厂商模型，未做跨厂商复核；用户业务验收已于 2026-12-30 在重启后的活通道确认通过。

## Related

- 已结修复卡：`_backlog/_archived/settled_issues/2026-12-30-cockpit-ui-ux-remediation.md`
- 已归档调研：`_backlog/_archived/research/cockpit-ui-ux-full-audit/`
- 现行合同：[docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md)
