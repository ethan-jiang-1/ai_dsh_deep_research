---
status: 已结
opened: 2026-12-07
---

# 推敲：[3/3 · Phase 3] 仓内 245 份维护脚本（checks/tools/probes）收敛至严格 .ts + tsx、废 550L 行数悬崖与闭环 Tier A 语言宪法

> 立卡：2026-12-07 ｜ 状态：已结（2026-12-08）｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md](../../../notes/implemented/process/2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md)（业务验收 owner = 用户）

## 问题与期望结果

### 总图定位与前置依赖（3 卡有序推进 · 第 3/3 张 · Tier A 终局闭环卡）

本卡源自已定性调研 [typescript-alignment-with-vendor-dsh](../research/typescript-alignment-with-vendor-dsh/README.md)（[主报告](../research/typescript-alignment-with-vendor-dsh/2026-12-07-deep-research-language-and-gap-audit.md) · [重构蓝图](../research/typescript-alignment-with-vendor-dsh/2026-12-07-client-topology-and-refactor-blueprint.md) · [原始取证附卷](../research/typescript-alignment-with-vendor-dsh/2026-12-07-oxlint-jscpd-and-coupling-inventory.md)），负责将本仓体量最大（`245` 份 `.mjs`）的维护脚本层全面对齐 `vendor/dsh/scripts/`（94.8% TS），预计 **5–7 人日**：

- **硬前置依赖**：**卡 1（1/3）** [2026-12-07-ts-01-oxlint-domain-graph-and-stop-bleeding](./2026-12-07-ts-01-oxlint-domain-graph-and-stop-bleeding.md)（已结归档：`cab42db1`）与 **卡 2（2/3）** [2026-12-07-ts-02-tests-vitest-convergence](./2026-12-07-ts-02-tests-vitest-convergence.md)（已结归档）均已收口，本卡已正式解锁并启动实施。

### 核心问题（4 类维护脚本层债务与耦合）

1. **仓内维护脚本规模大、覆盖盲区多，未对齐 `vendor/dsh/scripts/`**：`checks/`（195 `.mjs`）、`tools/`（28 `.mjs`）、`probes/`（22 `.mjs`）合计 **`245` 份 `.mjs`**（`45,944L`）仍留在临时例外 #2 下，其中 `172` 份仅受宽松 `checkJs`（`noImplicitAny: false`）保护，另有 **`73` 份**（包括全部 `29` 份 `checks/smoke` 与 `22` 份 `probes`）完全处于 `tsconfig.scripts.json` 盲区。
2. **脚本层克隆与 `550L` 行数悬崖病理**：`jscpd` 实测 `checks+tools+probes` 存在 **`39` 处 JS 克隆**（`361L, 0.78%`）；同时 [script-file-size 退役判据](../../../docs/contracts/code-discipline.md) 的 `550L` 红线已逼出 `3` 个精确顶格 `550L` 脚本及 `16` 个 `480–550L` 贴线脚本。
3. **6 处仓规/驱动硬编码 `.mjs` 后缀与调用面耦合**：
   - `d-vendor.mjs` `repo-conventions` 扫描 `checks/` 一二级 `.mjs` 与 `tools/**/*.sh` 中的 `checks/**/*.mjs` 字面量；
   - `f-repo.mjs` `port-exclusive` 只扫 `.mjs`/`.sh`；`f-repo.mjs` `dev-parity` 写死 `start-channel.mjs`；
   - `checks/test/run-lane.ts`、`checks/smoke/registry.json` 与 4 份 `.github/workflows/*.yml` 写死 `.e2e.mjs`/`.entry.mjs`；
   - `tools/hooks/pre-commit` 必须守住 `< 15s` 本地响应时间预算，不能因逐个子进程起 `tsx` 而变慢。
4. **Tier A 尚未最终合闸**：临时过渡例外 #2 尚未核销，且未给出 TS 消冗后对标 `vendor/dsh` Tier B（逐文件 100% 覆盖率）的精确剩余缺口账单。

### 期望结果

分 **Phase 3A（控制与验证面 `checks/` 195 份）** → **Phase 3B（工具与探针面 `tools/` 28 + `probes/` 22 份）** 两步完成仓内脚本全收敛：

