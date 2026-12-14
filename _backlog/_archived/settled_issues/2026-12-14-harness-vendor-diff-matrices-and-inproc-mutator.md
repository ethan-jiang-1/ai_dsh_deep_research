---
status: 已结
opened: 2026-12-14
---

# 推敲：DSH 原生差分家族、跨面完备矩阵、XSS AST 守卫与 Nightly 策展内存变异器（Issue 3）

> 立卡：2026-12-14 ｜ 状态：已结（2026-12-14 交付验证全绿；去向 implemented — [Note](../../../notes/implemented/testing/2026-12-14-harness-vendor-diff-matrices-and-inproc-mutator.md)） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/testing/2026-12-14-harness-vendor-diff-matrices-and-inproc-mutator.md)（交付与卡关闭同变更；技术验收与四层证明：agent）

**问题与期望结果：** 考古 `BUG-773..812` 显示 **`30%`（12/40）** 来自 `vendor/dsh` 差分漂移、**`25%`（10/40）** 来自跨面漏改、**`25%`（10/40）** 来自门禁/守卫自身盲区、另有静态安全与前端 XSS 缺口（`BUG-789`）及 `guards/index.ts` 未与 `journal-wire.ts#WRITE_TOOLS` 同源的问题。期望：收口 `WRITE_TOOLS` 单源（保留 `'multiedit'` 历史超集）、补齐 3 条 `tests/vendor/` 真源差分家族、建 3 张跨面完备闭集矩阵、在 `semantic-guardrails.test.ts` 增加 XSS/unsafe sink AST 守卫，并落地零 Stryker 的 Nightly 策展确定性内存变异冒烟（占用 Issue 2 预留的 1 个 `nightly` 槽位）。
**当前情况：** 前置调研 [single-agent-harness-borrowing](../../research/single-agent-harness-borrowing/README.md) 与 Exp 1/4/6 实证可行性已验证；v2 复审已用方案 A（确定性策展核白名单，不依赖 `git diff`）规避 `.github/workflows/nightly.yml` `fetch-depth: 1` 浅克隆空跑陷阱（B6），并明确需局部更新 `2026-12-09-gate-entry-exit-scale Note` 中关于“不引入变异测试”的裁决。
**未决问题：** 无设计阻塞项；须确保全部新测试与 `mutation.e2e.ts` 带反证留证并保持 `asset-ledger` 棘轮绿。
**下一步：** 按先红后绿落齐单源收口、3 条 `vendor` 差分、3 张矩阵、XSS AST 守卫与 `mutation.e2e.ts`（100% 击杀率），收尾并同变更归档。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - 已核对 [docs/testing.md](../../../docs/testing.md)、[docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md)、[2026-12-09-gate-entry-exit-scale Note](../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md)、[2026-12-13-run-gate-total-boundary-single-source Note](../../../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md) 与 `notes/rejected/process/`（全数不触及）。
  - **局部取代核销（notes/AGENTS.md）**：`2026-12-09-gate-entry-exit-scale.md` 第 38 行写「变异测试仍不引入」，本 Issue 的 Nightly 策展内存变异器构成局部取代——仍**拒绝**全仓 Stryker 与覆盖率红线，但针对 ~10–15 个核心裁判核启用零重包 Vite 内存变异；落地时须在 `2026-12-09` Note 与本 Issue owning Note 互链。
  - **B6 约束**：`nightly.yml` 为 `fetch-depth: 1` 定时运行，因此变异器采用确定性策展目录（不依赖 PR diff），且保证全跑耗时可控（~45–90s）与防空注/防零命中。
  - **M3 约束**：保留 `journal-wire.ts#WRITE_TOOLS` 含 `'multiedit'` 以兼容历史回放及 `verdict-audit.spec.ts:370` / `research-turn.spec.ts:111`，同时在 `tests/vendor/` 断言 `tool-fs ⊆ WRITE_TOOLS`。

## 方案与取舍

1. **单源动盘工具收口（M3）**：
   - `packages/deep-research-pack/src/guards/index.ts` 导入并消费 `../lib/events/journal-wire.ts#WRITE_TOOLS`（`writeTargetsForExec` 与 `tools/post-execute` 统一走单源，消除工具漏网）。
2. **新增 3 条 DSH 真源差分家族（`tests/vendor/*.vendor.spec.ts`）**：
   - `tests/vendor/path-parity.vendor.spec.ts`：直调 `vendor/dsh/packages/fs/fs-local/src/fsio.ts`（`resolveLocalTarget`/`expandHomePrefix`）与 `tool-fs` 导出工具集，断言 `tool-fs ⊆ WRITE_TOOLS` 与 15+ 组 symlink/`../`/`~/`/`cwd` 物理路径差分；
   - `tests/vendor/session-v4-parity.vendor.spec.ts`：直调 `vendor/dsh/packages/session/session-format-v3-to-v4/src/validation.ts`，核验 `appendFallbackSessionTitle` 产出的 V4 合法性与 `buildProjectionSafeEvents` 边界；
   - `tests/vendor/preset-switch.vendor.spec.ts`：直调 DSH `Context`/`agent-preset`/`system-prompt`/`tools`，核验全预设（`lead`/`scout`/`critic`/`method-editor`/`research-worker`/`research-wave`/`minimal`/`standard`）与子代理权限/上下文隔离。
