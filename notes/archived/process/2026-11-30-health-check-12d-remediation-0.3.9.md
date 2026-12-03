# Agent Note: 十二维健康体检全绿收口与发布锚加固（0.3.9）

Status: implemented
Archived: 2026-12-03

## Problem

十二维健康体检暴露的是「已经绿了但没真的防住」这一类缺口：`defaults/command.ts` 与方法库共用 `.method-library.lock`，并发改默认与改方法库会互相阻塞，还抛出「方法库写入」的误导报错；`readSettings()` 也不是纯只读——隔离损坏备份只应在显式 `quarantineCorrupt: true` 时发生；冷启动预检在 `--check` 模式下仍 `source tools/env.sh`，不是纯只读。发布面留着「默认绿、handoff 红」的缝隙：`release-check` 默认模式不校验 `refs/tags/${packVersion}` 是否已被历史 commit 占用。文档与账本面反向松弛：活跃区 35 处旧链接靠重定向账本豁免，账本 718 条中大量条目已无消费者。若不做这轮收口，体检全绿只会是默认门达到的绿，而不是防线真的在场。

## Decision

1. **数据边界与工作区原子写统一（#4）**：从 [`packages/deep-research-pack/src/method-library-io.ts`](../../../packages/deep-research-pack/src/method-library-io.ts) 抽离通用 `safeWorkspaceFilePath` / `writeWorkspaceFileAtomic` / `withWorkspaceFileLock` 原语，[`defaults/command.ts`](../../../packages/deep-research-pack/src/defaults/command.ts) 改用独立锁 `.research-defaults.lock` 并具备 `wx` `0o600` + `fsync` + `rename` + hardlink/`realpath` 越界拒绝；[`startup/settings.ts`](../../../packages/deep-research-pack/src/startup/settings.ts) 的 `readSettings()` 默认纯只读，仅在显式 `quarantineCorrupt: true`（`writeSettings` 覆写前）才隔离 `.corrupt` 备份；[`defaults/index.ts`](../../../packages/deep-research-pack/src/defaults/index.ts) 的 `lastDiagnostic` 收归 `apply(ctx)` 闭包作用域。
2. **运行态上下文按角色过滤与 Team 工具单调守卫（#6）**：[`content/index.ts`](../../../packages/deep-research-pack/src/content/index.ts) 改用 `systemPrompt.context` 回调按会话 `agentPreset` 过滤，对不做研究的 `method-editor` 跳过 17 KB `research:manual` 注入（真 Loader 实测首请求由 ≈9.3k 降至 6,712 token，省 2,507 token），并同步重录 `snapshots/replay/research-face/method-editor`；[`guards/policy.ts`](../../../packages/deep-research-pack/src/guards/policy.ts) 与 [`guards/index.ts`](../../../packages/deep-research-pack/src/guards/index.ts) 新增 `validateTeamToolGuard` 与 `isMethodEditorRestrictedTarget`，单调拦回独立非 Lead 角色调用 `spawn_teammate` / `wait_agent` / `team_task_*`、拦回 Teammate 调用 `spawn_teammate` / `ask_user_question` / `create_goal` / `present`（放行 `team_task_*` 协作），以及拦回 Method Editor 写任何 `drt_*` bundle。
3. **冷启动纯只读预检与活跃文档零重定向（#5 / #7）**：[`tools/build/bootstrap.sh`](../../../tools/build/bootstrap.sh) 在 `--check` 模式下不再 `source tools/env.sh`，改为纯只读检查隔离目录与 `core.hooksPath`；同步根 [`AGENTS.md`](../../../AGENTS.md)、[`packages/deep-research-pack/AGENTS.md`](../../../packages/deep-research-pack/AGENTS.md)、[`docs/guides/dev-loop.md`](../../../docs/guides/dev-loop.md)、[`.gitignore`](../../../.gitignore)、[`tsconfig.host.json`](../../../packages/deep-research-pack/tsconfig.host.json) 与 [`tools/release/export-dist.mjs`](../../../tools/release/export-dist.mjs) 中的滞后描述；收窄 [`checks/verify/gates/a-docs.mjs`](../../../checks/verify/gates/a-docs.mjs) `md-links` 重定向豁免，使 `notes/README.md`、`_backlog/` 活跃区与 `tests/fixtures/` README 均不得依赖重定向账本，并就地修齐 35 处活跃旧链接。
4. **重定向账本瘦身与已吸收 Note 代谢归档（#8）**：清理 [`checks/test-path-redirects.json`](../../../checks/test-path-redirects.json) 中 320 条经全仓静态验证确证零消费者的条目（718 → 400 条，保留冻结层与链式解析合同）；按 `archiving-a-note` 逐篇确认吸收 owner 后，将 8 篇已被 `docs/contracts/release.md` / `notes/README.md` / `c-notes` 门禁完全吸收的早期 Note 归档进 `notes/archived/`。
5. **发布锚默认防线、Push CI 挂载底线与 `0.3.9` 重锚（#2 / #10）**：[`checks/lib/repo/release-anchor.mjs`](../../../checks/lib/repo/release-anchor.mjs) 与 [`checks/release/release-check.mjs`](../../../checks/release/release-check.mjs) 在默认模式也校验 `refs/tags/${packVersion}` 是否已被历史 commit 占用（报 `release-version-tag-already-used`），堵住“默认绿、handoff 红”缝隙；将 `preset.e2e.mjs` 升格进 [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml) `typecheck` 作业（同步 `registry.json` `tier: ci` 与 `nightly.yml` 除重）；版本升至 **`0.3.9`** 并重导 `_dist/` 与本地 annotated tag `0.3.9`。