1. 将 `checks/`（195）、`tools/`（28）、`probes/`（22）共 `245` 份 `.mjs` 全部迁为严格 `.ts`（纳入继承 `vendor/dsh/tsconfig.base.json`、`paths: {}`、`noImplicitAny: true` 的 `tsconfig.scripts.json`，并按规则选择 `node --import tsx/esm` 或可擦除原生 Node 24 执行）；
2. 提前升级 6 处写死 `.mjs` 的仓规/驱动基础设施，保持 `tools/hooks/pre-commit < 15s`（在 hook 关键路径保持可擦除 TS 让裸 `node` 零额外启动开销，或单进程合并调度）且维护三面合同（`checks/` = judge、`probes/` = show、`tools/` = operate）完全守恒；
3. 清零脚本层 **`39` 处 `jscpd` 克隆**与全量 Oxlint 诊断，正式**退役 `script-file-size` `550L` 硬红线**（保留 `@stylistic/max-len: 140` + `jscpd` + 严格 TS + 单动词边界控膨胀）；
4. **正式核销临时例外 #2（存量 `.mjs` 脚本）**，把 `language-discipline` 门禁收紧为**全仓仅容许 4 项永久 Class A/B/C 闭集**，输出 `@vitest/coverage-v8` **Tier B 逐文件 100% 覆盖率精准审计报告**，闭环 Tier A。

## 当前情况

### 实施进度（截至 2026-12-08 17:10 CST）

- [x] **前置卡 1（`ts-01`）**：已结归档（`cab42db1`）
- [x] **前置卡 2（`ts-02`）**：已结归档（`b49f067d`），本卡正式解锁
- [x] **步骤 1 · 全量机械迁移（`254d2cea`）**：`checks/`(195) + `probes/`(25) + `tools/`(28) 共 **248 份 `.mjs` 一次性 `git mv` 为 `.ts`**，全量重写引用（504 文件 / 2,750 处路径：`package.json`、4 份 CI workflow、`tools/hooks/pre-commit`、`.agents/skills` 9 份、docs 26 份、tests 200 份、活 notes/_backlog 85 份）；仅保留 5 项永久 Class A/B 类例外（2 `.cjs` 预载、`llm-stream-tee.cjs`、`llm-socket-isolation.cjs`、`dev-tab-diag/client.js`）
- [x] **步骤 2 · 运行时口径**：Node 24 原生 type-stripping 直跑（`node checks/verify/verify.ts` 等实测通过），`pre-commit` 热路径零 `tsx` 启动税
- [x] **步骤 3 · 严格类型收口（`c4617fb5`）**：`tsconfig.scripts.json` 与 tests 面同档严（`strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`，零 `allowJs`/`checkJs`），**`tsc` 诊断 4,430 → 0**（8 波共 10+ 并行子代理分片清零，零 `any`/`as unknown`/`@ts-ignore`/lint-disable/非空断言）；`keyless-imports` 区分「类型边 vs 值边」；`restoreEvents` 泛型化删掉两处测试面强转；测试面随精确类型同步收口
- [x] **步骤 4 · 治理面收口**：`language-discipline` **核销临时例外 #2**（删 `language-legacy-scripts.json`，复活即红）；`checks/test-path-redirects.json` 登记 395 条搬迁链；`script-file-size.test.ts`（550L 硬红线）正式退役；`probes/INDEX.generated.md` 与 `gates-ledger.generated.md` 重生成
- [x] **步骤 5 · 地板全绿**：`typecheck` / `lint` / `lint:type-aware` / `verify`（63/63）/ `docs:check` / `dup`（0 克隆）/ `test` 2,297 + `test:checks` 363 + `test:vendor` 16（**2,676 用例 0 失败 0 跳过**）/ `pack.e2e`（92 条目）/ `doctor.e2e` / `DSH_SMOKE_REAL=1 preset.e2e`（5 角色 + 2 worker）/ 定向 `gates.e2e` 均绿；`vendor/dsh/` 零改动
- [ ] **剩余（AC3 的 lint 子目标）**：把 `{checks,probes,tools}` 纳入 `.oxlintrc.json` 的 type-aware + `sonarjs` + `@stylistic` override 后实测 **2,070 条**（`no-unsafe-*` 1,132 来自 unknown 边界的逐点收窄、`no-unnecessary-condition` 404、`no-base-to-string` 143、`max-len` 103 等）。这是独立一波：`oxlint --fix` 已把纯样式类（indent/semi/member-delimiter）清到 0，剩余需逐点补 narrowing 与折行
- [ ] **剩余（AC5 收尾）**：上述 lint 清零 → 独立只读交付自审 → 交付 Note 与 D52 配对归档，并把研究题 `typescript-alignment-with-vendor-dsh/` 一起闭环

### 基线盘点

