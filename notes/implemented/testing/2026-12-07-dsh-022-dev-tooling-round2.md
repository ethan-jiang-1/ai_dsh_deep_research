# Agent Note: 落地 DSH 0.2.2 原生开发、观测与测试第二轮「六件套」

Status: implemented

## Problem

在 DSH 0.2.2 第一轮「五件套」与 S1–S4 落地后（见 [第一轮五件套 Note](./2026-12-07-dsh-022-dev-tooling-adoption.md)），第三、四轮探索仍暴露出 `BUG-703..726` 等 P0/P1 逃逸缺陷。对全仓已归档缺陷与 `vendor/dsh`（`dsh-v0.2.2-rc.5` @ `9c2670d3bc`）做二次逐源对账后，定位出三类结构性盲区：

1. **第一轮留下的三处「半落地空壳」**：`assembled-client-boot` 仅加载单插件且用假 `sidebarRight` stub；`host-tool-pipeline` 用例 ③ 仅跑玩具工具而未挂载包内真实 Host 插件与 `fetchWithFallback`；`client-load` 断连场景对 Lexical 编辑器失效的 `fill()` 与缺失 `sessionBaselines` 对账，活 DOM 对比度、拖拽区五点透射及 `390×844` 移动端抽屉未覆盖。
2. **此前误判为不可复用的 `vendor/dsh` 原语缺席**：`CLIENT_SLOT_API` 槽位契约、零 Vitest 子模块下的 `TestClient` / `webApp` / `staticAccessPlugin` / `contextMenuHook`、真实 `ui-sidebar-right` 引擎、`ToolGuardDenial.info` 结构化守卫错误、无 Vitest `mountScriptedProvider` + `redactSessionSnapshotIds`、`publint` + `isBrowserBundleFormatFalsePositive`、`clearedProxyEnv()` 及运行态 `pluginInventory/list` / `--dump-config-schema` / `session-export.zip`。
3. **本仓源码真实隐患**：`packages/deep-research-pack/src/client/` 存在多处局域网纯 HTTP 下崩溃的 `crypto.randomUUID()` 调用、CSS 设计系统违例与 `research-graph/` 漏翻英文 UI 标签，以及未纳入静态守卫的 `insertText` / `openFinal` 会话归属旁路。

## Decision

在严守 `vendor/dsh/` 绝对零改动、保持 `node:test` + `tsx`（不迁 Vitest）、不引入新外部 npm 依赖与不增加慢冒烟总数的前提下，按三批落地第二轮「六件套」：

