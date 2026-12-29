# Agent Note: 现行 HEAD 交付守卫止血、pre-commit 路由修补与 test:vendor 合流

Status: implemented
Archived: 2026-12-30

## Problem

2026-12-14 对 `HEAD` 的 6 组只读实证实验与两轮对抗复审在验证基础设施上确认四处结构性缺口：

1. **`validatePresentGuard` 两处真实边界缺陷**：`normalizeGuardPath` 会把绝对路径/相对路径归一到物理路径，但 `validatePresentGuard` 仍把词法 `cwd` 直接传给 `finalPathOfWithin`。当工作区经 macOS `/var -> /private/var` 等 symlink 进入时，工作区内合法绝对终稿被误拒；反过来，若 `review/claims.json` 的 `finalRef` 仍指向旧版本（如 `finalRef: 1`）而 `review/readiness.json` 仍为 `PASS`，`present` 会放行尚未重审的 `final/v2.md`。同时 `guards/policy.ts` 内残留一条等价于常量假的 `bundleAbs === '<unresolved>'` 不可达分支。
2. **`pre-commit` 路由黑洞**：`change-scope-route.ts` 对 `packages/deep-research-pack/` 使用互斥 `else if`，且 `tests/vendor/**` 被显式排除在暂存测试之外。结果为全仓测试文件大量无法在任何生产改动下进入 `pre-commit`，复现手工用例也漏掉了 `tests/pack/guards` 之外的真实回归。
3. **`tests/vendor/` 被隔离在默认回归之外**：`pnpm test` 仅运行 `spec` + `checks`，`vendor` 源码契约依赖单独的 `pnpm test:vendor`（CI 也单列一步），本地日常收尾容易漏跑。
4. **Exp 1 存活变异体仍未被咬住**：内存变异测试暴露 `verdict-audit.spec.ts` 的标题声称覆盖 `bash`/`pwsh` 却未实际传参、`fetch-fallback` 缺 `172.31.255.254` 与 `64:ff9b::...` 边界、`protocol-audit` 版本链缺 `v3` 缺失 `v2` 快照的反例等四类断言空白，`guards/policy.ts` 的 `bash`/`pwsh` 沙箱升级与 `archive/`/`_abandoned/` 前缀也缺测试。

## Decision

1. **止血交付守卫（不改浏览器纯层与封闭 Schema）**：在 `packages/deep-research-pack/src/guards/policy.ts` 新增 `resolveFinalWithinCwd`：先以原 `cwd` 判 `finalPathOfWithin`，未命中时再以 `resolvePhysicalAbsolute(cwd)` 判一次，返回对应 `baseDir`；`validatePresentGuard` 用它解析目标并按 `resolved.baseDir` 组装 `bundleAbs`。删除 `guards/policy.ts` 的 `bundleAbs === '<unresolved>'` 死分支。`validateSingleBundlePresent` 在盘存在 `review/claims.json` 时读取并按 `decodeClaims` 解码，损坏或 `finalRef !== versionNumber` 时加入 `missing` 阻断；不向 `review/readiness.json` 增加字段，也保持 `src/lib/run/final-target.ts` 纯函数零 Node 依赖。
2. **修补 `pre-commit` 子域路由与起壳税**：`checks/lib/harness/change-scope-route.ts` 去除 pack 内部互斥 `else if`，为 `src/{client,guards,lib}`、`presets/`、`workers/`、`cordis.patch.yml`、`checks/lib/{gates,channel,analyze,harness,probes,shared,test-infra}`、`tools/channel`、`probes/{analyze,behavior}`、`checks/verify`、`tests/vendor/` 增加精细路由映射；暂存 `tests/vendor/*.vendor.spec.ts` 直接入列。`tools/test/run-silent.ts` 改用 `node_modules/.bin/vitest` 直调（缺本地 bin 时回退 pnpm），支持 `--vendor`，全量模式单进程跑 `--project spec --project checks --project vendor`。
3. **`test:vendor` 合流默认回归**：`package.json` 的 `test` 改为 `vitest run --project spec --project checks --project vendor`；同步 `tests/checks/test-infra/layering.test.ts`、`.github/workflows/ci.yml`（删除单独 `pnpm test:vendor` step）、`docs/{testing,policy,guides/dev-loop,reference/commands}.md`、`tests/AGENTS.md`、`checks/AGENTS.md` 与根 `AGENTS.md`。
4. **补杀 Exp 1 存活断言**：`tests/run/gates/verdict-audit.spec.ts` 遍历 `write`/`edit`/`apply_patch`/`bash`/`pwsh`；`tests/run/gates/protocol-core.spec.ts` 补 `v3` 缺 `v2` 快照红例；`tests/pack/fetch-fallback/fetch-fallback.spec.ts` 补 RFC1918 `172.31.255.254`/`172.32.0.1` 与 well-known NAT64 `64:ff9b::127.0.0.1`/`64:ff9b::93.184.216.34`；`tests/pack/guards/guards-effect.spec.ts` 补 symlink `cwd` 合法绝对终稿、`claims.finalRef` 失配/坏 JSON 阻断、`bash`/`pwsh` 沙箱升级阻断、`archive/` 与 `_abandoned/` 前缀守卫测试。
5. **顺手修复两处既存类型感知 lint 诊断**：`checks/lib/harness/baseline-preflight.ts` 与 `tests/checks/harness/baseline-preflight.test.ts` 把 `Reflect.get(...)` 结果显式收窄为 `unknown`，恢复 `lint:type-aware` 零诊断；根 `README.md` 的 tarball 示例版本同步到 `0.4.17`。

## Alternatives considered

