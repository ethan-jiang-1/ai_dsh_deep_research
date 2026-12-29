# Agent Note: DSH 真源差分家族、跨面完备矩阵、XSS AST 守卫与策展内存变异器

Status: implemented
Archived: 2026-12-30

## Problem

`BUG-773..812` 的考古显示三类高复发缺陷：约 30% 来自对 `vendor/dsh` 行为的差分漂移、25% 来自跨面兄弟端漏改、25% 来自门禁/守卫自身的测试盲区。

1. `guards/index.ts` 自己手抄 `write`/`edit`/`apply_patch` 分支，而 `journal-wire.ts#WRITE_TOOLS` 已声明真实写工具闭集；新增写工具（或保留历史 `'multiedit'`）时两侧可静默失配。
2. 现有 `tests/vendor/` 只有 patch-targets 一条真源差分；`fs-local` 的物理路径、`session-format-v3-to-v4` 的 fallback title / 冷恢复边界、`agent-preset` 的切换/作用域隔离都缺少直调 vendor 的常态回归。
3. 写工具集合、受保护路径与角色/Worker、方法库工具与 ToolView/i18n 都是多面重复接线，缺少从盘上动态枚举的完备闭集矩阵。
4. 客户端 HTML 结果只允许 `<a download>` 与 `sandbox="" + srcDoc`，但 `window.open` 缺 `noopener`、`innerHTML`、`document.write`、HTML Blob URL 进 `window.open`/`location.href`/`<iframe src>` 没有 TypeChecker 守卫。
5. `2026-12-09-gate-entry-exit-scale` 当时裁定“不引入变异测试”；全仓 Stryker 与覆盖率红线仍应拒绝，但核心裁判核需要一条零重依赖、可在 `fetch-depth: 1` nightly 上跑的常驻变异证据。

## Decision

- **`guards/index.ts` 收口单一正本**：`writeTargetsForExec` 改为先判断 `WRITE_TOOLS.has(exec.name)`，再用 `toolWritePathsOf` 提取路径；`WRITE_TOOLS` 保留 `'multiedit'` 历史超集，`tool-fs` 写工具集以差分断言为其子集。
- **3 条 vendor 真源差分**：
  - `tests/vendor/path-parity.vendor.spec.ts`：直调 `vendor/dsh/packages/fs/fs-local/src/fsio.ts` 的 `expandHomePrefix` / `resolveLocalTarget` 与 `tool-fs` 真 `apply`，对 18 组 symlink / `../` / `~` / `cwd` / 缺失路径逐例对账物理 `targetKey`，并断言 `tool-fs` 的 `write`/`edit`/`apply_patch` ⊆ `WRITE_TOOLS`、`'multiedit'` 仍在。
  - `tests/vendor/session-v4-parity.vendor.spec.ts`：直调 `session-format-v3-to-v4/src/validation.ts`，验证 `appendFallbackSessionTitle` 的 `messageSeqs`/`fallback` 标题与 `buildProjectionSafeEvents` 冷恢复前缀能通过 `restoreReleasedV4Artifact`，并给 v3 header、缺字段、相对 cwd、非稠密 seq 负控。
  - `tests/vendor/preset-switch.vendor.spec.ts`：以真实 DSH `Context`/`Loader`/`AgentPresets`/`SystemPrompt`/`Tools` 挂载盘上全部 presets/workers + 内置 `minimal`/`standard` 的同构探针，验证工具/prompt 作用域零串台、`select` 写 `agent-preset/selected` 并切换，并动态对账 pack YAML 的 `allowedAgentPresets`。
- **3 张跨面完备矩阵**：`tests/pack/contract/cross-surface-matrices.spec.ts` 覆盖 ① `WRITE_TOOLS` × guards/index × verdict-audit-core × journal-wire；② 受保护路径 × 盘上动态枚举全角色/Worker + 团队工具权限表；③ `METHOD_LIBRARY_TOOL_KEYS` × host 工具注册 × client apply/card × zh/en 词典。
- **XSS / unsafe sink AST 守卫**：`semantic-guardrails.test.ts` 新增 `unsafeClientHtmlSink` 规则，客户端禁 `dangerouslySetInnerHTML`/`innerHTML`/`outerHTML`/`document.write`、无 `noopener` 的 `window.open`、HTML Blob URL 进 `window.open`/`location.href`/`<iframe src>`；合法 `<a download>` 与 `sandbox="" + srcDoc` 放行，并带合成坏切片负控。
- **零 Stryker 策展内存变异器**：`checks/lib/test-infra/mutation-core.ts` 定义 10 个核心裁判/守卫文件、32 个严格非等价变异体与 `validateMutantCatalog`；`checks/smoke/mutation.e2e.ts` 用独立 Vite `enforce: 'pre'` 内存插件（零盘上 src 改动）+ 命中标记 + 100% 击杀门槛跑全部变异体；`tests/checks/test-infra/mutation-core.test.ts` 覆盖目录防空与红证；注册进 `checks/smoke/registry.json`（`nightly`、`medium`）与 nightly deploy。
- **局部取代与台账同步**：`2026-12-09` Note 的“变异测试仍不引入”更新为“全仓 Stryker 与覆盖率红线仍拒绝；窄核策展内存变异由 2026-12-14 Note + `mutation.e2e.ts` 承担”，互链到本篇；同时补齐该 Note 对 `escape-rate-ledger.md` 生成器的当前事实。刷新 `tests/fixtures/asset-ledger/ledger.json`（380 assets：canonical 198 / structured 95 / external 40 / self-referential 47，`SELF_REFERENTIAL_BUDGET = 47` 保持）；生成 `tests/INDEX.generated.md`。

