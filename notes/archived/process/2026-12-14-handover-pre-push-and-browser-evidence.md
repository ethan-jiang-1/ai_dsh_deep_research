# Agent Note: 接手体检 D9/D10 补口——pre-push 类型门、锁文件护栏与来源锚定的浏览器证据

Status: implemented
Archived: 2026-12-30

## Problem

本文的 D9/D10 指 2026-12-14 L1 接手体检的维度编号：本地/CI 口径、门禁与证据路由。该体检留下两处同一类缺口：**本地绿灯不能证明它对应哪个 CI required 面或哪个源提交**；补口后的首次远端 CI 又暴露同一类的第三处：**本地安装前置也没有锁文件护栏**。

- **D9 本地提交链不含 TypeChecker**：[AGENTS.md](../../../AGENTS.md) 的日常链只跑 `pnpm verify` + `pnpm test`，[pre-commit](../../../tools/hooks/pre-commit) 明确把重型 TypeChecker 留给 CI；而 [ci.yml](../../../.github/workflows/ci.yml) 的 required `typecheck` job 包含 `pnpm typecheck`。纯类型错误可以在本地提交绿灯、到 Push CI 才红。DSH 上游 `vendor/dsh/.agents/skills/dsh-pre-push-checks/SKILL.md` 的分层是：Git hook 故意窄，pre-push 只跑增量仓库 typecheck，CI 拥有穷尽覆盖。
- **D10 真浏览器证据没有源锚**：[client-load.entry.ts](../../../checks/smoke/client-load.entry.ts) 写 `client-load-latest.json` 时只有时间/状态/失败列表，不能回答“这份 PASS 对应哪个 HEAD”；既有文档/错误提示中的 `pnpm exec playwright install chromium` 在本仓也不可执行——Playwright 只是 vendor 全树安装的 `.pnpm` 传递产物，根 `node_modules/.bin` 没有这个 bin。基线预检的 remedy 复制了同一条不可执行命令，缺 Chromium 时接手者按提示补前置仍会失败。另：`dismissPreviewNotice` 把宿主的晚挂遮罩抢跑记成 `absent` 并当绿；2026-12-14 高负载下同一页先 `absent`，随后 `预览版说明` 的 mask 拦截窄视口点击，失败被归到 Hero 几何而不是遮罩。D10 的“真浏览器证据”不能以抢跑的 absent 充当关闭检查。收口门禁同样把正常切换会话取消的 `workspaceFiles/read`（`net::ERR_ABORTED`）列为“非预期 HTTP 4xx/5xx”，但同一取消模式的 `workspaceFiles/list` 早被豁免——同源取消却一放一杀。
- **本地/CI 的锁文件前置可静默漂移**：三个 compaction peer 加进包清单（commit `247ca9c2` 等）却未同步 `pnpm-lock.yaml`；本地普通 `pnpm install` 直接刷新 node_modules 把它掩盖，而远端所有依赖 `setup-vendor` 的 job 在 `pnpm install --frozen-lockfile` 处以 `ERR_PNPM_OUTDATED_LOCKFILE` 整片失败。该失败与 D9 同源：本地绿没有覆盖 CI 的安装前置。

两处缺口分别已在 L1 体检的 D9/D10 计分，并共同解释了为什么“本地绿”不能直接当“发布候选绿”。

## Decision

