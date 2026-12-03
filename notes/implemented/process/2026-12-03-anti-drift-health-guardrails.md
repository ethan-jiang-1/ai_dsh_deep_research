# Agent Note: 12 维体检收口与防「绿→黄/红」机械防线（0.3.10）

Status: implemented

## Problem

仓库每次经体检或专项加固拉绿后，后续继续演化仍会从四条缝隙退回黄/红：

1. **已打 tag 的版本号被复用重导 `_dist/`**：`0.3.9` tag 后推进 36 个 commit，仍按 `0.3.9` 重建 `_dist/`，而 `export-dist.mjs` 与 `pnpm verify` 均不查 `refs/tags/<version>` 是否已被历史 commit 占用，导致日常 L0 全绿、而 `release-check` 与发布/交付锚真实失败。
2. **`src/` 新代码命中老门禁盲区**：`BUG-514` Host 冷热标题和解在 `src/index.ts` / `session-title-fallback.ts` / `session-log-fallback.ts` 引入了硬编码 5 角色表（`role-list-sync` 不扫 `src/`）、`effect` 外置 `AbortController`、无条件回落 `homedir()/.dsh` 以及 `catch { return undefined }` / `catch { continue }` 控制流静默吞错（逃过旧 `semantic-guardrails` 空 catch 判据）。
3. **常驻面擦边写满 + 代谢/内环失衡**：`content/manual.md` 达到 9,993/10,000 字符（仅余 7 字符触发余量）；`notes/implemented/` 滞留已失去未来决策价值的点状历史 Note；`tests-typecheck.test.mjs` 对同一 `tsconfig.tests.json` 重复编译 3 次拖慢回归；新录制的 `scout` 场景因 `cardTitleOf` 在第 60 字符留尾空格而与 DOM `.trim()` 金标准差 1 空格。

## Decision

1. **BUG-514 宿主标题和解收口与边框硬化**：[`session-title-fallback.ts`](../../../packages/deep-research-pack/src/session-title-fallback.ts) 删除硬编码 `PRESET_FALLBACK_LABELS` 映射表，改由 [`src/index.ts`](../../../packages/deep-research-pack/src/index.ts) 从盘上 `presets/*.patch.yml` 的 `config.name` 动态读取；[`src/index.ts`](../../../packages/deep-research-pack/src/index.ts) 删除 7 个手抄 `*Like` 影子接口与 `ctx.inject([... ] as never)` 强转，接入 DSH 真实服务契约类型（`@deepseek-ai/dsh-app-boot` / `dsh-api-session-controller` / `dsh-session` / `dsh-session-projection-cache` / `dsh-session-query` / `dsh-session-title`），顺带消除了 `session/event` 中永不命中的 `session/disposed` 死分支；`AbortController` 移入 `scoped.effect` 内避免二次挂载复用已中止信号；优先经 DSH `dshHomePath('sessions')` 定位会话根、无明确 home 时[`session-log-fallback.ts`](../../../packages/deep-research-pack/src/session-log-fallback.ts) 拒绝偷读 `~/.dsh` 并输出显式告警（`decodeMultiFrameZstd` 因 Node 22 `zstdDecompressSync` 只解首帧且上游未导出 `zstd.ts` 而保留）；[`cardTitleOf`](../../../packages/deep-research-pack/src/lib/events/tool-card.ts) 对 60 字符截断串执行 `.trimEnd()` 与 DOM 渲染对齐。
2. **四道防回退机械防线扩围**：
   - **`export-dist.mjs` + `release-version` 共用 `collectReleaseAnchorInput`**：[`release-anchor.mjs`](../../../checks/lib/repo/release-anchor.mjs) 保持零 I/O 纯判据边界并提供注入 `runGit` 的 `collectReleaseAnchorInput`；[`export-dist.mjs`](../../../tools/release/export-dist.mjs) 在清目录与构建前拒用已指历史 commit 的版本号导出 `_dist/`；[`e-workspace.mjs`](../../../checks/verify/gates/e-workspace.mjs) 的 `release-version` 门禁在本地 `.git` 且该 tag 已 fetched 并指向旧 commit 时同步报 `[release-version-tag-already-used]`（无 `.git` / 未抓 tag 的浅克隆安全退回，不造假红）。
   - **`role-list-sync` 扩围至 `packages/deep-research-pack/src/`**：[`b-pack.mjs`](../../../checks/verify/gates/b-pack.mjs) 去注释后同时检查单行数组、`[...]` 与 `{...}` 对象字面量角色键（`≥3` 键）；保留 `tools/record/record-role-fixture.mjs` 的 `ROLE_PROMPTS` 只做探针字典。
   - **`semantic-guardrails` 扩围三道规则**：[`semantic-guardrails.test.mjs`](../../../tests/checks/repo/semantic-guardrails.test.mjs) 拦截无 `/* @silent-catch: ... */` 说明的 `catch { return; / return undefined; / continue; / break; }` 控制流静默回退，禁止在 `src/startup/settings.ts` 之外拼装 `homedir()` 与 `.dsh`，并拦截 `src/` 中 `ctx.inject([... ] as never / as any)` 绕过真 Cordis 服务契约的强转。
