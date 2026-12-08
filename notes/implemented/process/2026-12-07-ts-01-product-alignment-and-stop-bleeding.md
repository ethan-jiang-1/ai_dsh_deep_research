# Agent Note: 产品包 TS 全对齐 vendor/dsh、Client 三层域拓扑与零新增 .mjs 停血架构（TS-01）

Status: implemented

## Problem

在 DSH `0.2.2-rc.5` 基线下，`packages/deep-research-pack/src/` 虽已采用 TypeScript，但全仓工程护栏与代码形态仍存在四类结构性缺口：其一，[.oxlintrc.json](../../../.oxlintrc.json) 停留在基础 correctness 档，缺失 `typeAware: true`、`sonarjs` 与 `@stylistic/max-len`，未能自动拦截 `no-deprecated`、`no-base-to-string`、`unbound-method` 与 `jscpd` 重复克隆；其二，已退役的 `client-file-size.test.mjs` `500L` 硬行数悬崖催生贴线拆分与 `src/client/` 扁平堆砌（`64` 处顶层非装配直导子域、`8` 处跨兄弟域耦合），用静态行数替代模块边界导致误拆不内聚碎片；其三，包内 `scripts/` 仍滞留 8 份 `.mjs`（且 `b-pack.mjs` 等裸 `node` 门禁直接依赖 `version-range.mjs`），`src/content/index.ts` 与 `src/startup/index.ts` 保留历史多余导出，缺少外部严格 `NodeNext` 消费校验与公开导出 `export-jsdoc` 门禁；其四，缺乏全仓语言宪法与硬性停血线，无法阻断 `tests/` 与维护脚本树继续新增 `.mjs` 或 `tests/**/*.ts` 新增 `as unknown` 强转。

## Decision

建立「产品面全对齐 + 域边界防膨胀 + 全仓零新增非 TS 脚本停血」治理骨架（零修改 `vendor/dsh/`、零新增产品运行时依赖）：

1. **双速 Oxlint 全家桶 + JSCPD 零克隆**：根 `package.json` 增配对齐上游兼容版本的 `oxlint-tsgolint`、`eslint-plugin-sonarjs`、`@stylistic/eslint-plugin` 与 `jscpd`；[.oxlintrc.json](../../../.oxlintrc.json) 镜像 `vendor/dsh/.oxlintrc.json`（`typeAware: true`、`reportUnusedDisableDirectives: "error"`、`@stylistic/max-len: 140` 忽略 URL/字符串/模板、`ignorePatterns` 精确写 `packages/deep-research-pack/lib/**` 绝不使用宽泛 `**/lib/**`），[.oxlintrc.staged.json](../../../.oxlintrc.staged.json) 保持 `typeAware: false` 供无 `vendor-build` 的 `keyless` 门禁秒级运行，同时对 `checks/`/`tools/`/`tests/` 执行 `--report-unused-disable-directives-severity=error`；[.jscpd.json](../../../.jscpd.json) 锁死 `pack/src` 零代码克隆，自动化样式格式化 Commit（`97fef749`）记入 [`.git-blame-ignore-revs`](../../../.git-blame-ignore-revs)。
2. **`src/client/` 三层单向域拓扑替代 `500L` 行数悬崖**：全部 `client/` 模块按 `Layer 0 (contract/ + locales/ + locales.ts) <- Layer 1 (9 个独立 <domain>/) <- Layer 2 (apply.ts + <30L index.ts)` 组织。通过 [apply.ts](../../../packages/deep-research-pack/src/client/apply.ts) 向 `ResearchStatusTab` 注入 `renderGraphTab` 槽位、向 `ResearchHubPanel` 注入 `renderMethodLibrary`/`renderDefaultsPanel` 槽位切断跨兄弟域直连，并在先立 [client-domain-graph](../../../checks/lib/repo/client-domain-graph.ts)（禁止兄弟域互调、Layer 0 倒灌、顶层非装配导入、跨父目录绕回与 symlink）与 `max-len: 140`/`jscpd` 0 克隆前提下正式退役 `500L` 红线。
3. **入口零债、脚本 TS 化、`NodeNext` 实编与 `export-jsdoc`**：将 `shouldInjectManual`/`manualTextForPreset` 与 `runStartup` 下沉至 `manual-filter.ts` / `boot.ts`，清空 `semantic-guardrails` 中的 `LEGACY_PLUGIN_ENTRY_EXPORTS`；`version-range.ts` 迁入可擦除 `src/lib/shared/` 供裸 `node` 门禁直引；`doctor` 核心整体迁入 [src/doctor/](../../../packages/deep-research-pack/src/doctor/cli.ts) 并编译为 `lib/doctor.js`，[scripts/doctor.mjs](../../../packages/deep-research-pack/scripts/doctor.mjs) 收敛为 4 行只读转发薄壳（`0755` 权限）；[pack.e2e.ts](../../../checks/smoke/pack.e2e.ts) 对全部 `8` 个 `exports.*.types` 执行外部严格 `moduleResolution: NodeNext` + `skipLibCheck: false` `tsc` 编译验收；[export-jsdoc](../../../checks/lib/repo/export-jsdoc.ts) 与 [export-jsdoc-scan](../../../checks/lib/repo/export-jsdoc-scan.ts) 按 `restrictedPackages` 语义校验通过 `package.json#exports` 可达的全部非协议公开导出（含 `export * as` 与 `export { default }` 重导出链路）。
4. **常驻语言宪法与「零新增 `.mjs`」停血机制**：在 [code-discipline.md](../../../docs/contracts/code-discipline.md) 确立 R1–R8 宪法与 Class A/B/C 闭集例外政策；[language-discipline](../../../checks/lib/repo/language-discipline.ts) 锁死永久闭集例外、`doctor.mjs` `<= 10` 行且转发 `../lib/doctor.js`，以及两份只减不增过渡清单（`checks/language-legacy-tests.json` 与 `checks/language-legacy-scripts.json`，均已随 ts-02 / ts-03 核销删除；新增非 TS 文件或滞留已删条目均必红）；[no-unknown-casts](../../../checks/lib/repo/no-unknown-casts.ts) 以 AST 语法指纹冻结 [checks/no-unknown-casts-baseline.json](../../../checks/no-unknown-casts-baseline.json)（`tests/**/*.ts{,x}` 交付时为 13 处 `as unknown`，ts-02 已 `--prune` 至 7 处并锁定）。