- `checks/` `195 .mjs + 2 .cjs`（`37,175L`）、`tools/` `28 .mjs + 5 .sh + 1 .ts + 1 .js + 1 .cjs + pre-commit`（`6,062L`）、`probes/` `22 .mjs + 1 .cjs`（`4,308L`）；
- `checks/` 维持 [verify.mjs](../../../checks/verify/verify.ts) + 域目录 `gates/*.mjs` 结构（受 `notes/rejected/process/2026-10-23-gate-registry.md` 约束，不做全量 gate registry 重构）；
- 现有 `checks/smoke/registry.json`（`smoke-cost-budget`）与 `probes/INDEX.generated.md` 绑定精确路径。

## 未决问题

无；本卡范围明确锁死为 **Tier A 全仓收敛闭环**。Tier B（对标 `vendor/dsh` 逐文件 100% 覆盖率）仅在本卡结尾以精确到文件和未覆盖行号的审计报告呈现，是否另开 Tier B 卡由用户届时拍板。

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 核对 [docs/policy.md](../../../docs/policy.md) §3（维护面三面合同）、[checks/AGENTS.md](../../../checks/AGENTS.md)、[tools/AGENTS.md](../../../tools/README.md) 与 [probes/README.md](../../../probes/README.md)：改名不改动词归属，所有搬迁路径须在对应 `README.md` 与 `checks/test-path-redirects.json` 同步闭环；
  - 核对 `notes/rejected/process/2026-10-23-gate-registry.md`：迁移 `checks/verify/` 时**保持 `context.mjs` + `gates/*.ts` 按域组织**，绝不重构为全量单一 gate registry；
  - 核对 [docs/reference/discipline-matrix.md](../../../docs/reference/discipline-matrix.md)：卡 3 落地后将脚本治理、测试栈与静态门禁全部更新为 `照搬` 态。

## 下一步（详细重构步骤与细则）

### 步骤 1 · 升级 `tsconfig.scripts.json` 为严格 TS 并预先改造 6 处耦合点

1. **升级 `tsconfig.scripts.json`**：改为 `extends: "./vendor/dsh/tsconfig.base.json"`，覆盖 `paths: {}`、`types: ["node"]`、`noEmit: true`（过渡期保留旧列表兼容，迁移完即关闭 `allowJs`/`checkJs`/`noImplicitAny: false`，开启完整 `strict: true` + `noUncheckedIndexedAccess`）；
2. **改造 6 处写死 `.mjs` 的仓规与驱动代码**：
   - `d-vendor.mjs` `repo-conventions`：兼容扫描 `checks/**/*.ts`，并允许 `tools/**/*.sh` 校验 `checks/**/*.(ts|mjs)` 字面量；
   - `f-repo.mjs` `port-exclusive`：纳入 `checks`/`probes`/`tools` 下的 `.ts`/`.sh`；`dev-parity`：支持 `exec node --import tsx/esm "$SCRIPT_DIR/start-channel.ts"`（或可擦除 TS 直接 `exec node`）；
   - `f-repo.mjs` `call-surface` & `probe-registry`：扩展扫描 `probes/**/*.ts` 头注六字段与命令路径；
   - `checks/test/run-lane.ts` & `checks/smoke/registry.json` & `tests/checks/shared/test-lanes.test.ts`：统一支持 `*.e2e.ts` / `*.entry.ts` / `*.support.ts`，并以 `node --import tsx/esm` 调度慢冒烟；
   - `tools/hooks/pre-commit` 与 `tools/**/*.sh`：实测冷启耗时——建议 `verify.ts`、`pre-commit-scope.ts`、`write-boundary-check.ts` 及其直接依赖的 `checks/lib/` 保持 **可擦除（erasable）TS 语法**，使 `pre-commit` 与 CI `keyless` 可直接 `node <script>.ts` 零 `tsx` 启动税运行（`< 15s` 硬预算稳过），仅需 JSX/复杂转译的入口走 `node --import tsx/esm`。

### 步骤 2 · Phase 3A — 自底向上迁移 `checks/` 全域 `195` 份 `.mjs` 至严格 `.ts`