3. **T0 上下文下放至 ≤8,500 字符 + 4 角色活快照重录**：将 `content/manual.md` 中研究视角（lens）长段规则、信源分级表、机械边界与交叉验证细则下放至 [`evidence-and-lenses.md`](../../../packages/deep-research-pack/content/generic/evidence-and-lenses.md)（无 `{{...}}` 插值），`manual.md` 降至 8,489 字符并保持 `{{research_pack_root}}/content/generic/evidence-and-lenses.md` 指针与全部契约表/字段；按 `snapshots/README` 纪律重录 `lead`/`analyst`/`critic`/`scout` 4 份实模型快照并经 `--update-expected` 刷新 `ui.expected.md`。
4. **`tests-typecheck` 单次编译共享与资产代谢**：[`checkjs-ratchet.mjs`](../../../checks/lib/test-infra/checkjs-ratchet.mjs) 在单次 `ts.createProgram` 遍历中同时返回 scoped `counts` 与全量 `rawCounts`，[`tests-typecheck.test.mjs`](../../../tests/checks/test-infra/tests-typecheck.test.mjs) 复用单次编译产物；清理空目录 `notes/proposed/process/` 与零文件残留 `.pi/`，按 `archiving-a-note` 逐篇取证将两批共 23 篇已由 `docs/`、门禁与测试完整吸收且无活面入链的早期历史 Note（含前序 `0.3.9`、`0.3.8` 及 `2026-10/11` 阶段性落地记账）归档，重录 `notes/archived/manifest.json` 封印（`176` 篇，`notes/implemented/` 降至 `123` 篇活跃）；`runtime-clean --prune-home` 清理弃用 profile。
5. **版本重锚 `0.3.10`**：根与 pack 两处 `package.json` 及 live 安装文档同步升至 `0.3.10`，重生成 `_dist/` 三件与 `docs/reference/*.generated.md`、`tests/fixtures/asset-ledger/ledger.json`。

## Alternatives considered

- **只在 `release-check` 拦截 tag 复用、`export-dist.mjs` 与 `verify` 保持原样**：历史刚发生过 `export-dist` 重写 `_dist` 与 `verify` 绿而 `release-check` 红的分裂；改为导出入口与 `verify` 在 tag 在场时共守，且通过注入 `runGit` 保证无 tag 浅克隆零误伤。
- **直接删掉 `host-session-titles.spec.mjs` / `semantic-guardrails` 对 `catch` 的检查改靠人审**：此前已多次证明文档散文守不住新写 `src/`；扩 AST 规则并用 `@silent-catch:` 明示合理忽略成本更低且可机检。
- **仅把 `manual.md` 压几个词而不重录 4 份快照**：7 字符余量下一次任意改动立刻撞线，不治本；借本次具备 `DEEPSEEK_API_KEY` 与隔离 home 条件一次性下放并重录，换出 >1,500 字符安全余量。

## Verification

- **防线先红后绿反证**：
  - `role-list-sync-src-object-literal` 注入案例（`gates.e2e.mjs --gate=role-list-sync`）：2/2 注入案例（含 `src/` 对象字面量）红→绿；
  - `semantic-guardrails.test.mjs` 虚拟 TypeChecker 变异（`v3b`/`v3c`/`v5`/`v6`）先红后绿（全部 PASS）；
  - 未升版 `0.3.9` 时实跑 `node tools/release/export-dist.mjs` 与 `verify.mjs --only=release-version` 均按 `[release-version-tag-already-used]` 真红拒出（exit 1），升版 `0.3.10` 后转绿；`release-anchor.test.mjs` 8/8 PASS。