1. **Batch 1 — 静态哨兵、急症止血与真 Chromium 物理神谕（件 ② + 件 ③，`b517d381`）**：
   - **纯 HTTP UUID 安全生成与封禁**：新增 [packages/deep-research-pack/src/lib/shared/uuid.ts](../../../packages/deep-research-pack/src/lib/shared/uuid.ts)（`mintUuid()`）与 [tests/cockpit/lib/shared/uuid.spec.ts](../../../tests/cockpit/lib/shared/uuid.spec.ts)，替换客户端全部调用点，并在 [.oxlintrc.json](../../../.oxlintrc.json) 对客户端源码启用 `no-restricted-properties` 禁止 `crypto.randomUUID`。
   - **CSS 设计系统守卫与 UI 文案 AST**：补齐 [GraphVersionRail.tsx](../../../packages/deep-research-pack/src/client/research-graph/GraphVersionRail.tsx) 与 [NodeCard.tsx](../../../packages/deep-research-pack/src/client/research-graph/NodeCard.tsx) 在 [zh-cockpit.ts](../../../packages/deep-research-pack/src/client/locales/zh-cockpit.ts) / [en-cockpit.ts](../../../packages/deep-research-pack/src/client/locales/en-cockpit.ts) 的双语词条；清理安全 CSS 违例并通过 [design-system-contracts.spec.mjs](../../../tests/cockpit/client/design-system-contracts.spec.ts) 复用上游样式扫描与 UI i18n AST 守卫（为存量设计系统遗留项建立只降不升棘轮，显式豁免模型面 prompt 与技术标识）。
   - **四条编译期 AST 护栏**：在 [semantic-guardrails.test.mjs](../../../tests/checks/repo/semantic-guardrails.test.ts) 新增客户端禁根绝对 `/api/` 字面量、禁顶层值 import 可选 peer、`inputActions.insertText` 唯一预填入口守卫，以及 `openFinal` / `openEvidence` 禁止直接传裸 `props.sessionId`。
   - **修复并扩面 Chromium 活 DOM 神谕**：升级 [client-load-resilience.support.mjs](../../../checks/smoke/client-load-resilience.support.mjs)、[client-load-audit.support.mjs](../../../checks/smoke/client-load-audit.support.mjs)、[viewport-geometry.mjs](../../../checks/lib/harness/viewport-geometry.mjs) 与 [client-load.entry.mjs](../../../checks/smoke/client-load.entry.mjs)，覆盖五点透射 `isDraggableAt`、真实 Lexical 键入配两次 WebSocket `1012` 重连（`readyFrames` + `sessionBaselines` + `draft` 及输入框在场强制）、`390×844` 移动端抽屉（`[data-sidebar-opener]` 与抽屉 `transform` 就绪等待）、活 DOM 对比度底线（`>= 3.0`，支持 CSS Color 4 `color(srgb ...)` / `color-mix` 序列化与不可解析色 fail-loud）、焦点环可达、全屏拖拽带与冷启动 RPC 预算；该神谕首次实跑即捕获并推动修复 [styles.ts](../../../packages/deep-research-pack/src/client/contract/styles.ts) 中 `<Tag tone="success|warning">` 对比度缺陷。

2. **Batch 2 — 槽位对等、真宿主整壳共存与现场诊断四连击（件 ① + 件 ④，`f67af6ac`）**：
   - **槽位对等自动守卫**：新增 [slot-parity.vendor.spec.mjs](../../../tests/vendor/slot-parity.vendor.spec.ts)，直接导入上游 `CLIENT_SLOT_API` 对账本包 `keys.ts` 与取代侧栏 `research-sidebar-wiring.ts` 声明的全部子槽位与工厂接口。
   - **真宿主与真实右栏共存**：升级 [assembled-client-boot.spec.mjs](../../../tests/cockpit/client/assembled-client-boot.spec.ts) 与 `tests/cockpit/css-module-helpers.mjs`，移除假 stub，接入真实 `createSidebarRightController` / `createSidebarRightStore`、`TestClient`、`webApp`（全部活跃插件 + `reload`）、`staticAccessPlugin` 与 `contextMenuHook`。
   - **现场诊断四连击**：在 [live-incident-core.mjs](../../../checks/lib/analyze/live-incident-core.mjs) / [live-incident.mjs](../../../probes/analyze/live-incident.mjs)（及单测 [live-incident-core.spec.mjs](../../../tests/run/analyze/live-incident-core.spec.ts)）增加活跃控制面 `pluginInventory/list` 探询；在 [scene-capture.mjs](../../../probes/analyze/scene-capture.mjs) 与 [scene-pack.mjs](../../../checks/lib/analyze/scene-pack.mjs) 增加 `exportSessionZip`（按 DSH 0.2.2 `session/list` `{ _request: {} }` 优先拣选非空白 `sessionId` 调 `/api/session.export` 并附 404 可操作提示），并在 [exploratory-overlay.mjs](../../../checks/lib/harness/exploratory-overlay.mjs) 与 [boot-run-body.sh](../../../tools/channel/boot-run-body.sh) 仅于 `--inspector` 调试通道重开 `session-log-download`（出厂默认保持禁用）；在 [web-harness.mjs](../../../checks/lib/shared/web-harness.mjs)、[preset.e2e.mjs](../../../checks/smoke/preset.e2e.mjs)、[lifecycle.entry.mjs](../../../checks/smoke/lifecycle.entry.mjs) 与 [cold-start.entry.mjs](../../../checks/smoke/cold-start.entry.mjs) 增加启动诊断与 `pluginInventory/list` + `--dump-config-schema` 实检；在 [guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) 增加 opt-in `--inspector` 守卫命中遥测（`deep-research:guard`）。

