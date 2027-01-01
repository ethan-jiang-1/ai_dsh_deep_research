# Agent Note: 运行态压缩组补挂、离散 run-anchor 与运行态硬边界

Status: implemented

## Problem

Exp 5 与 v2 对抗复审（B1/B2/B4/M9）确认 DSH 0.2.2 升级后本包运行态存在四个真缺口：

1. 上游 `web-app/cordis.patch.yml` 在 Host 禁用了 `compaction-basic` / `command-compact` / `tool-result-pruner` 并下放到各 preset 的隔离 `compaction` `cordis:group`；本包当时 5 个研究 preset + 2 个 worker 一个都没挂，等于没有自动压缩与 `/compact`（0.4 后为 5 个研究 preset + 1 个 worker）。
2. 压缩替换历史后缺少稳定、离散、保 KV 前缀的运行态锚点；`research:manual` / `research:defaults` 不能盲加 `required: true`，否则会穿透 `minimal` 的 `includeRuntimeContext: false`。
3. `research-wave` 的 `workflow` 工具没有总 wall-clock 超时（该面已随 0.4 删除 workflow 退场）；非同参连续工具失败没有防自锁硬熔断。
4. `fetch-fallback` 把 `200 OK` 的反爬/挑战页/空壳当正常内容，且 `stream-fault.e2e.ts` 只覆盖 8/24 种 mock 故障。

## Decision

- **现行 6 个 preset/worker 全部挂隔离 `compaction` 组**：`presets/{lead,scout,analyst,critic,method-editor}.patch.yml` 与 `workers/research-worker.patch.yml` 各加 `cordis:group`（`isolate: { compaction, toolResultPruner }`），`compaction-basic.thresholdRatio = 0.6` + `retainTail: true`，保持 pruner `8192/4096/1024`；`package.json` 新增 3 个 optional peers（`dsh-command-compact` / `dsh-compaction-basic` / `dsh-compaction-tool-result-pruner`），`render-overlay` 刷新。2026-12-14 初版为 7 个；0.4.0-rc.2 删除 `research-wave` 后为 6 个，并因上游把旧尾保留默认改成 checkpoint 引用而显式保留旧尾形态。
- **离散 `research:run-anchor`**：新增 `src/lib/events/run-anchor.ts`（完整 JSDoc）只格式化 `slug/phase/hitlKind/deliveredPath/readiness`；`readiness` 是**离散交付位**（`delivered`/`not-delivered`，不是 Critic readiness PASS/FAIL）。`src/index.ts` 以 `resolveAssemblyCaller` + 盘上动态 preset/worker 集合判定深研调用者（`method-editor` 按非研究角色排除），用 `foldResearchRunEvents`（同源 `applyResearchRunEvent` + `projectResearchRunView`）折算当前会话，注册 `{ name:'research:run-anchor', order:207, interpolate:false, required:true }`；压缩后重发由 DSH `RuntimeContextProjection` 完成，`required:true` 只保证被 `includeRuntimeContext:false` 抑制时仍保留；非深研 preset/worker、无会话或 `slug === null` 返回 `''`。`src/content/index.ts` / `src/defaults/index.ts` 保持不加 `required: true`。
- **`research:run-anchor` 调用者门**：`runAnchorForCaller` 显式排除方法库共创角色 `method-editor`（其不是研究 run 消费者）；非研究/未绑定/无会话严格返回空串。
- **`guards` 硬边界**：`policy.ts` 新增 `ToolFailureStreakTracker`（WeakMap 按 Agent 隔离，warn=4/block=8，`isDeepResearchGuardError` 豁免，成功与人类消息清零）；`guards/index.ts` 在 `tools.guard`、`tools/post-execute`、`agent/pre-step`（`source.kind === 'user'` 清零）接线，HMR teardown 释放全部 listener。达到 8 次由 guard 返回 `TOOL_FAILURE_CIRCUIT_OPEN`；第 4 次只写 `ctx.logger.warn`（**不注入模型上下文**，避免改变既有 snapshot replay 的事件脊柱）。2026-12-14 初版另有 `DEFAULT_WORKFLOW_TIMEOUT_MS = 600_000` 与 `tools/execute` 的 workflow 超时包装；0.4.0-rc.2 删除 workflow 后该面一并移除。
- **`fetch-fallback` 200 OK 只报不绕**：`policy.ts` 新增 `detectBlockedShell` / `softBlockedNotice`（Cloudflare/CAPTCHA 标记仅在可见文本 <800 时生效；HTML 无可见文本判空壳；长文提及 Cloudflare 不误杀）；`orchestrate.ts` 在本地 200 结果进入状态回退前检查，命中只写 `soft_blocked` warn 并前置告警，**绝不调用 `deps.api`**。
- **`stream-fault.e2e.ts` 扩至 12 类**：新增 `connection_reset` / `stream_disconnect` / `empty` / `service_unavailable`，以真 `llm-retry` 验证 `TRANSPORT` / `TRANSPORT` / `EMPTY_RESPONSE` / `SERVER` 重试成功且零 `turn/end` error、`dead=false`。

## Alternatives considered

