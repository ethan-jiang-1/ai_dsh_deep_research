# 全仓代码与语言纪律合同

> **读法**：本页拥有全仓 TypeScript / Lint / 克隆检测 / 例外闭集与停血边界的现行契约；新增脚本、调整 ESLint/Oxlint 规则或引入测试夹具前先核对本页。

## 1. 八条现行语言与静态分析宪法（R1–R8）

- **R1 · 新代码一律 TypeScript**：所有新功能、新测试、新门禁与新工具脚本优先用 TypeScript（`.ts` / `.tsx`）编写；核心发行包 `packages/deep-research-pack/src/` 全量保持 strict TS/TSX。
- **R2 · 零新增非 TS 脚本（停血硬线）**：仓内除 [§2 永久闭集例外](#2-例外准入与闭集台账class-a--b--c)外，禁止任何位置新增 `.mjs` / `.js` / `.cjs` / `.sh` 文件或无后缀 shebang 脚本，由 [`language-discipline`](../../tests/checks/repo/language-discipline.test.ts) 在测试面机械把守。
- **R3 · 维护面零容错收敛**：`checks/`、`tools/`、`probes/` 沿用零容错类型边界（`tsconfig.scripts.json` 清零诊断，在 `package.json` 的 `engines.node` 范围内直接运行原生可擦除 TS 语法）；ts-03 后维护脚本面已全量收口为严格 `.ts`，Class C 过渡清单为零存量。
- **R4 · 包公开面 JSDoc 与 `NodeNext` 消费**：所有经 `packages/deep-research-pack/package.json#exports` 可达的非 Cordis 协议导出（`name`/`inject`/`Config`/`reusable`/`apply` 除外）应保持完整 JSDoc（散文、非豁免 `@param`、非 void `@returns`），在审查期按 [review-standards.md](./review-standards.md) 判断（原 811 行 AST `export-jsdoc` 门禁已于 2026-12-29 按 D2 正式退役）；全部 `exports.*.types` 必须在真实外部 `moduleResolution: NodeNext` + `skipLibCheck: false` 下编译通过（[`pack.e2e.ts`](../../checks/smoke/pack.e2e.ts) 把守）。
- **R5 · 双速 Oxlint 纪律**（`ts-03` 起脚本面亦纳入严格档）：
  - 全量严格档 [`.oxlintrc.json`](../../.oxlintrc.json)：以 `vendor/dsh/.oxlintrc.json` 为基线并取本仓更严项（`correctness: error`、`reportUnusedDisableDirectives: "error"`），开启 `typeAware: true`、`eslint-plugin-sonarjs`、`@stylistic/eslint-plugin`（产品面与测试面含 `@stylistic/max-len: 140`，忽略 URL / 字符串 / 模板字面量，禁用单行压行）、`react-hooks`；`ignorePatterns` 精确隔离构建产物 `packages/deep-research-pack/lib/**`（禁用宽泛 `**/lib/**` 误伤源码 `src/lib/`）。当前 `typeAware` + `sonarjs` 覆盖产品包 `packages/deep-research-pack/src/**`、全部 `tests/**/*.{ts,tsx}`（应用上游 5 条测试放宽，无整树规则关闭）与维护脚本面 `{checks,probes,tools}/**/*.ts`；脚本面单独关掉 10 条 `@stylistic/*` 格式规则（含 `max-len`：历史维护脚本不重排，格式债不在语言收口射程），类型感知与 `sonarjs` 判据一条不少。分期见 [§3 Tier A 与 Tier B 分期边界](#3-tier-a-与-tier-b-分期边界)。
  - 极速档 [`.oxlintrc.staged.json`](../../.oxlintrc.staged.json)：继承主配置并设 `options.typeAware: false`，服务 `pnpm lint` / `pack-lint` 与 CI `keyless` job 秒级拦截（`checks/`/`tools/`/`probes/`/`tests/` 同步严禁无用禁用指令；`packages/deep-research-pack/src` 的无用禁用由类型感知的全量档承担——快速档看不到仅类型规则触发的 disable，误报会逼出假修复）。
- **R6 · 零重复与域拓扑防膨胀**：采用无固定行数悬崖的组合防线——[`.jscpd.json`](../../.jscpd.json)（`minTokens: 60`、`minLines: 6`、`mode: "mild"` 强制零克隆，扫描面 = `pack/src` + `mcp/src` + `{checks,probes,tools}`）+ `typeAware` / `sonarjs` + [`client-domain-graph`](../../tests/checks/repo/client-domain-graph.test.ts)（强制 `src/client/` 遵循 `Layer 0 (contract/ + locales/) ← Layer 1 (<domain>/，禁兄弟域互调) ← Layer 2 (apply.ts + <30L index.ts)`）+ 产品面/测试面的 `@stylistic/max-len: 140`。**脚本面明确不设行宽或文件行数上限**（与 `client-file-size` / `script-file-size` 退役同一决定，见 [§3](#3-tier-a-与-tier-b-分期边界)）：其防膨胀判据 = jscpd 零克隆 + 严格 TS + `sonarjs` + 单动词边界审查，不靠行数悬崖。
- **R7 · 零类型逃逸与零宽抑制**：禁止新增 `as any`、`as unknown`、`as { ... }`（含括号/联合/交叉展开与尖括号断言）、`as never` 与文件级宽抑制注释——`src/` 与 `tests/` 由 [`semantic-guardrails`](../../tests/checks/repo/semantic-guardrails.test.ts) 与 `checks/type-escape-baseline.json`（v4）的逐 occurrence 账本把守（每条含 reason / owner / expiresAt / approvedBy；`dsh-seam.ts` 另有只降不升且须与实际计数严等对账的 `seamCaps`）；`mcp/src`、`mcp/tests`、`checks`、`probes`、`tools` 为永久零豁免区；`tests/**/*.ts{,x}` 另有 [`no-unknown-casts`](../../tests/checks/repo/no-unknown-casts.test.ts) 的 `as unknown` 词法指纹棘轮，宽抑制由 [`wide-suppress`](../../checks/lib/repo/wide-suppress.ts) 拦截；**极少数合法例外只允许「具名规则 + `-- <理由>`」的单行抑制**（具名只说明停用哪条规则，理由才说明为什么这里能合法；理由不判真伪，只要求在场且 ≥ 12 个非空白字符——见 [门禁入口指纹/出口理由 Note](../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md)）。`@silent-catch:` 仅用于受 `semantic-guardrails` 强制的静默/裸回退 `catch`（显式降级或传递错误的 `catch` 用普通 `//` 理由注释）；单行禁用理由必须与源码事实一致（禁止掩盖陈旧闭包/依赖）；源码与测试里的 `(BUG-NNN)` 注释是历史归档的定位线索，严禁批量剥除。类型逃逸账本只降不升，`tools/hooks/type-escape-ratchet.ts` 在 pre-commit/CI 对真实 PR/push base commit 比较（缺失基线默认 fail-closed，仅首次建仓迁移显式传 `--allow-missing-base`）；unknown 强转与路径重定向的存量元数据仍由 `checks/waiver-metadata.json` 逐条登记，[`waiver-metadata`](../../tests/checks/repo/waiver-metadata.test.ts) 对账，到期即红。`.oxlintrc.json` 规则集变更受审查与 `pack-lint` / `lint:type-aware` 把守（原 `lint-rule-fingerprint` 已于 Wave 1 退役）。
- **R8 · 依赖与打包隔离**：静态分析工具链（Oxlint、JSCPD 等）仅存在于根 `package.json#devDependencies`，禁止污染产品包 `packages/deep-research-pack/package.json`。

## 2. 例外准入与闭集台账（Class A / B / C）

任何保留的非 TS 文件必须归属下列闭集类别之一，由 [`language-discipline.ts`](../../checks/lib/repo/language-discipline.ts) 核对存在性与越界：

| 类别 | 准入准则 | 本仓正本范围 |
|---|---|---|
| **Class A · 运行时宿主壳** | DSH 运行时 / CLI 必须在免构建器裸 Node 或浏览器宿主环境直接加载的极薄入口 | `packages/deep-research-pack/scripts/doctor.mjs`（仅限转发 `../lib/doctor.js`，严控不超过十行）、`packages/deep-research-pack/content/waves/lens-fanout.js`（随包纯文本内容模板）、`tools/channel/dev-tab-diag/client.js`（浏览器预加载 UI 探针） |
| **Class B · Shell / CJS 预载** | Node `--require` CJS 预加载钩子、POSIX Shell 环境变量与进程引导入口 | 四份 `.cjs`（离线策略/预载 `replay-network-offline*.cjs`、`llm-stream-tee.cjs`、`llm-socket-isolation.cjs`）与五份 `.sh`（`tools/env.sh`、`bootstrap.sh`、`vendor-build.sh`、`boot-run*.sh`）及无后缀钩子 `tools/hooks/pre-commit`、`tools/hooks/pre-push`；守卫按「扩展名 ∪ 无后缀 shebang」收集，闭集共 14 项 |
| **Class C · 只减不增过渡债（已核销，类别保留但零存量）** | 历史 `.mjs` 测试/维护脚本的过渡豁免；`ts-02`/`ts-03` 收口后全仓零存量，两份清单（`language-legacy-tests.json` / `language-legacy-scripts.json`）已删除，**复活任一清单或新增任一非 TS 脚本即红** | 无（`tests/**` 与 `{checks,tools,probes}/**` 均已是严格 `.ts`；新代码一律 TypeScript） |

**非源码排除区**（不计入非 TS 脚本门禁，各自遵循对应冻结/隔离契约）：`vendor/`（只读子模块）、`runtime/`（本地运行态）、`packages/deep-research-pack/lib/`（构建生成物）、`tests/fixtures/vendor-artifacts/`（构建桩夹具）、`_backlog/_archived/`（历史冻结台账）。

## 3. Tier A 与 Tier B 分期边界

- **Tier A（产品发行面与测试树，当前已完成收口）**：`packages/deep-research-pack/src/**`、`.oxlintrc*.json`（含 `tests/` type-aware 覆盖）、`.jscpd.json`、`src/client/` 三层域拓扑、`src/doctor/` 编译进 `lib/doctor.js`、全量 `exports.*.types` 外部 `NodeNext` 消费、`tests/` 全量 Vitest 4 + 严格双面 `tsconfig.tests.{json,client.json}` 与停血守卫（`ts-02` 已核销临时例外 #1）；
- **Tier B（演进面，维护脚本严格度阶梯与覆盖率审计）**：
  - `checks/`、`probes/`、`tools/` 维护脚本面已于 ts-03 全量迁为严格 `.ts`，与 `tests/` 面同档严（`strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`，零 `allowJs`/`checkJs`），判据 = `tsc -p tsconfig.scripts.json` 零诊断（由 `scripts-typecheck` 回归把守）。`client-load-resilience.support.ts` 已零诊断回归 `tsconfig.scripts.json`；`fetch-fallback.e2e.ts` 与 `stream-fault.e2e.ts` 因相对路径 import vendor 源码且依赖 vendor `paths` 增强，仅留在 keyless `tsconfig.scripts.json` 的排除表中，并已全量纳管进 `tsconfig.tests.json`、`.oxlintrc.json`（type-aware）与真跑覆盖；
  - Tier B 逐文件覆盖率审计（`pnpm test:coverage:src`）继续作为诊断雷达，不设盲目百分比红线；交付时快照（总覆盖 + 逐文件未覆盖行 Top-N）见 [ts-03 Note](../../notes/implemented/process/2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md) 的 Verification。

## 相关决策

- 决策理由、替代方案与实测验证见 [2026-12-07-ts-01-product-alignment-and-stop-bleeding.md](../../notes/implemented/process/2026-12-07-ts-01-product-alignment-and-stop-bleeding.md)、[2026-12-07-ts-02-tests-vitest-convergence.md](../../notes/implemented/testing/2026-12-07-ts-02-tests-vitest-convergence.md) 与 [2026-12-27-three-plane-prose-and-agent-control-hygiene.md](../../notes/implemented/process/2026-12-27-three-plane-prose-and-agent-control-hygiene.md)。