3. **Batch 3 — 结构化工具守卫、实心 Host/Team/规模化核验、打包校验与 Nightly 升格（件 ⑤ + 件 ⑥，`9fc387cf`）**：
   - **结构化守卫与 `apply_patch` 防御**：[guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) 与 [guards/policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts) 返回原生 `ToolGuardDenial`（`{ reason, info: { name: 'DeepResearchGuardError', code } }`）并对称拦阻 `apply_patch` 多目标路径；[method-library-tool.ts](../../../packages/deep-research-pack/src/method-library-tool.ts) 规范化 `[ML_*]` 错误码；[guards-effect.spec.mjs](../../../tests/pack/guards/guards-effect.spec.ts) 补齐 `apply_patch` 与结构化错误码合同。
   - **填平 Host / 多代理 / 规模化交叉核验**：[host-tool-pipeline.spec.mjs](../../../tests/pack/contract/host-tool-pipeline.spec.ts) 挂载真实包内 Host 插件验证前缀稳定性与顺序无关性，并并入 `fetchWithFallback` 两腿编排；新增 [subagent-team-orchestration.spec.mjs](../../../tests/pack/contract/subagent-team-orchestration.spec.ts) 无密钥验证 `allowedAgentPresets` 路由、深度封顶、`mode: 'external'` 取消清理、守卫拦截与 `redactSessionSnapshotIds` 脱敏；拆分规模化多轮交叉核验与静默区跨态审计入 [bundle-scale-cross-check.spec.mjs](../../../tests/run/gates/bundle-scale-cross-check.spec.ts)；[snapshot-replay.entry.mjs](../../../checks/smoke/snapshot-replay.entry.mjs) 在 `--layers a` 即强制校验 `A·settlements` 全消费。
   - **打包、安装树、配置隔离与 Nightly 升格**：[pack.e2e.mjs](../../../checks/smoke/pack.e2e.mjs) 与 [bundle-composition.vendor.spec.mjs](../../../tests/vendor/bundle-composition.vendor.spec.ts) 共用 [publish-manifest.mjs](../../../checks/lib/repo/publish-manifest.mjs) 的 `isBrowserBundleFormatFalsePositive`，前者复用 `vendor/dsh` 已安装 `publint` 与 `NodeNext` `.d.ts` 显式扩展名检查；[release.entry.mjs](../../../checks/smoke/release.entry.mjs) 新增 `assertInstalledTree` 校验安装树 `node_modules` 零指向仓根 symlink；[bundle-composition.vendor.spec.mjs](../../../tests/vendor/bundle-composition.vendor.spec.ts) 增加 `!!js` 编译检查、解包 `- insert:` 的宿主与 preset `row.id` 平面隔离（带双负控）及 `isBrowserBundleFormatFalsePositive` 同构断言；[env-credentials.spec.mjs](../../../tests/run/channel/env-credentials.spec.ts) 对账 `clearedProxyEnv()` 全量键；[stream-fault.e2e.mjs](../../../checks/smoke/stream-fault.e2e.mjs) 扩至八类协议级 SSE 故障并与 [fetch-fallback.e2e.mjs](../../../checks/smoke/fetch-fallback.e2e.mjs) 一起升入 [.github/workflows/nightly.yml](../../../.github/workflows/nightly.yml) 与 [checks/smoke/registry.json](../../../checks/smoke/registry.json)（`nightly` 13/13，`slow` 11/11 零增量）。