1. **采用上游 pre-push 的窄层，不复制 CI**：新增 [tools/hooks/pre-push](../../../tools/hooks/pre-push)，只跑 `pnpm typecheck`；pre-commit 保持秒级，全量 tests/构建/干净室安装继续归 Push CI。`tools/env.sh` 通过同一个 `core.hooksPath` 同时激活两个 hook。**不设**全量 pre-push 聚合、不新增 `preflight:ci` 镜像；本地证据选择仍由 [dev-loop.md](../../../docs/guides/dev-loop.md) 的任务型路由表拥有。
2. **把 hook 变成可回归的仓库合同**：`repo-conventions` 门禁断言 [pre-push](../../../tools/hooks/pre-push) 存在且含真实的 `pnpm typecheck` 调用；案例表注入“删文件”和“替换 typecheck”两个负例。`language-discipline` 的无后缀 shebang 闭集登记该 hook，[code-discipline.md](../../../docs/contracts/code-discipline.md) 的 Class B 例外从 13 项更新为 14 项。
3. **证据携带源码身份**：新增 [baseline-preflight.ts](../../../checks/lib/harness/baseline-preflight.ts) 中的 `sourceIdentityOf`（纯核，git runner 注入；原独立 micro-file 已于 Round 3 Wave B2a-2 并入），[client-load.entry.ts](../../../checks/smoke/client-load.entry.ts) 以 `gitEnv('worktree')` 读取 `HEAD` / `git status --porcelain`，把顶层 `commit` / `dirty` 写入 `client-load-latest.json` 与失败现场 `meta.json`。commit 缺失或 status 不可读时显式写 `null`，不伪装为旧 commit 或干净树。`dismissPreviewNotice` 在首屏后对显式标题/Continue 做 5 秒有界等待再判 `absent`；晚挂遮罩不再被当成“无遮罩”。收口门禁对同一取消模式的 `workspaceFiles/list` 与 `workspaceFiles/read` 都接受 `net::ERR_ABORTED`，其余 4xx/5xx 仍失败。
4. **浏览器安装与 harness 同源**：新增 [install-browser.ts](../../../tools/build/install-browser.ts) 与根命令 `pnpm run browser:install`；它复用 [playwright.ts](../../../checks/lib/harness/playwright.ts) 的 `playwrightPackageDirs` 解析顺序，找到 harness 实际 import 的同一份 Playwright 包再调用其 `cli.js install chromium`。所有 remedy 与文档改用该命令；不新增 root Playwright 依赖。
5. **锁文件前置变成 keyless 合同**：新增 [lockfile-sync.test.ts](../../../tests/checks/repo/lockfile-sync.test.ts)，读取根与 `packages/*` 的 package.json 直接依赖（含 peer），要求每个名字在 `pnpm-lock.yaml` 对应 importer 中有条目；缺失即红并指向 `pnpm install --lockfile-only`。specifier 精确性不在此重复（workspace override 合法改写锁文件 specifier，等式的正本是 CI 的 frozen-lockfile）。

这次采用 `dsh-pre-push-checks` 的本地类型门部分，是对 [2026-10-07 语料吸收 Note](2026-10-07-dsh-plugin-corpus-absorption.md) 中“当时不移植”的**部分更新**；PR/stack 证据选择仍不适用，吸收 Note 保留并互链。

## Alternatives considered

- **把 `pnpm typecheck` 塞进 pre-commit**：每次 commit 都付全仓类型检查成本，违背本仓 `<15s` 快环；上游明确把 pre-push 放类型门。输给 pre-push。
- **pre-push 复制完整 CI（tests + build + L2 安装）**：与上游“hooks 故意窄、CI 穷尽覆盖”相反，push 分钟级等待会逼出 `--no-verify`；且本地证据选择本来由任务型路由表负责。输给窄门 + Push CI。
- **新增 `preflight:ci` 聚合命令或恢复 `check:pre-push`**：与本仓已采纳的“本地按改动面选最小证据”重复，会成为第二份 CI 清单并漂移；本变更只关闭这两个接手缺口，不替代 CI。输给既有脚本清单。
- **给根加 Playwright 直接依赖**：会与 vendor 全树锁定的 Playwright 版本形成两份事实，还可能让 harness 的 `.pnpm` 解析与安装器版本分离。输给共享 `playwrightPackageDirs`。
- **只修正文档里的 `pnpm exec playwright` 命令而不加安装入口**：根 bin 不存在的事实还在，用户每次要手拼 `.pnpm` 路径；无法做到“按提示一步补齐”。输给同源命令。
- **只在外部日志记录 commit**：artifact 仍然不自描述，后续读 `client-load-latest.json` 的脚本无法判证据是否过时。输给字段进入 artifact + 纯核测试。
- **不给 hook 加门禁，只靠文档**：删掉 pre-push 或把它替换成 `true` 后，本地会在无人察觉时回到 D9 的假绿；已有 `repo-conventions` 的钩子域是最低成本归属。输给门禁 + 两个负例。
- **只靠 CI 的 frozen-lockfile，不在本地回归加锁文件合同**：本次漂移在远端整片失败前没有任何本地红；修完再靠 CI 发现下一处同样迟到。输给 keyless 的名字对账测试。
- **把 Preview Notice 的 `absent` 直接当关闭通过**：宿主的晚挂遮罩让高负载真浏览器在后续窄视口以 mask 拦截失败；现象被误记为几何回归。输给显式标题/Continue 的有界等待。
- **用固定 sleep 等遮罩**：不能证明状态到达，且高负载下仍可能错过；输给对显式标题/Continue 的轮询有界窗口。
- **把 `net::ERR_ABORTED` 一律忽略**：会掩盖真断连与应到未到的读；只把已确认的会话切换取消（workspaceFiles/list 与 read）加入豁免，其余失败继续红。
- **把 workspaceFiles/read 的取消也判为 4xx/5xx**：它是浏览器取消的在途读，不是服务器 4xx/5xx；同源 list 已有豁免。输给对称豁免。
- **在 pre-push 里跑 `pnpm install --frozen-lockfile`**：需要网络且分钟级，超出上游 pre-push 窄层；本地来源检查在 `pnpm test` 就能用，且不重复解析。输给静态合同测试。
- **直接删除旧“不移植”结论**：旧 Note 仍是本次部分更新的决定理由载体，直接删会丢上下文；且 PR/stack 部分仍未移植。输给保留 + 交叉更新。