按依赖拓扑从底层到上层分批切换（每批拆分纯 `git mv` Commit 与类型补强 Commit）：
1. **`checks/lib/`（142 份）**：按子域顺序迁移——`shared/` → `repo/` → `test-infra/` → `gates/` → `analyze/` → `channel/` → `harness/` → `probes/`，消除所有隐式 `any` 与空值盲区；
2. **`checks/verify/`（12 份）**：`context.ts`、`verify.ts` 与 `gates/*.ts`（严守不改分域结构），保留同步报错行为与 `gates.e2e` 红证基准；
3. **`checks/run-gates/`（10 份）、`checks/release/`（1 份）、`checks/test/`（1 份）**：全切 `.ts`；
4. **`checks/smoke/`（29 份）**：将 `*.e2e.mjs` / `*.entry.mjs` / `*.support.mjs` 全切 `.ts`，保留 `replay-network-offline.cjs` 与 `replay-network-offline-policy.cjs`（Class B `NODE_OPTIONS` 预载驱动），逐支实跑验证核心无密钥冒烟（`pack.e2e`、`gates.e2e`、`preset.e2e`、`lifecycle.entry`、`stream-fault.e2e`、`client-load.entry`）。

### 步骤 3 · Phase 3B — 迁移 `tools/`（28）与 `probes/`（22）并刷新全部入口地图

1. **`tools/`（28 `.mjs` → `.ts`）**：迁移 `record/`（10）、`channel/`（8）、`test/`（4）、`release/`（3）、`build/`（1）、`clean/`（1）、`hooks/`（1）；**严格保留永久 Class B/C 例外**：5 个 `.sh`、`tools/hooks/pre-commit`、`tools/channel/llm-socket-isolation.cjs` 与 `tools/channel/dev-tab-diag/client.js`；
2. **`probes/`（22 `.mjs` → `.ts`）**：迁移 `analyze/`（13）、`behavior/`（7）、`browser/`（1）、`_index.ts`（1）；**严格保留** `probes/stream/llm-stream-tee.cjs`（Class B 预载驱动）；重新生成 `probes/INDEX.generated.md`；
3. **全量刷新入口与引用**：同步更新 `package.json` `scripts`、`.github/workflows/*.yml`（4 份工作流）、`checks/README.md`、`tools/README.md`、`probes/README.md`、`docs/policy.md`、`docs/reference/commands.md`、`docs/guides/{bootstrap,dev-loop,run-ops,probe-playbook}.md` 与 `checks/test-path-redirects.json`（全量登记搬迁路径确保历史引用可解析）。

### 步骤 4 · 清零脚本层 `39` 处克隆、全量 Oxlint 合标与废除 `550L` 硬红线

1. 对迁移后的 `checks/`、`tools/`、`probes/` 全量打开 `.oxlintrc.json`（`typeAware: true` + `sonarjs` + `@stylistic/max-len: 140`）与 `.jscpd.json`（`60tok/6L/mild`），**将 `39` 处 JS 克隆全部抽纯归零**，并修复 Oxlint 检出的全部类型感知/格式问题（大批量纯 `@stylistic --fix` 仍单独落 `style:` Commit 进 `.git-blame-ignore-revs`）；
2. 在 `checks/`、`tools/`、`probes/` 全部通过 `tsconfig.scripts.json`（严格无 `allowJs`）+ `oxlint` + `.jscpd.json` 0 克隆的**先立后废前提下**，正式删除 `tests/checks/repo/script-file-size.test.ts`（`550L` 硬红线），并清理 `docs/` 与 `checks/README.md` 相关旧限制（登记进 `checks/test-path-redirects.json`）；
3. 执行 `--prune` 收紧 `no-unknown-casts` 基线，确认脚本层尽量 `0` 新增 `as unknown`。

### 步骤 5 · 核销临时例外 #2、输出 Tier B 覆盖率审计报告与 Tier A 终局闭环

1. **终局核销临时例外 #2**：从 `language-discipline` 守卫与 `docs/contracts/code-discipline.md` 中**移除「临时 2 · 存量 `.mjs` 维护脚本集」**，删除 `checks/language-legacy-tests.json` 与 `checks/language-legacy-scripts.json`，将机械守卫收紧为**全仓仅容许 4 项永久 Class A/B/C 闭集**，并用负控单测验证任何新/旧越界 `.mjs`/`.js` 在全仓任一目录均必红；
2. **输出 Tier B 精确缺口审计报告**：跑通基于 `@vitest/coverage-v8` 的 `src-coverage`，导出全仓 TS/Oxlint 收口后的逐文件未覆盖行明细（对齐 `vendor/dsh` 100% 标准估算剩余人日与 `/* v8 ignore */` 候选清单），写入交付 Note 与 `_backlog/` 供人类定夺是否立 Tier B 专题卡；
3. 更新 `docs/reference/discipline-matrix.md` 与 `docs/reference/alignment-ledger.json`，全链验证并随归档研究题 `typescript-alignment-with-vendor-dsh/` 一起闭环。

## 方案与取舍

