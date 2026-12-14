---
status: 已结
opened: 2026-12-14
---

# 推敲：运行态原生挖潜——Preset 隔离 compaction 组补挂、离散 run-anchor 与硬边界补位（Issue 4）

> 立卡：2026-12-14 ｜ 状态：已结（2026-12-14 交付验证全绿；去向 implemented — [Note](../../../notes/implemented/feature/2026-12-14-runtime-compaction-anchor-and-hard-guards.md)） ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/feature/2026-12-14-runtime-compaction-anchor-and-hard-guards.md)（交付与卡关闭同变更；技术验收与四层证明：agent）

**问题与期望结果：** 经 Exp 5 实证与 v2 对抗复审（B1/B2/B4/M9）发现当前运行态存在四项真缺口：① 升至 DSH 0.2.2 后，上游 `web-app/cordis.patch.yml` 在 Host 禁用了 `compaction-basic` / `command-compact` / `tool-result-pruner` 并下放到各 preset 的隔离 `compaction` `cordis:group`，而本包全部 7 个 preset/worker 当前未挂载该组（相当于目前完全没有自动压缩与 `/compact`），且 `token-meter` 对本包中文资产低估 `1.49×–2.56×`；② 缺少压缩后不漂移、保 KV 缓存的离散态 `research:run-anchor`；③ `research-wave` 使用的 `workflow` 工具原生无总体超时，且非同参连续工具失败缺防自锁硬熔断；④ `fetch-fallback` 对 `200 OK` 反爬/挑战页空壳缺少 fail-loud 标识，`stream-fault.e2e.ts` 仅覆 `8/24` 种 `llm-mock-server` 故障。期望全部复用 DSH 原生边界实现补位（严禁绕过反爬/验证码、严禁污染 `minimal` 预设、严禁动 `vendor/dsh/`）。
**当前情况：** 前置调研 [single-agent-harness-borrowing](../../research/single-agent-harness-borrowing/README.md) 已完成并经复审修清全部 Blocker（B1/B2/B4/M9）。
**未决问题：** 压缩阈值 `thresholdRatio: 0.6` 属于值级调参，其加载配置与重发行为可无密钥证明，长程真模型防溢出效果需如实标注「值级调参由挂载/配置/回放证明结构与机制，真实长程溢出减降待真模型 run 观测」。
**下一步：** 按 `## 方案与取舍` 实施、双端构建重渲染、通过全部 L1/Loader/Stream/Install/Snapshot 真实边界验证，并连同 owning Note 归档。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - 已核对 [docs/architecture.md](../../../docs/architecture.md)、[docs/contracts/presets.md](../../../docs/contracts/presets.md)、[docs/contracts/data-model.md](../../../docs/contracts/data-model.md)、[2026-12-06-vendor-pin-bump-022rc5 Note](../../../notes/implemented/process/2026-12-06-vendor-pin-bump-022rc5.md) 与 [workflow-adoption 否决 Note](../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md)。
  - **B1 规则**：必须按照 DSH 0.2.2 `standard.patch.yml` 规范在 5 preset + 2 worker 内挂隔离 `compaction` `cordis:group`，同 diff 补 `packages/deep-research-pack/package.json` 3 个 optional `peerDependencies`；顶层设 `thresholdRatio: 0.6`（不硬编码错误的 `deepseek-chat`/`deepseek-reasoner`），`tool-result-pruner` 维持 `8192/4096/1024`。
  - **B2 规则**：`research:manual`（`src/content/index.ts`）与 `research:defaults`（`src/defaults/index.ts`）**保持不加 `required: true`**（防止 ~3,200 token 研究手册泄露进 `minimal`）；只有 `research:run-anchor` 带 `required: true` 且非深研 preset 或未绑定 `slug` 严格返回 `''`。
  - **B4 / M9 规则**：`workflow` 超时经 `guards/index.ts` `ctx.on('tools/execute')` 包装 `exec.signal` 实现；连败熔断用 `WeakMap<Agent>` 隔离并跳过自身 `DeepResearchGuardError`、成功/人类消息清零；`200 OK` Turnstile/CAPTCHA 挑战页**绝不调用第三方 API 绕过反爬**，只写 `soft_blocked` fail-loud 警告。

## 方案与取舍

1. **按 DSH 0.2.2 规范补挂隔离 `compaction` 组（B1）**：
   - 在 `packages/deep-research-pack/package.json` `peerDependencies` 与 `peerDependenciesMeta`（`optional: true`）增加 `@deepseek-ai/dsh-command-compact`、`@deepseek-ai/dsh-compaction-basic`、`@deepseek-ai/dsh-compaction-tool-result-pruner`；
   - 在 `presets/{lead,scout,analyst,critic,method-editor}.patch.yml` 与 `workers/{research-worker,research-wave}.patch.yml`（先核 `command-compact` 在无 `commands` 服务时的安全性）挂隔离 `compaction` `cordis:group`，设置 `thresholdRatio: 0.6` 与 `8192/4096/1024`，运行 `render-overlay` 并在 `tests/vendor/` 验证真配置解析与 `preset.e2e` 真挂载。
