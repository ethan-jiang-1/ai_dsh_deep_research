---
status: 已结
opened: 2026-12-14
---

# 推敲：现行 HEAD 交付守卫止血、pre-commit 路由修补与 test:vendor 合流（Issue 1）

> 立卡：2026-12-14 ｜ 状态：已结（2026-12-14 交付验证全绿；去向 implemented — [Note](../../../notes/implemented/testing/2026-12-14-harness-p0-guard-routing-vendor-merge.md)） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/testing/2026-12-14-harness-p0-guard-routing-vendor-merge.md)（交付与卡关闭同变更；技术验收与四层证明：agent）

**问题与期望结果：** 2026-12-14 实证实验与复审（[研究蓝图](../../research/single-agent-harness-borrowing/2026-12-14-empirical-experiments-and-landing-plan.md)）在现行 `HEAD` 确认三处高杠杆 P0 漏洞：① `validatePresentGuard` 在 `cwd` 经 symlink 进入（macOS `/var -> /private/var` 等）时用词法 `cwd` 比对物理绝对路径导致误杀合法交付，且当 `review/claims.json` 为旧 `finalRef: 1` + `readiness.json` `PASS` 时直接放行未重审 `final/v2.md`；② `change-scope-route.ts` 互斥分支与缺漏路由把 `186/375`（`49.6%`）测试文件架空于 `pre-commit` 之外，而 `tests/vendor/`（8 文件仅 ~1.2s Vitest）被排除在 `pnpm test` 之外；③ Exp 1 内存变异抓出 `verdict-audit.spec.ts:375` 标题写测 `bash` 实未传参等 7 处实测存活变异体及 `guards/policy.ts:486` 死分支。期望一次性止血 `HEAD` 交付守卫、修复子域路由并合并单进程 `test:vendor`，同时消灭全部 7 个实测逃逸变异体。
**当前情况：** 前置调研 [single-agent-harness-borrowing](../../research/single-agent-harness-borrowing/README.md) 已完成 6 组只读实证并经两轮对抗复审消雷（B5/M3/M5/M6 已吸收）；版本锚已预升至 `0.4.17`（未打 tag）。
**未决问题：** 无设计阻塞项；须按先红后绿严格留证后交付。
**下一步：** 先立红（复现 2 处 `validatePresentGuard` 漏洞与 7 处存活断言），随后按 `## 方案与取舍` 垂直落地并连同 owning Note 归档结案。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - 已核对 [docs/testing.md](../../../docs/testing.md)、[docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md)、[2026-12-13-ci-gate-harness-sweep Note](../../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)、[2026-12-09-daily-entry-cost-caliber Note](../../../notes/implemented/testing/2026-12-09-daily-entry-cost-caliber.md)、[2026-12-13-run-gate-total-boundary-single-source Note](../../../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md) 与 [2026-12-09-gate-entry-exit-scale Note](../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md)。
  - `B5` 约束：`src/lib/run/final-target.ts` 进浏览器打包，严禁引入 `node:fs`/`node:path`；`review/readiness.json` `DECLARATION_KEYS` 严格封闭，禁止破坏其 Schema。
  - `M5/M6` 约束：`tests/checks/test-infra/layering.test.ts:132` 显式断言 `scripts.test`；`run-silent.ts` 当前用 `pnpm exec vitest` 带 5–8s 起壳税；`ci.yml` 仍有单独 `pnpm test:vendor` step；`.vitest` 单进程跑三 project 可直接消除 `pnpm` 嵌套税。

## 方案与取舍

1. **止血 `validatePresentGuard` 两处活缺陷与删死分支（B5）**：
   - 在 `packages/deep-research-pack/src/guards/policy.ts` 删除 L486 `bundleAbs === '<unresolved>'` 不可达死分支；
   - 新增 `resolveFinalWithinCwd(pathStr, cwd)`，先尝试 `finalPathOfWithin(pathStr, cwd)`，未命中时再以 `resolvePhysicalAbsolute(cwd)` 传给 `finalPathOfWithin`（保持 `final-target.ts` 浏览器纯净）；`bundleAbs` 同步按物理解析落盘核查；
   - 在 `validateSingleBundlePresent`（非 `quick_factual` 分支）读取在盘 `review/claims.json`：若在盘但 JSON 非法或 `!decodeClaims(parsed).ok` 记缺少/非法错；若 `finalRef !== null && finalRef !== versionNumber` 阻断旧审放行 `vN`（不改封闭 `readiness.json` Schema）。