- **只改 `src/lib/run/final-target.ts` 的 `finalPathOfWithin`**：否决——该模块进浏览器打包，不能引入 `node:fs`/`realpath`；把物理 `cwd` 解析留在 Host 侧 `guards/policy.ts` 才保持双面边界。
- **向 `review/readiness.json` 增加 `finalRef` 字段做新鲜度绑定**：否决——破坏 `parseReadinessDeclaration` 的严格封闭键集，并影响 Critic skill、旧夹具与快照；利用已有且必填的 `review/claims.json#finalRef` 零 Schema 变更。
- **把 `tests/vendor` 保留为独立慢车道再只在 CI 合跑**：否决——本地 `pnpm test` 仍会漏跑 8 个 vendor 契约；单进程三项目直调已在 2026-12-14 实测通过，且省去 pnpm 嵌套起壳税。
- **删除 `journal-wire.ts` 的 `'multiedit'` 条目**：否决——会破坏历史会话回放与既有 `verdict-audit`/`research-turn` 断言；保留为兼容超集，Issue 3 再以 vendor 差分断言 DSH 当前写工具为其子集。

## Consequences

- `present` 对 symlink 工作区合法绝对路径不再误杀，同时对旧 `claims.json` 放行新终稿与损坏 claims 转向 fail-closed。
- `pre-commit` 路由覆盖 `tests/run/gates`、`tests/vendor` 与 checks 子域；`pnpm test` 默认单进程涵盖 spec + checks + vendor；CI 去掉重复 vendor 步骤。
- Exp 1 中除等价变异体外，全部可复现的非等价断言空白已补杀；等价或死代码问题按实记录在验证节。
- 本地 `pnpm test` 文件集合增加 `tests/vendor/*.vendor.spec.ts`（8 文件），CI keyless job 不再重复跑 `test:vendor`。

## Verification

- **先红（实证失败）**：
  - `validatePresentGuard` 在 symlink `cwd` 下对工作区内合法绝对终稿返回 `[guard:present-prereq] 交付副本必须在当前研究工作区内且属于 drt_<slug>/final 族……`（`tests/pack/guards/guards-effect.spec.ts` 新增用例先红）。
  - `review/readiness.json` 为 v2 PASS 且 `review/claims.json` `finalRef: 1` 时，对 `drt_demo/final/v2.md` 调用 `validatePresentGuard` 返回 `null`（既有 fail-open 基线）。
  - `routePreCommitScope` 对 `packages/deep-research-pack/src/guards/policy.ts`、`checks/lib/gates/verdict-audit-core.ts`、`tests/vendor/bundle-composition.vendor.spec.ts` 的原输出未包含所需 `tests/run/gates` / `tests/vendor` 回归。
  - `tests/run/gates/verdict-audit.spec.ts`、`protocol-core.spec.ts`、`fetch-fallback.spec.ts` 的新断言在未补场景前无法杀死对应 Exp 1 变异体。
- **后绿**：
  - `node_modules/.bin/vitest run --project spec tests/pack/guards/guards-effect.spec.ts tests/run/gates/verdict-audit.spec.ts tests/pack/fetch-fallback/fetch-fallback.spec.ts tests/run/gates/protocol-core.spec.ts`：**4 files / 128 tests passed**。
  - 通过临时内存变异脚本（只读磁盘文件 + 缓存配置注入）复跑 Exp 1 非等价存活变异体：`M-GP6`（bash/pwsh 沙箱升级）、`M-FP5`（RFC1918 上界）、`M-FP6`（NAT64）、`M-VA4`（verifier 写工具集）、`M-PA4`（版本链）实测 **5/5 KILLED**；`M-GP1` 随死分支删除消失；`M-GP8` 经复核为**等价变异体**（`(?:^|\/)` 可在 `/archive/` 斜杠处重新起匹配，删除 `(?:archive\/|_abandoned\/)` 前置组不改变命中），已保留 `archive/`/`_abandoned/` 行为测试但不伪造击杀声明。
  - `node checks/verify/verify.ts`：**66/66 PASS**（含 `release-version`、`dist-tarball`、`docs-reference-fresh`、`backlog-liveness`、`staged-change-pairing`）。
  - `pnpm test`：**375 test files / 2921 tests passed**（spec + checks + vendor 单进程；含两条 README 版本修复后复跑通过）。
  - `pnpm typecheck`：PASS；`pnpm lint:type-aware`：0 warning / 0 error（含基线 lint 修复）；`pnpm docs:check`：PASS。
  - `node tools/test/run-silent.ts --label="issue1-narrow" ...`（5 文件跨 spec/vendor）：**130 tests executed, 0 failed, 0 skipped (1.27s)**（本机暖态、外部高负载前后波动；直调本地 vitest 已消除 pnpm 起壳税）。
- **未跑 / 显式未覆盖**：真浏览器 `client-load.entry`、真模型档、`release.entry` / `lifecycle.entry`（本 Issue 不改安装/运行时主链；归 Issue 4 收尾与 Phase 7 全量证据）；`pre-commit` `<15s` 在系统 load average >40 的共享机上绝对值不可作 CI 基线，实际路由覆盖、命令形状与本地直调结果如上。

## Related

- Issue 1 结算卡（`_backlog/_archived/settled_issues/2026-12-14-harness-p0-guard-routing-vendor-merge.md`）
- [单代理 Harness 双系统借调研](../../../_backlog/_archived/research/single-agent-harness-borrowing/README.md)
- [验证宪法](../../../docs/testing.md)
- [研发流程尾部治理 Note](../process/2026-12-13-ci-gate-harness-sweep.md)