2. **基于 `researchRun` 投影的零猜测离散 `research:run-anchor`（B2 + M9①）**：
   - 新增 `packages/deep-research-pack/src/lib/events/run-anchor.ts`（带完整 JSDoc）仅格式化离散字段（`slug`/`phase`/`hitlKind`/`deliveredPath`/`readiness`，绝不写时间戳/字节数）；
   - 在 `src/index.ts` 注册 `research:run-anchor`（`order: 207, interpolate: false, required: true`），利用与 `researchRunProjectionDefinition` 同源的 `applyResearchRunEvent` + `projectResearchRunView` 折算当前会话（非深研 preset 或 `slug === null` 返回 `''`），并用 DSH 真 `RuntimeContextProjection` 验证稳定步 `undefined`（KV 保真）与压缩后自动重发。
3. **`workflow` `tools/execute` 超时包装与防自锁连败熔断（B4 + M9②）**：
   - 在 `src/guards/policy.ts` 新增 `ToolFailureStreakTracker`（排除 `isGuardError`，成功即归零，`warn=4` / `block=8`）与 `DEFAULT_WORKFLOW_TIMEOUT_MS`；
   - 在 `src/guards/index.ts` 以 `WeakMap<Agent>` 按会话隔离追踪并在 `ctx.tools.guard` / `tools/post-execute` / `agent/pre-step`（人类插话清零）接线，同时挂 `ctx.on('tools/execute')` 对 `exec.name === 'workflow'` 挂载 `AbortSignal.timeout` 并在 `finally` 还原 `exec.signal`（HMR teardown 完整释放全部 listener）。
4. **`200 OK` 反爬/空壳只报不绕 + `stream-fault.e2e.ts` 扩面（M9③）**：
   - 在 `src/fetch-fallback/policy.ts` 增加 `detectBlockedShell` 与 `softBlockedNotice`（只匹配 Cloudflare/CAPTCHA 挑战页与空壳正文，确保长篇技术文章谈论 Cloudflare 零误杀）；
   - 在 `src/fetch-fallback/orchestrate.ts` 命中 `detectBlockedShell` 时只发 `warn` trace 并注入 fail-loud 警示，**绝不调 `deps.api`**；
   - 在 `checks/smoke/stream-fault.e2e.ts` 补齐 `connection_reset`、`stream_disconnect`、`empty`、`service_unavailable` 四种真实 SSE 故障与重试恢复校验。

## 判据形状

- 权威事实：`presets/*.patch.yml` & `workers/*.patch.yml` `compaction` 组、`src/lib/events/run-anchor.ts` & `src/index.ts`、`src/guards/{policy,index}.ts`、`src/fetch-fallback/{policy,orchestrate}.ts`、`checks/smoke/stream-fault.e2e.ts`。
- 读取方：DSH Loader / `preset.e2e` / `pack.e2e` / `release.entry` / `lifecycle.entry` / `snapshot-replay.entry`、`RuntimeContextProjection`、`ToolRuntime`、`fetchWithFallback`。
- 坏输入：非深研或未绑定会话调用 `research:run-anchor` → 必须输出空串；连续触发 `DeepResearchGuardError` → 熔断计数器不得增长；`workflow` 超时 → 返回超时 `isError` 结果；`200 OK` Turnstile 页面 → 必须标注 `soft_blocked` 且 `deps.api` 调用数为 `0`；正常 >1500 字含 Cloudflare 词技术长文 → 放行无告警。
- 旧形态：补挂缺失的 `compaction` 隔离组；`research:manual` 不变；无新存储域、无新工具。
- 反证：全部新特性先跑红用例再实施转绿，并经真实 `build` + `preset.e2e` + `snapshot-replay` + `stream-fault` + `pack.e2e` + `release.entry --install-only` + `lifecycle.entry` 实证。

## 验收标准

| 编号 | 做成什么样 |
|---|---|
| A1 | 全部 5 preset + 2 worker 按 DSH 0.2.2 规范挂载隔离 `compaction` 组（`thresholdRatio: 0.6`，`tool-result-pruner` 保持 `8192/4096/1024`），`package.json` 增补 3 optional peers，`render-overlay` 刷新，真 `resolveConfig` 与 `DSH_SMOKE_REAL=1 preset.e2e.ts` 全绿 |
| A2 | `research:run-anchor` 在真 DSH `RuntimeContextProjection` 验证稳定步 `undefined`、压缩替换后自动重发、非研究/未绑定返回 `''`；`research:manual` 未泄露进 `minimal` |
| A3 | `guards/` `workflow` `tools/execute` 超时包装与 `ToolFailureStreakTracker` 防自锁/成功清零/人类消息清零/HMR dispose 全部单测全绿 |
| A4 | `fetch-fallback` 对 `200 OK` 挑战页只报 `soft_blocked` 且 `apiCalled === 0`，长文负控零误杀；`stream-fault.e2e.ts` 12 类行为全绿；`pack.e2e`、`release.entry --install-only`、`lifecycle.entry`、`snapshot-replay --read-only --layers a,b` 与 L0 全绿 |
| A5 | `notes/implemented/feature/2026-12-14-runtime-compaction-anchor-and-hard-guards.md`（诚实标注值级调参实证边界）成立并挂入 `docs/contracts/presets.md` 与 `docs/architecture.md`，本卡翻 `已结` 同变更归档 |

## 关闭条件

A1–A5 全绿 + 真实边界全跑通过 + Owning Note 成立并原地挂链 + 本卡翻 `已结` 同变更归档进 `_backlog/_archived/settled_issues/`。

> 归档：2026-12-14