2. **补杀 Exp 1 全部 7 个实测存活变异体**：
   - `tests/run/gates/verdict-audit.spec.ts:375` 改为遍历 `['write', 'edit', 'apply_patch', 'bash', 'pwsh']` 逐个断言 `'verifier-wrote'`；
   - `tests/pack/guards/guards-effect.spec.ts` 补 symlink `cwd` 绝对路径交付通过/越界拒、`claims.finalRef` 失配拒/匹配过、`bash`/`pwsh` `sandbox_permissions` 阻断、`archive/drt_*` 与 `_abandoned/drt_*` 写守卫；
   - `tests/pack/fetch-fallback/` 补 `172.31.255.254` / `172.32.0.1` 与 `64:ff9b::127.0.0.1` / `64:ff9b::93.184.216.34`；
   - `tests/run/gates/protocol-core.spec.ts` 补 `version=3` 多版本快照断档红例。
3. **`pre-commit` 子域精细化路由与去起壳税（U1 + M6）**：
   - 取消 `checks/lib/harness/change-scope-route.ts` 的 `hasPackGuards` / `hasPackCode` 互斥 `else if`，按子域精准补齐 `src/{guards,lib}`、`checks/lib/{gates,channel,analyze,harness,probes,shared}`、`tools/channel`、`probes/{analyze,behavior}` 到对应 `tests/run/*` 与 `tests/vendor/` 的映射；取消对 staged `tests/vendor/` 的旧过滤；
   - `tools/test/run-silent.ts` 窄跑优先直调本地 `node_modules/.bin/vitest` 消除 `pnpm` 起壳税，使单次改动 `<15s` SLA 内真跑相关回归。
4. **`test:vendor` 单进程合流 `pnpm test`（U2 + M5）**：
   - `package.json` `scripts.test` 改为 `vitest run --project spec --project checks --project vendor`，同步更新 `run-silent.ts`、`tests/checks/test-infra/layering.test.ts`、`.github/workflows/ci.yml`（移除冗余单独 `test:vendor` step）与 `docs/testing.md` / `tests/AGENTS.md` / `docs/guides/dev-loop.md` / `docs/reference/commands.md`。

## 判据形状

- 权威事实：`guards/policy.ts` 的 `resolveFinalWithinCwd` 与 `review/claims.json` `finalRef` 一致性判定；`change-scope-route.ts` `routePreCommitScope` 输出集；`package.json` `scripts.test` 与 `run-silent.ts`。
- 读取方：`guards/index.ts`、`tools/hooks/pre-commit`、`tools/test/pre-commit-scope.ts`、`tests/checks/test-infra/layering.test.ts`、`tests/checks/harness/change-scope-route.test.ts`。
- 坏输入：`claims.json` 非法或 `finalRef !== versionNumber` → `PRESENT_PREREQ_UNMET` 红；symlink 工作区越界外部链接 → 红；生产文件变动漏路由所属 `tests/run/*` 或 `tests/vendor/` → `change-scope-route.test.ts` 红。
- 旧形态：`guards/policy.ts:486` 死分支删除；`change-scope-route.ts` 对 `tests/vendor/` 的旧 tsconfig 隔离豁免删除；`pnpm test:spec && pnpm test:checks` 嵌套壳升级为单进程 `vitest run --project spec --project checks --project vendor`。
- 反证：逐条先验证修复前红灯（symlink 误杀、旧 `finalRef` 放行 `v2`、Exp 1 变异存活、`routePreCommitScope` 零命中），实施后转绿并实测 `pre-commit` `<15s` 与 `pnpm test` 包含 `vendor`（`executed > 0, skipped === 0`）。

## 验收标准

| 编号 | 做成什么样 |
|---|---|
| A1 | `validatePresentGuard` 在 symlink `cwd` 下放行工作区内合法绝对路径并仍拦截逃逸；在盘存在 `review/claims.json` 且 `finalRef !== versionNumber` 时同步硬拦，零修改 `final-target.ts` 与 `readiness.json` Schema |
| A2 | `guards/policy.ts:486` 死分支已移除；Exp 1 全部 7 个实测存活变异体对应的单测在修改前先红/或变异注入全杀（100% 击杀） |
| A3 | `change-scope-route.ts` 对 `guards/lib/gates/channel/analyze/harness/probes/shared` 与 `tests/vendor/` 子域精准路由且 `run-silent.ts` 直调本地 `vitest` 消除起壳税；实测改 `src/guards/policy.ts` 或 `checks/lib/gates/verdict-audit-core.ts` 的 `pre-commit` `<15s` |
| A4 | `package.json` `scripts.test` 单进程涵盖 `spec` + `checks` + `vendor`，`layering.test.ts`、`run-silent.ts`、`ci.yml` 与 `docs/` 同步；`node checks/verify/verify.ts`、`pnpm test`、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm docs:check` 全绿 |
| A5 | `notes/implemented/testing/2026-12-14-harness-p0-guard-routing-vendor-merge.md` 成立并挂入 `docs/testing.md`，本卡翻 `已结` 同变更归档 |

## 关闭条件

A1–A5 全绿 + 全部先红后绿实证入 Note + 本卡翻 `已结` 与 Note 同变更归档进 `_backlog/_archived/settled_issues/`。

> 归档：2026-12-14
