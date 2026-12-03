---
status: 已结
opened: 2026-12-03
closed: 2026-12-03
---

# 推敲：12 维体检缺口收口与防「绿→黄/红」回退纪律

> 立卡：2026-12-03 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是 ｜ 毕业载体：[2026-12-03-anti-drift-health-guardrails](../../../notes/implemented/process/2026-12-03-anti-drift-health-guardrails.md)

**问题与期望结果：** 2026-12-03 只读 12 维接手体检（`HEAD = 32c9f256`）总分 `27/36`（开发就绪 `B`、发布就绪 `有缺口`），暴露 9 个黄项：维 1/3/7/12（`HEAD` 新增的 BUG-514 Host 冷热标题对账存在硬编码角色表、effect 外置 `AbortController`、回落 `~/.dsh` 与静默 `catch`）、维 2（`0.3.9` tag 落后 36 个 commit 且 `_dist/` 按旧号重建致 `release-check` FAIL）、维 6（`content/manual.md` 仅剩 7 字符触及 `T0_TRIGGER_CHARS`）、维 8（`notes/implemented/` 滞留已吸收 Note 与空目录/本地残留）、维 9（`tests-typecheck.test.mjs` 重复编译拖慢 `pnpm test` 至 ~5 分钟）及维 10（`typecheck`/L1/L2 未在当前 `HEAD` 复验）。期望将可修维度拉回绿灯，并针对「每次刚绿、写着写着又变黄/红」的根因建立可机检防线。

**当前情况（已结）：** 全部 6 项收口与 4 道防回退防线已落地：
- BUG-514 Host 对账（[session-title-fallback.ts](../../../packages/deep-research-pack/src/session-title-fallback.ts)、[index.ts](../../../packages/deep-research-pack/src/index.ts)、[session-log-fallback.ts](../../../packages/deep-research-pack/src/session-log-fallback.ts)、[host-session-titles.spec.mjs](../../../tests/pack/contract/host-session-titles.spec.mjs)、[session-title-fallback.spec.mjs](../../../tests/pack/contract/session-title-fallback.spec.mjs)）收口完毕并补回归。
- 四道机械防回退防线（`role-list-sync` 扫 `src/`、`semantic-guardrails` 静默回退 `catch` 与 `homedir() + '.dsh'`、`export-dist` 与 `release-version` 复用历史 tag 拦截）均已完成红→绿实证。
- `content/manual.md` 下放至 `8,489` 字符（新细则 [evidence-and-lenses.md](../../../packages/deep-research-pack/content/generic/evidence-and-lenses.md)），同步修正 [`cardTitleOf`](../../../packages/deep-research-pack/src/lib/events/tool-card.ts) 尾空格修剪，重录 `lead`/`analyst`/`critic`/`scout` 4 份实模型快照并刷新 `ui.expected.md`。
- `tests-typecheck.test.mjs` 单次 `tsc` 编译由 ≈107s 降至 ≈21.7s；删除空目录 `notes/proposed/process/`，按 `archiving-a-note` 归档 5 篇被吸收/点状历史 Note 并重录封印 `158` 篇；`runtime-clean --prune-home --yes` 清理 6 项过期 verdict。
- 根/包及安装文档同步升至 `0.3.10` 并重导 `_dist/`；`release-check.mjs`、`verify`、`lint`、`typecheck`、`test:vendor`（8/8）、`test:spec`（1,992/1,992）、`test:checks`（345/345）、`preset.e2e`（REAL=1）、`pack.e2e`、`doctor.e2e`、`lifecycle.entry`、`release.entry`、`snapshot-replay.entry`（5 场景 A/B + `scout` C0–C5）全绿；`client-load.entry` 因宿主负载 `2.42 / 4.22 > 1.5` 自拒 `NOT-RUN (exit 2)`，诚实单列未充绿。

**未决问题：** 无阻塞遗留；`client-load.entry` 独立低负载压测与 `0.3.10` commit 后打 tag 跑 `release-check --handoff` 留作交付后标准操作。

**下一步：** 本卡已结归档至 `_backlog/_archived/settled_issues/`；持久规则与取舍沉淀于 [2026-12-03-anti-drift-health-guardrails](../../../notes/implemented/process/2026-12-03-anti-drift-health-guardrails.md)。

## 为什么会「写着写着变黄/红」（病根与防回退纪律）