## Alternatives considered

- **引入 Stryker 或设覆盖率红线**：否决——重依赖、全仓慢，且当前 2026-12-09 的窄核判断仍成立；只对 10 个核心文件/32 个严格非等价变异体做确定性内存变异。
- **用 `git diff` 选择变异面**：否决——nightly 是 `fetch-depth: 1` 浅克隆，PR 改动面不可得；确定性白名单（B6 方案 A）才能稳定跑且可防空。
- **直接改盘上源文件再跑测试**：否决——崩溃时污染工作树，且并发不安全；Vite `enforce: 'pre'` 内存替换 + 命中标记验证零盘面改动。
- **只靠字符串 grep 验证跨面接线**：否决——矩阵从盘上 YAML/源码与真实 import 导出枚举，避免手抄清单漂移。
- **把 `preset-switch` 做成静态 YAML 断言**：否决——直调 DSH 真 Context/AgentPresets 才能捕获作用域泄漏、工具/prompt 串台与 select 事件漂移。

## Consequences

- 初始策展目录首跑抓出 2 个非等价断言盲区：`M-PA5`（非法质量等级未被点名）、`M-RR1`（空 review 被误判 PASS），补测试/替换后 32/32 击杀；另有 1 个原案等价变异体被剔除（`M-GP8`）与 1 个死分支已删除（`M-GP1`）。
- Nightly 占用 Issue 2 预留槽位：`nightly 13/13`、`slow 10/11`；`asset-ledger` 375 → 380 资产，`self-referential` 保持 47。
- 任意未来 `tool-fs` 新增写工具、V4 关系新增字段、preset 工具/prompt 泄漏、客户端新增 unsafe HTML sink、或核心裁判核变异存活，都会在对应测试/夜间变异器上失败。

## Verification

- **新 vendor 差分**：`vitest run --project vendor tests/vendor/{path-parity,session-v4-parity,preset-switch}.vendor.spec.ts` → 3 files / 8 tests passed（直调 fs-local、session-format-v3-to-v4、真实 AgentPresets）。
- **跨面矩阵**：`vitest run --project spec tests/pack/contract/cross-surface-matrices.spec.ts` → 3 tests passed；`protocol-core.spec.ts` 52 tests passed（含新增非法质量等级点名）。
- **XSS AST 规则**：`semantic-guardrails.test.ts` → 5 tests passed；合成坏切片（无 noopener `window.open`、`innerHTML`、`document.write`、HTML Blob 进 window/location/iframe）均红，合法 `<a download>` 与 `sandbox="" + srcDoc` 放行。
- **变异器**：`node checks/smoke/mutation.e2e.ts` → **32/32 mutants killed, 0 survived, 0 unapplied**（本机负载下 22.1–45.6s，官方门槛为 100% 击杀；不依赖 git diff）。`tests/checks/test-infra/mutation-core.test.ts` → 2 tests passed（含过期锚点/重复 id/等价替换/缺测试/模糊锚点反证）。
- **台账与门禁**：`record-asset-ledger.ts` 输出 380 assets 且 self-referential 47；`smoke-registry` / `smoke-cost-budget` / `test-surface` / `asset-ledger` 目标套件通过；`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm docs:check` 与 `node checks/verify/verify.ts` 全绿；全量 `pnpm test` 380 files / 2937 tests passed。
- **环境边界**：nightly 远端 GitHub Actions 未在本机复跑（本机跑的是同一条 `node checks/smoke/mutation.e2e.ts` 与 nightly.yml 静态对账）。

## Related

- [Issue 3 结算卡](../../../_backlog/_archived/settled_issues/2026-12-14-harness-vendor-diff-matrices-and-inproc-mutator.md)
- [单代理 Harness 双系统借调研](../../../_backlog/_archived/research/single-agent-harness-borrowing/README.md)
- [验证宪法](../../../docs/testing.md)
- [2026-12-09 门禁入口刻度 Note](./2026-12-09-gate-entry-exit-scale.md)（局部取代变异测试裁决）
- [跨面矩阵与真源差分测试](../../../tests/pack/contract/cross-surface-matrices.spec.ts)
- [策展变异器](../../../checks/smoke/mutation.e2e.ts)