## Consequences

- `tools/hooks/pre-push` 进入永久 shell 例外闭集（14 项，Class B），`pnpm verify` 的 `repo-conventions` 从此检查它；删除/替换会红。
- `pnpm typecheck` 成为 push 前自动成本；`git push --no-verify` 仍须在交付说明记录理由与补跑证据。pre-commit 的快环目标不变。
- `client-load-latest.json` 与失败 meta 多两个可选字段 `commit`/`dirty`；已有读取方不需要改。证据的验收含义变成“当前 HEAD 的 PASS”，不再允许把旧 timestamp 当当前证据。
- Preview Notice 的 `absent` 语义现在最多等 5 秒显式标题/Continue 后才成立；正常种子路径仍见 `dismissed`，缺席时多 5 秒而不是抢先通过。
- `browser:install` 依赖 `pnpm install` 的 vendor 树；`vendor` 无 Playwright 时安装器与 harness 都会在同一个解析点显式报缺，不会一个装 A 版本、另一个起 B 版本。
- 该变更不改变 `packages/deep-research-pack` 的运行时产物；版本仍为 0.4.17，不需要为了开发工具变更单独升版。
- 既有接手体检 Note [2026-12-14-handover-baseline-preflight.md](2026-12-14-handover-baseline-preflight.md) 对四条底线的判定保持有效；本 Note 只给其中③的当前证据补源锚、给该机器的 Chromium 前置提供可用入口。

## Verification

- **pre-push 红绿**：临时放置一个 `string` 赋给 `number` 的 TS 探针，`bash tools/hooks/pre-push` 以 exit 1 报 `TS2322` 并给出补跑提示；删除探针后同一命令 exit 0，打印类型门绿。
- **门禁自测**：`node checks/smoke/gates.e2e.ts --gate=repo-conventions` → `全绿（5 个注入案例 + 0 个对照）`；`node checks/verify/verify.ts --only=repo-conventions` 与 `language-discipline` 测试均通过（Class B 闭集 14 项）。
- **全量回归**：`pnpm test` 390 files / 2969 tests passed；`node checks/verify/verify.ts` 全绿；生成物 `docs:check`、`render-test-index --check`、`record-asset-ledger --check` 均 up to date；CI required `pnpm dup` 0 clones（顺带收口既有 4 对克隆：协议夹具、patch-targets heredoc 解包、protocol-audit 四字段归一）。
- **锁文件**：`pnpm install --lockfile-only` 后 `pnpm install --frozen-lockfile` 成功；锁文件测试的正控绿，负控临时删掉 3 个 compaction peer 的 lockfile 条目时点名 `peerDependencies.@deepseek-ai/dsh-{command-compact,compaction-basic,compaction-tool-result-pruner}` 未写入 importer，随后恢复全绿。
- **证据源身份**：`tests/checks/harness/baseline-preflight.test.ts` 的两条 source-identity 用例覆盖 commit trim、dirty 正反例、非 git / 空 HEAD / status 失败显式 `null`；`client-load.entry` 在真实 Chromium 下 `ALL PASS`，`client-load-latest.json` 写入 `commit` 与 `dirty`。
- **高负载真浏览器复跑**：147d7054 在 host load/cpu > 1.5 时本地一次失败，现场 `runtime/smoke-workspace/client-load-2026-12-14T16-12-32-598Z`（Preview Notice 先 absent、后以 `预览版说明` mask 拦截窄视口点击）；给 `dismissPreviewNotice` 加显式标题/Continue 的 5 秒有界等待后，同一 seed/Chromium 命令本地 `ALL PASS`（`overlay=dismissed`，390/350 窄视口 hit=true）。a8e6da92 的 clean 本地复跑又暴露 `workspaceFiles/read` 的 `ERR_ABORTED` 被收口门禁误判为 4xx/5xx；对称豁免该会话切换取消后复跑通过。远端 147d7054 的手动 client-ui（含 product-boot）与 model-smoke 均绿。
- **浏览器前置**：`node checks/lib/harness/baseline-preflight.ts` 四行全 `ok`；`pnpm run browser:install --dry-run` 解析到与 harness 相同的 Playwright 包并列出目标 Chromium。本机 Playwright CDN 下载挂起，现有 Chromium 1228 经 harness 的版本回退路径完成真浏览器证据；默认缓存补齐后预检通过。