| 复发场景（实证） | 为什么既有的绿灯没拦住 | 新增防线（机械门禁 + 劳动纪律） |
|---|---|---|
| **1. tag 后带旧号继续改代码并重打 `_dist/`**（`0.3.9` tag 后 36 commits 仍重建 `0.3.9` 制品） | `export-dist.mjs` 不查当前版本是否已有历史 tag；`verify` 与 `ci.yml` 不跑 `release-check` | **机械**：`export-dist.mjs` 前置校验 tag 占用（同号已指历史 commit 即硬拒）；`verify` 的 `dist-tarball` 同步校验若 `_dist` 制品与 `release-check` 冲突即报错。<br>**纪律**：任何版本 tag 落定后的首个产品变更，发布前绝不复用已打 tag 号重写 `_dist/`。 |
| **2. 新写 `src/` 代码命中老门禁盲区**（硬编码角色表逃过 `role-list-sync`、`catch { return undefined }` 逃过 `semantic-guardrails`、直拼 `~/.dsh`） | `role-list-sync` 只扫 `checks/tests/tools` 不扫 `src/`；`semantic-guardrails` 只判空/`console` catch；无 `homedir()/.dsh` 扫描 | **机械**：① `role-list-sync` 扩围到 `packages/deep-research-pack/src/`（去注释，含 `{ ... }` 键）；② `semantic-guardrails` 拦截无 `@silent-catch:` 的控制流静默 `catch`（`return;` / `return undefined;` / `continue;` / `break;`）并拦截非 `startup/settings.ts` 中 `homedir()` 与 `.dsh` 混用。 |
| **3. 常驻面贴边写满 + 治理记忆只增不减**（`manual.md` 9,993/10,000 字符；`notes/implemented/` 145 篇） | 只有硬顶没有留白预算，且 Note 仅入不退，累积成理解负担与擦边红灯 | **机械/常规**：`manual.md` 下放细则至 `content/generic/` 至 ≤8,500 字符；按 `archiving-a-note` 分批归档已被 `docs/` 与 `verify` 完整承接的早期 `implemented` Note。<br>**纪律**：每次大改或里程碑收尾同步跑一遍 `notes/implemented/` 代谢筛选。 |
| **4. 回归太慢诱发跳检 + 四底线只跑 L0**（`tests-typecheck` 重复编译 3 次拖慢至 5 分钟） | `pnpm test:checks` 慢导致开发者只依赖局部 `pre-commit` 或只看 L0 | **机械**：`tests-typecheck.test.mjs` 复用单次 `tsc` 诊断结果降耗时。<br>**纪律**：触及 `packages/deep-research-pack/src/` 或 `presets/` 的交付，必须分列并实跑 `typecheck` + L1 `preset.e2e` + L2 `release.entry`。 |

## 方案与取舍

1. **宿主能力与边界（维 1/3/7/12）**：不改只读 `vendor/dsh/`；在现有 BUG-514 Host 对账之上，保证无硬编码角色名、无跨 home `~/.dsh` 泄漏、无外置 `AbortController` 锁死、无未标注静默 `catch`。待后续上游升级 `vendor/dsh` 时再把冷日志修复迁回 `sessionController`（写进后续 trigger，不在本轮越界改 `vendor/dsh`）。
2. **门禁扩围（防复发核心）**：
   - `checks/verify/gates/b-pack.mjs`（`role-list-sync`）：扩展扫描 `packages/deep-research-pack/src/`（`.ts`/`.tsx` 去注释后查单行、`[...]`、`{ ... }` 对象键）。
   - `tests/checks/repo/semantic-guardrails.test.mjs`：新增「非解析类控制流静默 `catch`」与「非授权文件直接拼 `homedir() + '.dsh'`」两道 AST/TypeChecker 守卫，配虚拟源码反证。
   - `tools/release/export-dist.mjs` + `checks/verify/gates/e-workspace.mjs`（`dist-tarball`）：禁止复用已打历史 tag 的版本号生成 `_dist` 制品。