## Alternatives considered

- **在 `pre-commit` 本地钩子与 CI `keyless` job 直接开启 `oxlint typeAware: true`**：`typeAware` 依赖 `vendor-build` 构建后的 `.d.ts` 产物，强制要求 `keyless` 环境具备完整子模块构建会破坏 fresh-clone 秒级反馈（且 20s 全量扫描拖慢提交热路径）。改为双速配置隔离，严格完整检查留在 `pnpm lint:type-aware` 与 CI `typecheck` job。
- **保留 `client-file-size` 500L 硬红线同时叠加上层 lint**：固定行数红线已造成 `15` 个贴线文件与无内聚拆片，继续保留无法消除「为凑行数拆文件」的负激励。选择以 `client-domain-graph` 守边界、`jscpd` 守重复、`@stylistic/max-len: 140` + `typeAware`/`sonarjs` 守可读性后再行退役 `500L` 悬崖。
- **单卡一次性迁移全仓 360+ 测试与 250 维护脚本（不拆 TS-02 / TS-03）**：单次波及 ~600 份历史文件将引入 Vitest 栈切换与 2,000+ `checkJs` 诊断集中爆发，严重稀释审查精度并拖延产品包落地。改为卡 1 先行停血（只减不增清单 + `no-unknown-casts` 棘轮），由下游卡分期安全收口。
- **让 `packages/deep-research-pack/scripts/doctor.mjs` 直接依赖 `tsx` 或迁移成纯二进制可执行入口**：终端用户全局安装 `dsh-deep-research-pack` 运行 `dsh-deep-research-doctor` 时不一定预装 `tsx`；保留 4 行纯 ESM `.mjs` 转发预编译 `lib/doctor.js` 在 `package.json#bin` 不变前提下同时满足零运行时依赖与 TypeScript 单源维护。

## Consequences