## Alternatives considered

1. **全仓迁至 Vitest 并启用 `.oxlintrc.json` `typeAware: true`**：前者会割裂既有 `node:test` + `tsx` 与 `layering` 体系；后者需安装未入根依赖的 `oxlint-tsgolint`。改为直接复用零 Vitest 原语子模块，并将 TypeChecker AST 规则集中进 [semantic-guardrails.test.mjs](../../../tests/checks/repo/semantic-guardrails.test.ts)；否决。
2. **将 `@deepseek-ai/dsh-util-error` 加入 pack `peerDependencies`**：会抬高插件运行期依赖面并冲击发布包 closure 预算。改为复用 DSH 原生 `ToolGuardDenial.info` 与 `[ML_*]` 字符串码；否决。
3. **把规模化多轮门禁交叉验证留在 `tests/run/harness/crash-recovery-replay.spec.ts`**：[test-owner-mirror.test.mjs](../../../tests/checks/shared/test-owner-mirror.test.ts) 严格按目录镜像 `checks/lib/<owner>` 依赖边界。改为拆入归属正确的 [tests/run/gates/bundle-scale-cross-check.spec.ts](../../../tests/run/gates/bundle-scale-cross-check.spec.ts)，保持 owner 隔离清晰；否决。

## Consequences

- **防线收敛**：消除客户端局域网纯 HTTP `crypto.randomUUID()` 崩溃点、提升槽位/宿主共存/工具守卫/`publint`/安装树与多轮规模门禁的可观测性与自动拦截能力，同时严守零 Vitest、零新外部依赖与零 `vendor/dsh/` 改动边界。
- **维护约束**：`design-system-contracts.spec.mjs` 的存量 CSS 棘轮与 `checks/checkjs-baseline.json` 仅允许下降不许回升；`smoke-cost-budget` 的 `nightly`（13/13）与 `slow`（11/11）均已贴近上限，后续新增证据优先落入 `pnpm test` 或替换升级既有冒烟；[checks/README.md](../../../checks/README.md) 须随 `checks/lib/` 新消费者同步维护（`navigability-contract`）。

## Verification

- **真实红→绿实证**：
  - Batch 1：`.oxlintrc.json` 禁用客户端 `crypto.randomUUID` 立即命中 10 处调用，迁移至 `mintUuid()` 后归零；`client-load.entry.mjs --seed` 新对比度神谕首次实跑当场报红（`status-tab` `span[已交付] ratio=2.28 < 3.0`），修复 `styles.ts` 语义前景色映射；复审后进一步扩展 [viewport-geometry.mjs](../../../checks/lib/harness/viewport-geometry.mjs) 的 `parseRgbColor` 支持 `color(srgb ...)` 与 `evaluateLiveDomContrastSamples` 不可解析颜色 fail-loud，在 [viewport-geometry.spec.mjs](../../../tests/run/harness/viewport-geometry.spec.ts) 验证低对比/未知色彩空间的负控拦截，并修正 `auditMobileSidebarDrawerWith` 移动端 `[data-sidebar-opener]` 定位、抽屉 `transform` 到位等待与 `verifyDropAndRecover` 输入框在场强制断言。
  - Batch 2：`slot-parity.vendor.spec.mjs` 对注入虚构槽位名/缺子槽/篡改 `kind` 立即报红；`assembled-client-boot.spec.mjs` 验证未声明 `node:fs` require 必红且 49 插件共存 + 真 `ui-sidebar-right` 全绿；`DSH_SMOKE_REAL=1 preset.e2e.mjs` 通过 `pluginInventory/list` 与 `--dump-config-schema`（含 `tool-present`）校验；[scene-pack.spec.mjs](../../../tests/run/analyze/scene-pack.spec.ts) 验证 `exportSessionZip` 按 `session/list` `{ _request: {} }` 优先拣选非空白 `sessionId`、拒绝旧 `items[0].id` 假键并释放错误响应体，实机 `--inspector` overlay 成功导出 `64,895 B` 合法 `PK\x03\x04` ZIP 包。
  - Batch 3：`guards-effect.spec.mjs` 与 `subagent-team-orchestration.spec.mjs` 验证 Critic/Method Editor 越权 `apply_patch`、allowlist 外预设委派与超深度委派必红；`bundle-scale-cross-check.spec.mjs` 抽走关键裁决时 `auditClaimVerdicts` 报 `coverage-gap` 且驾驶舱折算报 `UNVERIFIED`、静默区插播报红；`bundle-composition.vendor.spec.mjs` Test ⑤ 解包 `- insert:` 核查 43 个宿主行 ID 与 73 个预设/worker 内部行，注入非桥接 `research-guards` 或清空 bridge 允许集立即报红。