## Alternatives considered

- **让 `defaults/command.ts` 继续共用 `.method-library.lock`**：并发改默认与改方法库会互相阻塞并抛出“方法库写入”误导报错；改为参数化独立锁 `.research-defaults.lock`。
- **删除非 Lead preset persona 中的 Team 边界提醒句**：既违反 BUG-071 / BUG-143 回归断言，也会让模型在被守卫拦截前白耗工具调用轮次；改为“persona 一行告知 + `ctx.tools.guard` 单调硬拦截”双层纵深。
- **直接删除 `test-path-redirects.json` 中的全部链式条目**：违反 `docs/policy.md` 与 `redirect-ledger.test.mjs` 对冻结层历史路径的多跳追踪合同；改为仅剔除全仓零消费者条目，并收窄活跃区豁免。

## Verification

- **先红后绿反证**：
  - `defaults-command.spec.mjs` + `startup.spec.mjs`：新增 hardlink 拒写、独立锁 `.research-defaults.lock`、0600 权限与 `readSettings()` 纯只读测试先红（2 fail）→ 实现后 38/38 转绿；
  - `content-effect.spec.mjs` + `guards-effect.spec.mjs`：新增 `method-editor` 零手册注入与非 Lead/Teammate/Method Editor 单调守卫测试先红（2 fail）→ 实现后 12/12 转绿；
  - `a-docs.mjs` 收窄 `md-links` 豁免：先在活文档上实测抓出 35 处依赖重定向的旧链接（红）→ 全量修齐并增补 `gates-cases.mjs` `md-links-charter-uses-ledger` 后，`gates.e2e.mjs --gate=md-links`（7 注入案例 + 2 对照）全绿；
  - `release-anchor.test.mjs` + `node checks/release/release-check.mjs`：新增 `release-version-tag-already-used` 单测先红、实树未升版 `0.3.8` 上 `release-check` 真实报红（`fe4161f ≠ HEAD`）→ 升版 `0.3.9` 后转绿。
- **L0 / L1 / L2 全矩阵实跑**：
  - `pnpm verify`（61/61 PASS）· `pnpm lint`（0 warn / 0 error）· `pnpm typecheck`（host + client + scripts 0 error）· `pnpm docs:check`（up to date）· `pnpm test:vendor`（5/5 PASS）· `pnpm test`（`test:spec` + `test:checks` 全绿）；
  - `bash tools/build/bootstrap.sh --check`（纯只读就绪）；
  - `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.mjs`（5 角色 + 2 worker 真挂载与 skill 隔离 ALL PASS）；
  - `pack.e2e.mjs`（94 条目 ALL PASS）· `doctor.e2e.mjs`（ALL PASS）· `method-library-tool.e2e.mjs`（PASS）· `model-experience.e2e.mjs`（5 角色真 Loader 计价，`method-editor` 6,712 tokens 零手册注入 PASS）；
  - `release.entry.mjs --install-only`（干净室装 `0.3.9` tarball + doctor + 安装域 `preset.e2e` + 卸载 ALL PASS）· `lifecycle.entry.mjs`（14 挂载行 + 7 子路径双语显示面 + 4 行 disposer + 卸载保留数据 ALL PASS）；
  - `snapshot-replay.entry.mjs --read-only --layers a,b`（重录 `method-editor` 后 5/5 角色 A+B 层 ALL PASS）；
  - 提交并打本地 annotated tag `0.3.9` 后实跑 `node checks/release/release-check.mjs --handoff` 通过。

## Related

相关前序决定：[handoff-readiness-all-green](./2026-11-28-handoff-readiness-all-green.md) · [handoff-anchor](./2026-11-15-handoff-anchor.md) · [e2e-as-radar-dsh-native-assets](../testing/2026-11-29-e2e-as-radar-dsh-native-assets.md)。

## Consequences

- **代价 = 写入面更慢更硬**：`.research-defaults.lock` 独立成锁，写要 `wx` `0o600` + `fsync` + `rename`，hardlink/`realpath` 越界拒绝；`readSettings()` 转为纯只读，坏设置不再顺手自愈，要显式 `quarantineCorrupt: true` 才隔离。
- **所得 = 并发与越界都有结构答案**：改默认与改方法库不再互相阻塞、也不再抛「方法库写入」的误导报错；`lastDiagnostic` 收归 `apply(ctx)` 闭包作用域，状态不再跨会话串味。
- **代价 = 一次跨面的同批改动**：账本 718 → 400 条、8 篇早期 Note 归档、活跃区 35 处旧链接就地修齐、`md-links` 重定向豁免收窄，任何一处漏改都红。
- **所得 = 默认门不再漏发布锚与上下文预算**：`release-check` 默认模式也校验 `refs/tags/${packVersion}` 占用；`method-editor` 跳过 17 KB `research:manual` 注入，首请求由 ≈9.3k 降至 6,712 token；Team 工具由 `ctx.tools.guard` 单调硬拦截。