- **静态、类型与回归门禁**：
  - `node checks/release/release-check.mjs`：`OK version=0.3.10`（未打 tag 待提交后打 `0.3.10`）；
  - `pnpm verify`（63/63 PASS）· `pnpm lint`（0 warn / 0 error）· `pnpm typecheck`（pack host/client + scripts 0 error）· `pnpm test:vendor`（8/8 PASS）；
  - `pnpm test`：`test:spec` 1,992 / 1,992 PASS + `test:checks` 345 / 345 PASS（`tests-typecheck` 21.7s，总 checks 40.0s）；`tool-card` + `replay-fixtures` + `content-disclosure` 全绿。
- **L1 / L2 真环境验证**：
  - `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.mjs`：ALL PASS（5 角色 + 2 worker 真挂载与 skill 隔离）；
  - `pack.e2e.mjs` · `doctor.e2e.mjs` · `lifecycle.entry.mjs` · `release.entry.mjs --install-only`：ALL PASS；
  - `snapshot-replay.entry.mjs --read-only --layers a,b,c`（隔离录制 home）：5 场景 A/B + `scout` C0–C5 ALL PASS；
  - `bash tools/build/bootstrap.sh --check`：就绪；
  - [`client-load.entry.mjs`](../../../checks/smoke/client-load.entry.mjs) 与 [`client-load-reference.support.mjs`](../../../checks/smoke/client-load-reference.support.mjs) 同步传入 `workspacePath` 给 `latestFinalDelivery(windowed, cwd)`（对齐浏览器 `useStatusFeed` 绝对路径终稿判定），工作台 Runs 等待条件改为 `[data-hub-run-ownership="owned"]` 显式就绪并放行 DSH 无内存变化记录的预期 `404 /api/changes.summary?`；在 `load/cpu=0.94` 健康窗口下，**无 `--seed` 开发 home（`owned=5`）与 `--seed tests/fixtures/client-load-home`（`owned=1`）双模式全部 ALL PASS（exit 0）**；
  - `run-driver.mjs up` 自愈刷新 `runtime/harness-home` 至 `0.3.10` 并探针 GREEN，`doctor.mjs --install-only` 12/12 通过。

## Related

- 前序 `0.3.9` 收口记录（已随本轮取代并归档）：`notes/archived/process/2026-11-30-health-check-12d-remediation-0.3.9.md`
- 现行门禁与发布锚实现：[release-anchor.mjs](../../../checks/lib/repo/release-anchor.mjs) · [b-pack.mjs](../../../checks/verify/gates/b-pack.mjs) · [export-dist.mjs](../../../tools/release/export-dist.mjs) · [semantic-guardrails.test.mjs](../../../tests/checks/repo/semantic-guardrails.test.mjs) · [tests-typecheck.test.mjs](../../../tests/checks/test-infra/tests-typecheck.test.mjs) · [e-workspace.mjs](../../../checks/verify/gates/e-workspace.mjs)

## Consequences

- **代价 = `export-dist` 与 `verify` 对已打 tag 版本零容忍**：任何历史版本号只要本地 `.git` 有对应 tag 且不在 `HEAD`，构建/导出/verify 即红，不能先重建旧版 tarball 再补版本号。
- **代价 = `src/` 写法约束收紧**：新增 3 角色以上对象字面量、未标注 `@silent-catch:` 的控制流吞错或直拼 `homedir() + '.dsh'` 都会阻断提交；合法解析容错须显式标注理由或走结构化告警。
- **代价 = `checkjs-ratchet` 返回结构增 `rawCounts`**：保持既有 `{ counts, fileCount, samples }` 兼容，靠单次 `ts.createProgram` 将 `tests-typecheck` 由 ~107s 降至 ~21.7s。
- **残余**：`0.3.10` 待最终提交决定正式发版时按 `docs/contracts/release.md` 打本地 annotated tag `0.3.10` 并复验 `release-check --handoff`。