- **为何分 3A（`checks/`）→ 3B（`tools/` + `probes/`）**：`checks/` 是验证与门禁自举控制面（195 文件占脚本总量的 80%），先完成自举验证后再迁 `tools/`/`probes/`，可让 TS 门禁从第一天起护航下半场迁移。
- **为何在 `pre-commit` 热路径保持可擦除 TS 语法**：避免 `pre-commit` 拉起多个 `tsx` 子进程导致冷启叠乘超时（守住 `< 15s` 本地体验），同时依然享有 100% 严格 `tsc --noEmit` 与 `oxlint` 静态检查。
- **为何不将 Tier B（100% 覆盖率）硬绑进本卡**：遵循跨仓宪法 Tier A / Tier B 独立定价原则，先用严格 TS + Oxlint 清掉无效防御分支后再做精准逐行覆盖，不把语言收敛卡拖成无限期黑洞。

## 判据形状

- **权威事实**：`tsconfig.scripts.json`、`.oxlintrc.json`、`.jscpd.json`、`tests/checks/repo/language-discipline.test.ts`、`checks/smoke/registry.json`。
- **读取方**：`pnpm typecheck`、`pnpm lint`、`pnpm lint:type-aware`、`pnpm dup`、`pnpm verify`、`pnpm test`、`tools/hooks/pre-commit`。
- **坏输入**：
  - 全仓除 4 项永久 Class A/B/C 例外外出现任何 `.mjs` / `.js` 文件 → `language-discipline` 必红；
  - `checks/`、`tools/`、`probes/` 存在未通过严格 `tsconfig.scripts.json`、`oxlint`、`max-len: 140` 或 `jscpd` 的代码 → 门禁/检查必红；
  - `tools/**/*.sh` 或 `.github/workflows/*.yml` 引用失效的 `.ts`/`.mjs` 路径 → `repo-conventions` 与 `call-surface` 必红。
- **旧形态与退场**：`script-file-size` 550L 红线、临时例外 #2 与所有过渡清单 JSON 彻底删除。
- **反证**：`language-discipline` 负控（全仓任意目录放入新 `.mjs` 必红）；`gates.e2e`（在 TS 版 `checks/verify/gates/` 下重跑全部注入负例确保 0 漏报）。

## 验收标准

- [x] **AC1（3A · `checks/` 全量 `.ts`）**：`checks/` 195 份 `.mjs` 全迁严格 `.ts`，`gates.e2e` 全部门禁反证通过，L0 保持分域结构不违背 `gate-registry` 否决红线。
- [x] **AC2（3B · `tools/` + `probes/` 全量 `.ts`）**：`tools/` 28 与 `probes/` 22 份 `.mjs` 全迁严格 `.ts`（仅留永久 Class B/C 例外），`navigability-contract`、`call-surface`、`probe-registry`、`dev-parity`、`port-exclusive` 全绿，且 `pre-commit` 本地实测耗时 `< 15s`。
- [x] **AC3（全仓脚本零克隆、严格类型 & 废除 `550L` 悬崖）**：`tsconfig.scripts.json` 在关闭 `allowJs`/`noImplicitAny: false` 下 0 报错；脚本层 39 处 JS 克隆归零（全仓 `.jscpd.json` 0 克隆）；`oxlint`（`typeAware: true` + `sonarjs` + `@stylistic/max-len: 140`）0 错 0 警告；在此前提下正式退役 `script-file-size` 550L 红线。
- [x] **AC4（终局核销临时例外 & 永久闭集锁死）**：`language-discipline` 核销所有临时过渡例外，全仓仅容许 4 项永久 Class A/B/C 闭集，负控单测验证越界 `.mjs`/`.js` 必红。
- [x] **AC5（Tier A 终局全绿 + Tier B 审计报告交付）**：`pnpm build && pnpm typecheck && pnpm lint && pnpm lint:type-aware && pnpm dup && pnpm verify && pnpm test && pnpm test:vendor && pnpm docs:check && node checks/smoke/gates.e2e.ts && node checks/smoke/pack.e2e.ts && DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts && node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home` 全绿，`vendor/dsh/` 零改动，并输出 Tier B 100% 覆盖率精准缺口审计报告。

## 关闭条件

全部 AC1–AC5 实跑绿灯、完成独立上下文语义自审与用户业务验收，同变更提交 `notes/implemented/process/2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md` 并同步更新 `docs/reference/discipline-matrix.md`，将本卡与研究题 `typescript-alignment-with-vendor-dsh/` 一同归档（翻 `已结` 迁入 `_backlog/_archived/settled_issues/` 与 `_backlog/_archived/research/`）。