- **所得**：产品包 `pack/src` 达到 zero lint/type/clone/escape 债务与清晰三层客户端拓扑，包导出表面受真实外部 `NodeNext` 编译与 `export-jsdoc` 双重约束，全仓即时阻断新增 `.mjs`/`.js`/`.cjs`/`.sh` 与测试树新增 `as unknown`。
- **代价与约束**：根 `package.json#devDependencies` 新增 `oxlint-tsgolint`、`eslint-plugin-sonarjs`、`@stylistic/eslint-plugin`、`jscpd`（产品包 `package.json` 零改动）；维护者在后续卡 2/卡 3 迁移任意 `.mjs` 文件至 `.ts` 时必须同变更从两份 legacy 清单移除（否则 `language-discipline` 报红）；`tests/**/*.{ts,tsx}` 的全量 `typeAware`/`sonarjs`/`max-len` 与 Vitest 收敛延后至卡 2，仅 `pack/src`、`checks`、`tools`、`tests` 保持双速无用禁用检查覆盖。

## Verification

Commits `5f3363a9`..`53c25bf9`（`feat/upgrade-dsh-0.2.2`）实跑验证（均在最后代码变更 Commit `53c25bf9` 之后执行通过）。下表的数字与命令范围是 **ts-01 交付态**：路径随后续卡改为 `.ts`，全量沿用今天的命令（如 `dup`）会得到更大范围，勿按本表复算当前 HEAD。

- `pnpm typecheck && pnpm typecheck:tests`（`typecheck:tests` 已随 ts-02 退役）：**PASS**（pack host/client 双半 + `tsconfig.scripts.json` 0 错误；`checkjs` 棘轮 `306` 文件、诊断 `545` === 基线 `545`）。
- `pnpm lint`：**PASS**（`oxlint -c .oxlintrc.staged.json`: `202` `pack/src` 文件 0/0；`checks/tools/tests` `602` 文件 `--report-unused-disable-directives-severity=error` 0/0）。
- `pnpm lint:type-aware`：**PASS**（`.oxlintrc.json`, `typeAware: true` + `reportUnusedDisableDirectives: error`: `202` 文件 `203` 规则 0 warnings / 0 errors）。
- `pnpm dup`：**PASS**（`jscpd`: `195` 文件 / `39,443` 行 / `0` clones）。
- `pnpm docs:check && pnpm verify`：**PASS**（`docs-reference: up to date`；L0 全项门禁全绿，含 `pack-lint`、`entry-chain` 与 `align-ledger` `134` 条源面）。
- `pnpm test && pnpm test:vendor`：**PASS**（`test:spec` `2297/2297 PASS`、`test:checks` `369/369 PASS`、`test:vendor` `16/16 PASS`；含 `client-domain-graph`、`export-jsdoc`、`language-discipline` 与 `no-unknown-casts` 全部负控与正控自证）。
- `node checks/smoke/pack.e2e.ts`：**ALL PASS**（`92` tarball 条目为交付观测值（非硬断言）、publint、`8` 份 `exports.*.types` 严格外部 `NodeNext` `skipLibCheck: false` 编译全部通过）。
- `node checks/smoke/doctor.e2e.ts`：**ALL PASS**；`node checks/smoke/release.entry.ts --install-only`：**ALL PASS**；`DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts`：**ALL PASS**（5 角色 + 2 worker）；`node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home`：**ALL PASS**。
- `node checks/smoke/gates.e2e.ts --gate=pack-lint --gate=entry-chain`：**PASS**（`4/4` 注入案例按预期点名报红）。
- `git -C vendor/dsh status --short`：空输出（子模块零改动）。

## Related

- 现行语言与门禁宪法：[docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md) · [docs/testing.md](../../../docs/testing.md) · [docs/reference/discipline-matrix.md](../../../docs/reference/discipline-matrix.md)
- 已结归档任务卡：[ts-01 归档卡](../../../_backlog/_archived/settled_issues/2026-12-07-ts-01-oxlint-domain-graph-and-stop-bleeding.md)
- 核心守卫自证：[client-domain-graph.test.ts](../../../tests/checks/repo/client-domain-graph.test.ts) · [export-jsdoc.test.ts](../../../tests/checks/repo/export-jsdoc.test.ts) · [language-discipline.test.ts](../../../tests/checks/repo/language-discipline.test.ts) · [no-unknown-casts.test.ts](../../../tests/checks/repo/no-unknown-casts.test.ts)