3. **新增 3 张跨面完备闭集矩阵（`tests/pack/contract/cross-surface-matrices.spec.ts`）**：
   - ① `WRITE_TOOLS` × `guards/index`（pre + post）× `verdict-audit-core` (`VERIFIER_WRITE_TOOLS`) × `journal-wire` (`toolWritePathsOf`)；
   - ② 受保护路径 × 盘上动态枚举全部 `presets/` + `workers/`；
   - ③ `METHOD_LIBRARY_TOOL_KEYS` × `apply.ts` × `MethodLibraryToolCard.tsx` × `zh/en` 词典完备对齐。
4. **`semantic-guardrails.test.ts` 新增客户端 XSS / Unsafe Sink AST 守卫**：
   - 抽取可单测的 TypeChecker 规则，在 `src/client/**/*.{ts,tsx}` 禁止：无 `noopener` 的 `window.open`、`dangerouslySetInnerHTML`/`.innerHTML`/`.outerHTML`/`document.write`、将 HTML `Blob` `createObjectURL` 直接塞入 `window.open`/`location.href`/`<iframe>`（合法 `<a download>` 放行），配完整合成坏代码负控。
5. **零 Stryker 策展内存变异器（`checks/lib/test-infra/mutation-core.ts` + `checks/smoke/mutation.e2e.ts`）**：
   - 定义 ~10–12 个核心裁判/守卫文件的 ~25–35 个严格非等价策展变异体（含 Exp 1 抓出的关键防线），经 `validateMutantCatalog` 校验唯一命中（防空跑/过时锚点）；
   - `mutation.e2e.ts` 使用独立 Vite `enforce: 'pre'` 内存替换插件（零改动盘上 `src/`！）+ 命中标记校验 + 严格 `100%` 击杀门槛，注册进 `checks/smoke/registry.json`（`tier: nightly`, `job: keyless`, `cost: medium`）并接入 `nightly.yml` `keyless` job。

## 判据形状

- 权威事实：`journal-wire.ts#WRITE_TOOLS`、`checks/lib/test-infra/mutation-core.ts#CURATED_MUTANTS`、`semantic-guardrails.test.ts` XSS 规则与 `tests/vendor/*.vendor.spec.ts`、`tests/pack/contract/cross-surface-matrices.spec.ts`。
- 读取方：`guards/index.ts`、`checks/smoke/mutation.e2e.ts`、`nightly.yml`、`tests/checks/test-infra/{mutation-core,asset-ledger,smoke-cost-budget,smoke-registry}.test.ts`。
- 坏输入：任意策展变异体未注入或逃逸（存活）→ `mutation.e2e.ts` exit 1；不安全 `window.open` / `innerHTML` / `HTML blob` → `semantic-guardrails` 规则报错；`WRITE_TOOLS` 漏掉 DSH `tool-fs` 工具 → `path-parity.vendor.spec.ts` 红。
- 旧形态：`2026-12-09-gate-entry-exit-scale.md` 对变异测试的一刀切不引入条款局部更新为「禁全仓 Stryker，启用窄核策展内存变异」。
- 反证：XSS 规则以合成坏 TS 片段见红；变异目录校验器以过期/存活/未命中病例见红；`mutation.e2e.ts` 实跑全部策展变异体 `100%` 击杀。

## 验收标准

| 编号 | 做成什么样 |
|---|---|
| A1 | `guards/index.ts` 与 `journal-wire.ts#WRITE_TOOLS`（保留 `'multiedit'` 超集）单源对齐；`tests/vendor/` 3 组新差分家族全部入列 `pnpm test` 且全绿 |
| A2 | `tests/pack/contract/cross-surface-matrices.spec.ts` 3 张完备矩阵全绿；`semantic-guardrails.test.ts` XSS AST 规则带合成坏切片红证并放行合法 `<a download>` |
| A3 | `checks/lib/test-infra/mutation-core.ts`、`tests/checks/test-infra/mutation-core.test.ts` 与 `checks/smoke/mutation.e2e.ts` 落地，实跑 `node checks/smoke/mutation.e2e.ts` 达到 **100% 击杀率（0 存活、0 未注入）**，已接入 `registry.json`（`nightly <= 13/13`）与 `nightly.yml` |
| A4 | 刷新 `asset-ledger` 并保证 `SELF_REFERENTIAL_BUDGET = 47`、`node checks/verify/verify.ts`、`pnpm test`、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm docs:check` 全绿 |
| A5 | `notes/implemented/testing/2026-12-14-harness-vendor-diff-matrices-and-inproc-mutator.md` 成立并挂链 `docs/testing.md`（且与 `2026-12-09` Note 完成局部取代互链），本卡翻 `已结` 同变更归档 |

## 关闭条件

A1–A5 全绿 + 全部先红后绿实证与局部取代互链入 Note + 本卡翻 `已结` 同变更归档进 `_backlog/_archived/settled_issues/`。

> 归档：2026-12-14