3. **T0 上下文瘦身（维 6）**：将 `content/manual.md` 中“研究视角（lens）”完整选择/执行/覆盖/报告规则与“来源证明（C-lite）”长段迁入 `content/generic/`（`evidence-and-lenses.md`），在 `manual.md` 保留不变量摘要与 `{{research_pack_root}}/content/generic/...` 指针，确保不破坏 `evaluation-contract` / `presets.spec` / `content-injection` 的任何断言。
4. **资产代谢与内环提速（维 8/9）**：
   - 依 `archiving-a-note` 逐篇取证并归档已被 `docs/` 与门禁完整吸收的早期 `notes/implemented/`，重录封印；清理 `notes/proposed/process` 空目录与 `runtime/harness-home` 空壳警告。
   - 优化 `tests/checks/test-infra/tests-typecheck.test.mjs`，复用单次 `collectCheckJsDiagnostics(..., { applyScope: false })` 编译结果。
5. **版本锚与四底线验证（维 2/10）**：同 diff 将版本升至 `0.3.10`、重跑 `export-dist.mjs`，并实跑 `verify` + `lint` + `typecheck` + `test:vendor` + `test` + L1 `preset.e2e` + L2 `release.entry` / `lifecycle.entry` / `client-load.entry`。

## 判据形状

- **权威事实**：
  1. 角色显示名单一源 = 盘上 `packages/deep-research-pack/presets/*.patch.yml` 的 `config.name`；
  2. 版本与发布锚单一源 = `package.json` + `packages/deep-research-pack/package.json` + `git tag` + `_dist/` 同源一致；
  3. 会话根目录 = DSH `app-boot` 提供的 `dshHomePath('sessions')` 或显式 `DSH_HOME`；
  4. 静默异常容错 = `/* @silent-catch: <理由> */` 或显式告警日志。
- **读取方**：`verify.mjs`（`role-list-sync`、`dist-tarball`）、`semantic-guardrails.test.mjs`、`export-dist.mjs`、`release-check.mjs`。
- **坏输入**：
  - `src/` 出现 ≥3 个角色键的对象/数组 → `role-list-sync` 红；
  - `src/` 出现无 `@silent-catch:` 的 `catch { return undefined }` / `catch { continue }` → `semantic-guardrails` 红；
  - `src/startup/settings.ts` 之外出现 `homedir()` 与 `.dsh` 拼接 → `semantic-guardrails` 红；
  - `version` 已在历史 commit 打过 tag 时跑 `export-dist.mjs` 或留在 `_dist/` → `export-dist` / `dist-tarball` / `release-check` 红。
- **旧形态**：`session-title-fallback.ts` 的硬编码映射表直接删除，不做双轨兼容。
- **反证**：`gates.e2e` / `semantic-guardrails.test.mjs` 虚拟程序变异测试 / `release-anchor.test.mjs` 各自独立先红后绿。

## 验收标准

1. `node checks/verify/verify.mjs`、`pnpm lint`、`pnpm typecheck`、`pnpm test:vendor`、`pnpm test` 全部 `exit 0`（0 fail / 0 skip）。
2. `node checks/release/release-check.mjs` 返回 `exit 0`（`version=0.3.10`），`_dist/dsh-deep-research-pack-0.3.10.tgz` 与 `_dist/安装手册.md`、`_dist/build-manifest.json` 同源一致。
3. 扩围后的守卫（`role-list-sync` 扫 `src/`、`semantic-guardrails` 静默回退 `catch` 与 `homedir()/.dsh`、`export-dist` 复用历史 tag 拦截）均实证红→绿。
4. `packages/deep-research-pack/content/manual.md` 字符数 ≤ `8,500`（距 `T0_TRIGGER_CHARS=10,000` 留足 ≥15% 余量），`content-disclosure.spec.mjs` 全绿。
5. `notes/implemented/` 完成一批明确取证的代谢归档且 `note-tree` / `note-format` / `note-seal` / `note-owner` / `archived-note-pointer` 全绿。
6. L1 `preset.e2e`（`DSH_SMOKE_REAL=1`）与 L2 `release.entry` / `lifecycle.entry` / `snapshot-replay.entry`（A/B/C）在当前树实跑全绿；`client-load.entry` 因宿主 load 4.22 > 1.5 自拒 `NOT-RUN (exit 2)`（已诚实单列，未以 NOT-RUN 冒充通过）。

## 关闭条件

以上整改与四道机械防回退门禁均已落地实证，经 `reviewing-a-delivery` 独立对抗复核与 `pnpm verify` / `pnpm test` 收尾确认，毕业 Note 已落 [2026-12-03-anti-drift-health-guardrails](../../../notes/implemented/process/2026-12-03-anti-drift-health-guardrails.md)，本卡状态翻为 `已结`、`可关闭：是` 并移入 `_backlog/_archived/settled_issues/`。