- **给 `research:manual` / `research:defaults` 加 `required: true`**：否决——B2 规则明确会把 ~3,200 token 研究手册穿透 `includeRuntimeContext:false` 污染 `minimal`；只给有调用者门与空串退出的 `research:run-anchor` 加。
- **把 compaction 留在 Host**：否决——上游 0.2.2 的既定归属是 preset 隔离；Host 写回会与 `web-app` 的 `disabled` 冲突且无法按 Agent 组合。
- **第 4 次失败注入模型可见的 `additionalContexts` 警告**：否决——实测会改变既有 snapshot replay 的 `agent/inbox/spliced` 脊柱与注入种类覆盖；改为 logger 告警 + 第 8 次 guard 熔断，既保留 warn/block 语义，也让 `--read-only --layers a,b` 保持绿。
- **用裸 `cloudflare` 关键字判挑战页**：否决——长文技术讨论会误杀；改用挑战页特征 + 可见文本长度 + HTML 空壳三条件。
- **硬编码深研 preset 清单 / 只看 `agentPreset` header**：否决——会与盘上 `presets/`、`workers/` 漂移；调用者判定复用了 `resolveAssemblyCaller` 与动态枚举。

## Consequences

- **值级调参边界（诚实标注）**：`thresholdRatio: 0.6` + `retainTail: true` 的配置加载、隔离挂载与压缩后重发结构已由真挂载/投影证明；0.4 新增的压力默认头寸与 `TargetPressureConfigError` 边界由模型矩阵直测（见 [0.4 迁移 Note](../process/2027-01-01-vendor-pin-bump-040rc2.md)）。**真实长程对话的实际溢出减降与压缩摘要质量未在本机用真模型长跑量化**，`token-meter` 对本包中文资产的低估也不因本变更自动修正。
- **snapshot replay 保真**：第 4 次连续失败的警告只走 logger，不写入模型上下文；`snapshot-replay --read-only --layers a,b` 在隔离镜像上 ALL PASS，既有录制脊柱/注入种类无需重录。
- **可观测性**：第 8 次后 guard 拒绝带 `DeepResearchGuardError/TOOL_FAILURE_CIRCUIT_OPEN`；成功调用或人类消息会清零，不永久锁死会话。
- **验证面扩大**：`run-anchor.spec.ts` 4 测、`tool-failure-streak.spec.ts` 1 测、`guards-effect.spec.ts` 新增 workflow/连败/人类清零/HMR dispose 4 测、`fetch-fallback.spec.ts` 新增 3 测、vendor `preset-switch` 新增 compaction 矩阵 1 测。

## Verification

以下为 2026-12-14 当时的验证记录（当时仍有 7 个 preset/worker 与 workflow 超时）；0.4.0-rc.2 后的现行证据见 [迁移 Note](../process/2027-01-01-vendor-pin-bump-040rc2.md)。

- **真实边界**：`DSH_SMOKE_REAL=1 preset.e2e` 5 角色 + 2 worker 全挂载绿（pluginInventory 零 broken preset）；`method-library-tool.e2e` 绿；`pack.e2e` 全绿；`release.entry --install-only` 全绿；`lifecycle.entry` 全绿；`snapshot-replay --read-only --layers a,b` 在隔离 `runtime/snapshot-home` 镜像 ALL PASS（主 home 被在飞 run 通道持有，未打断它）；`stream-fault.e2e` 12/12 绿；`fetch-fallback.e2e` 4/4 绿（#4 用 deps.local/resolveHost 注入以保持 BUG-794 公网安全边界）。
- **单测/边界**：`vitest run --project spec tests/pack/contract/run-anchor.spec.ts` 4 passed；`tests/pack/guards/tool-failure-streak.spec.ts` 1 passed；`tests/pack/guards/guards-effect.spec.ts` 22 passed（含 30ms workflow 超时、连败熔断、人类清零、HMR dispose）；`tests/pack/fetch-fallback/fetch-fallback.spec.ts` 13 passed（含 200 挑战页 apiCalled=0、>1500 字长文负控）；`tests/vendor/preset-switch.vendor.spec.ts` 3 passed（含 7/7 compaction 配置 + `resolveConfig`）。
- **真实红→绿**：第 4 次失败把 `additionalContexts` 注入模型时，`snapshot-replay` 的 scout 在 A·spine（多出 `agent/inbox/spliced`）与 B·coverage（新增未记录注入 `deep-research-guard`）转红；改为 `ctx.logger.warn`、保留第 8 次 guard 熔断后，5 场景 `--read-only --layers a,b` ALL PASS。
- **环境边界**：`pack.e2e` 在本机需 `npm_config_cache=runtime/npm-cache` 规避 root-owned 的旧 npm cache（非产品缺陷）；`snapshot-replay` 使用隔离 home 以避开在飞 run 通道的 home 锁。
- **L0**：`pnpm test` 382 files / 2946 tests passed；`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm docs:check` 绿；`node checks/verify/verify.ts` 提交前统一复跑（Note 与卡同变更）。

## Related

- [Issue 4 结算卡](../../../_backlog/_archived/settled_issues/2026-12-14-runtime-compaction-anchor-and-hard-guards.md)
- [Presets 合同 §8.6](../../../docs/contracts/presets.md)
- [架构合同](../../../docs/architecture.md)
- [运行态 deep-dive 调研](../../../_backlog/_archived/research/single-agent-harness-borrowing/2026-12-14-runtime-harness-deep-dive.md)
- [验证宪法](../../../docs/testing.md)