- **独立对抗自审（`reviewing-a-delivery`）闭环**：独立只读子代理对照全量 diff 拦截并推动修复三项阻塞缺陷（`bundle-composition` `- insert:` 平面隔离解包与共用 `isBrowserBundleFormatFalsePositive`、`parseRgbColor` `color(srgb ...)` + 活 DOM/抽屉/草稿 fail-loud、`exportSessionZip` `session/list` 线协议与 `--inspector` 重开 `session-log-download` 及实机导包验证）。
- **全量基线与真跑冒烟**（均在阻塞项修复收口后实跑通过）：
  - 静态与进程内回归：`pnpm lint`（782 文件 0 错 0 警告）、`pnpm typecheck`、`pnpm typecheck:tests`（303 文件 551 诊断 ≤ 551，新文件 0 诊断）、`pnpm test:vendor`（16/16）、`pnpm verify`（全绿）、`pnpm docs:check`（最新）、`pnpm test`（`test:spec` 2296/2296、`test:checks` 361/361）。
  - 真跑冒烟：`pack.e2e.mjs`（97 条目 + `publint` + `NodeNext` `.d.ts`）、`stream-fault.e2e.mjs`（8/8）、`fetch-fallback.e2e.mjs`（4/4）、`DSH_SMOKE_REAL=1 preset.e2e.mjs`（5 角色 + 2 worker + `pluginInventory/list` + `--dump-config-schema`）、`client-load.entry.mjs --seed tests/fixtures/client-load-home`（Chromium 全绿含 `color(srgb ...)` 活 DOM 对比度、`390×844` 抽屉 9 controls 与 2× `1012` WS 断连）、`release.entry.mjs`（干净室安装 + `assertInstalledTree` 零越界 symlink + `doctor --install-only` + 安装域 `preset.e2e` + 卸载与端口回收）、`snapshot-replay.entry.mjs --layers a,b`（5 场景含 `A·settlements` 全消费）以及实机 `--inspector` `exportSessionZip`（`64,895 B` ZIP）。

## Related

- 现行测试合同：[docs/testing.md](../../../docs/testing.md)
- 探针与观测指南：[docs/guides/probe-playbook.md](../../../docs/guides/probe-playbook.md)
- 第一轮五件套 Note：[2026-12-07-dsh-022-dev-tooling-adoption.md](./2026-12-07-dsh-022-dev-tooling-adoption.md)
- 后续局部取代：测试运行器与类型检查收敛至 Vitest 4 + 严格 `.ts`/`.tsx`（取代继续留在 `node:test` + `checkJs` 棘轮的过渡方案），见 [2026-12-07-ts-02-tests-vitest-convergence.md](./2026-12-07-ts-02-tests-vitest-convergence.md)
- 归档实施卡：[2026-12-07-dsh-022-dev-tooling-round2.md](../../../_backlog/_archived/settled_issues/2026-12-07-dsh-022-dev-tooling-round2.md)
- 归档调研题：[dsh-022-dev-tooling-round2](../../../_backlog/_archived/research/dsh-022-dev-tooling-round2/README.md)
