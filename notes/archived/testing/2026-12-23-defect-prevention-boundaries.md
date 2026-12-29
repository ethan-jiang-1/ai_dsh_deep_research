# Agent Note: 缺陷预防链的解析、提交路由与锁边界

Status: implemented
Archived: 2026-12-30

## Problem

既有共享 Markdown 遮罩、严格 JSON 棘轮和锁测试已在场，仍不能仅凭共享入口或测试名称证明所有相邻输入与交错被覆盖。引用中的列表标记遇 tab 时，原遮罩曾与 mdast 对同一嵌套代码块的归属不同；JSON 棘轮的扫描域与预提交路由也曾分离。锁测试中的单进程顺序成功不能证明跨进程竞争及释放时的世界状态。

这次围绕上述可观察边界加强现有资产，而不是另建缺陷分类账或把测试数量当作质量结果。依据和协议回执边界见 [研究题](../../../_backlog/_archived/research/agentic-bug-prevention/README.md)；[提交期质量 Note](./2026-12-21-quality-at-commit-deep-seams.md) 的共享原语和定向变异决定仍成立。

## Decision

1. **Markdown 结构按原始列位置处理 tab**：[markdown-mask.ts](../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts) 在识别结构前按实际列展开前缀 tab，保留围栏信息与正文原始内容；[一致性测试](../../../tests/contracts/markdown-mask-conformance.spec.ts) 对照递归 mdast，检查嵌套引用/列表、围栏闭合、正文保留和真实 readiness 消费。矩阵和样本是有限证据，不保证完整 CommonMark 输入空间。
2. **JSON 棘轮和预提交路由共用扫描域**：[json-parse-ratchet.ts](../../../checks/lib/harness/json-parse-ratchet.ts) 拥有既有目录及按文件计数基线，[no-raw 测试](../../../tests/checks/harness/no-raw-json-parse.test.ts) 扫描工作树；[变更路由](../../../checks/lib/harness/change-scope-route.ts) 对扫描域及规则实现的变更选择该快速测试。[索引扫描器](../../../checks/lib/harness/json-ratchet-index.ts) 在 pre-commit 读取 index blob，以相同基线检查暂存源码，同时要求策略文件实际执行字节与其索引 blob 相同；比较不经过 clean filter。路径收集采用 [change-scope-route.ts](../../../checks/lib/harness/change-scope-route.ts) 中的 `PRE_COMMIT_DIFF_ARGS`/`parseStagedPaths`（NUL 分隔、禁 rename 折叠；原独立 micro-file 已于 Round 3 Wave B2a-2 并入），使移动的源和目标都可进入路由。
3. **运行锁变更同门串行且残留门不自动回收**：[run-lock.ts](../../../checks/lib/harness/run-lock.ts) 为主锁获取与释放共用接管门；门被占用时不删除，由诊断提示先确认相关进程结束，再仅清理残留门。门属主缺失、不可读或不匹配时保留现场并报错；锁路径 `lstat` 非 `ENOENT` 错误、读取 owner 或探测进程的非预期 I/O 失败均显式报告，不将其当成不存在或进程已死。`reclaimStale: false` 供需要保留陌生残留的调用方拒绝自动接管，诊断要求确认相关进程结束后离线清理主锁。调用侧报告释放失败；client-load 与 release 的早退/收尾状态汇合经真实入口注入 EIO 验证：均 exit 1、未报 ALL PASS，未释放的主锁留作人工恢复。该决定局部取代 [SBTM 收口 Note](../bug-fix/2026-12-03-exploratory-sbte-class-hardening.md) 中对旧接管锁的表述，不声称所有竞态已被穷尽。
4. **审核策略取自同一被审对象**：[run-accept](../../../checks/run-gates/run-accept.ts) 不再由父进程另读 `gates` 授权豁免；[protocol-audit](../../../checks/run-gates/protocol-audit.ts) 的机器模式只带无写入、强制且完整审计通过的协议对象。父进程解析失败或不合法时回退全量审查，旧档的无协议预检不当作强制审核通过。有效旧档的豁免仍按既有策略处理，不因此声称获审批或实际审查。代码不证明旧回执服务器时钟或跨文件的原子快照。
5. **快照回放取独占运行根，确认进程组静默后释放锁**：[snapshot-replay.entry.ts](../../../checks/smoke/snapshot-replay.entry.ts) 使用 `reclaimStale: false` 的运行锁；每次运行新建 `runtime/smoke-workspace/snapshot-replay-run-*`，放入 DSH_HOME、回放 patch 与每个场景的 cwd，不再清理固定的共享目录。[process-group.ts](../../../checks/lib/harness/process-group.ts) 对 detached 子进程组发 SIGTERM，宽限后 SIGKILL，并用组探针确认 ESRCH 才返回成功；纯进程树归属判断也住在这里，供 spec 直引。[process-tree.ts](../../../checks/lib/harness/process-tree.ts) 读取当前进程父子表，确认 listener 属于本场子进程树；ps 不可用时返回未知。[replay-lifecycle.ts](../../../checks/lib/harness/replay-lifecycle.ts) 让主循环与信号处理器共用串行所有权：中断或清理未确认后拒绝新场景和新 child，只释放被停的那个句柄。[web-harness.ts](../../../checks/lib/shared/web-harness.ts) 的 `onSpawn` 回调让启动失败也留下可回收的子进程句柄；`onFailure` 在横幅失败后、本件 SIGTERM 之前让调用方在进程树仍完整时认领端口。入口在每次 boot 尝试开始时写入当前端口；只有 banner 成功，或收割前确认该口 listener 属于本场子进程树，才按该口收割。EADDRINUSE 且未持有时不收割碰撞口。正常收尾及 SIGTERM/SIGINT 都先等待组停止并确认端口无残留，才释放锁；清理不能确认时保留锁和现场，并停止后续场景。回放侧车同步到当前真实工具面：非 Lead 角色不再继承 `present`，`scout` 的 subagent 可选角色去掉越权的 `critic`；由真实回放刷新并逐项审阅。
6. **模型行为与确定性证据分开**：Critic 评测仅有设计，未建立保留集、未运行真模型；静态装配、回放或 keyless 通过不证明模型裁决质量。

## Alternatives considered

- 不把 `checks/lib/shared` 整目录机械加入裸 JSON 禁令：其中既有不同语义的读者；本次未逐一核对兼容合同。按文件计数基线也无法阻止同文件等数替换，不能宣称棘轮覆盖所有权威 JSON。
- 不以自动删除陈旧接管门恢复活性：观察属主后删除有竞争窗口；残留时改为显式诊断和离线核实，代价是进程异常后可能需要人工恢复。
- 不把整套子进程变异纳入提交钩子，也不重做手写守卫账：保留 [提交期质量 Note](./2026-12-21-quality-at-commit-deep-seams.md) 及 [守卫账本否决](../../rejected/process/2026-12-09-guard-ledger-mechanism-key.md) 的成本与可验证性边界。

## Consequences

- 共享解析器的结构变体与真实消费者一起验证，但已知样本通过不代表任意嵌套与方言均正确。
- 索引棘轮直接检查暂存 blob，工作树测试仍会另行检查工作树：暂存内容干净但工作树有违规时可能假红。基线豁免、扫描域外入口、同文件等数替换、工作树 hook 被修改或 `--no-verify` 跳过仍是边界；隔离扫描器测试不证明完整 hook 链。
- 异常退出可能留下接管门；核实无人操作后只删除该门，不能把提示理解为可删除主锁。未传 `reclaimStale: false` 的既有调用仍按 PID 自动接管死属主锁；snapshot 则不自动回收残留主锁，必须确认相关进程结束并离线清理。保留现场会让下一次运行因锁被拒，直到人工恢复。
- 快照回放的进程组回收与独占目录在 POSIX 实测；Windows、子进程自行 setsid/改换进程组、父进程被 SIGKILL 后的自动恢复未承诺。回放场次失败或中断时保留 `snapshot-replay-run-*` 证据目录，运行锁另按结果释放或按未确认原因保留；不把成功清理当作所有未知故障路径已证。
- 入口状态机的中断与清理失败短路在隔离切片与进程内状态机上验证；这不代替真实多场景回放中的浏览器或模型行为。
- 审批 `acceptedAt` 仍来自可编辑回执，不提供权威签发。协议机器结果引用的是审计看到的对象，不是全部文件快照；不能据同对象消费推出整个 bundle 验证与写盘期间内容不变。旧场真实性无法由可伪造 JSON 独立证明；为兼容保留其豁免（需要可信见证或迁移方案才能改变），不视为已获审批。
- 模型效果与远端 branch protection 不在本次已证范围。真实回放、浏览器与干净室安装已实测，但未通过真实 CI 运行来证明这些检查会成为 required gate。

## Verification

- 旧代码执行 `node_modules/.bin/vitest run --project spec tests/contracts/markdown-mask-conformance.spec.ts`：exit 1，payload 遮罩、闭合态与 terminal readiness 三项失败；修复后定向 parser 34 项通过。嵌套矩阵 120 组、独立 mdast 比较 108 和 336 组均零 mismatch；336 组对 HEAD 零新增回归。这只是所选样本的比较。
- JSON 棘轮：分别在旧、新扫描域中的 `checks/run-gates` 临时注入一个裸 `JSON.parse`，各 exit 1 且报 `1 > baseline 0`；恢复后为绿。该反证不覆盖域外和同文件等数替换。
- `node checks/smoke/json-ratchet-index.e2e.ts` 在隔离 Git 仓的备用 index 上验证暂存坏/工作树好报红、暂存好/工作树坏不因 index 误报、策略字节不一致及 clean-filter 负控、删除、伪 owner 和冲突项；最新隔离 smoke 通过。该测试直接执行扫描器，不执行完整 hook。
- 锁变更后 `node checks/smoke/run-lock.e2e.ts`：3 个 PASS，覆盖活持有者与竞争者、owner 写入故障及受控释放窗口。
- [snapshot 终态切片](../../../checks/smoke/snapshot-release-verdict.e2e.ts) 对真实入口隔离副本的正常、释放失败、已有失败、未跑四态检查通过；恢复旧 exit-handler 释放作为负控时触发断言红。另有已有失败与后续恢复失败的优先级两态通过。场景回放循环被跳过或插入控制分支，仅证入口终态/优先级，不作真实回放、浏览器或进程组生命周期证据。
- 隔离历史交错 `node runtime/race-second-probe.mjs`：旧代码中 A 发布门后 B 删除该门，父进程读取时报 ENOENT；当前代码对相同陈旧门的两个进程均返回 false，原 token 保留。该观察只证明这个中间态，不证明旧代码实际出现双临界区。
- 定向复核运行 `vitest run tests/run/harness/run-lock.spec.ts tests/checks/harness/no-raw-json-parse.test.ts tests/checks/harness/change-scope-route.test.ts`：3 个文件、47 项通过；后续又增加锁故障路径覆盖。
- owner 读取 EISDIR / 进程探测 EIO 的目标断言在修复前因缺少预期异常而红，修复后锁定向测试 20 项通过。
- 接管门 owner 被替换或缺失，以及锁路径 `lstat` 返回 EIO，均以实际注入验证红绿；锁定向测试 25 项通过（含本批新增的进程组与不接管残留测试）。
- 快照生命周期：`node checks/smoke/snapshot-lifecycle.e2e.ts` 用真实 detached 子进程和忽略 SIGTERM 的后代验证升级 SIGKILL、等待整组消失（exit 0）。`snapshot-release-verdict.e2e.ts` 的四态与 `--check-priority` 两态仍通过。
- 入口停场：`vitest run --project spec tests/run/harness/replay-lifecycle.spec.ts` 在把 `canStartScene` 改成恒真后 3 项失败，还原后 6 项通过。`node checks/smoke/snapshot-replay-halt.e2e.ts --negative-continue-after-halt` 在去掉短路后 cleanup-fail 仍启动 5 场并断言红；还原后 cleanup-fail 与 SIGTERM 均只 boot 1 场，清理失败保留锁，SIGTERM exit 143，假子进程已死且锁已释放。入口在每次 boot 尝试开始时写入当前端口；只有 banner 成功，或收割前确认该口 listener 属于本场子进程树，才按该口收割。EADDRINUSE 且未持有时不收割碰撞口。
- `DSH_HOME=<隔离 prepared home> node checks/smoke/snapshot-replay.entry.ts --read-only --layers a,b --face research-face`：五个角色场景 A/B 全绿；`--layers a,c`：声明的真实 Chromium 渲染场景（scout C0–C5）全绿。两份 run 均正常释放锁并删除本次 run 目录。首次用隔离 home 准备 profile 失败已按 `boot-run.sh --prepare-profile` 的指引重建；随后以真值刷新工具侧车后重跑通过。
- stale lock 集成对照：在 snapshot 锁目录放死属主 `owner.json`，入口 exit 2、报“运行锁残留且属主无法确认”，锁与属主原样保留；只删除本次合成锁。`run-lock.e2e.ts` 三个 PASS，覆盖活属主、owner 写入 EIO 和受控释放交错。
- 真实 `client-load.entry.ts --seed tests/fixtures/client-load-home --port 3109`：ALL PASS（真 Chromium，全量断言）；在同一命令注入锁目录 `rmSync` EIO：exit 1，stderr 报“运行锁释放异常”，未打印 ALL PASS，失败后只清理本次合成锁。真实 `release.entry.ts`：ALL PASS（干净室安装、preset.e2e、卸载和端口释放）；同法注入锁释放 EIO：exit 1、FAILURE，失败锁保留后按属主核实清理。
- 快照运行注入：在正常回放中途向入口发 SIGTERM，入口打印收到信号、保留现场并以失败退出；没有新增 listener，运行锁已释放。
- 较早节点 `pnpm typecheck`：exit 0；`source tools/env.sh && pnpm test`：exit 0，420 个文件、3544 项通过（128.38 秒）；`pnpm verify` 亦通过。该节点尚无后续索引扫描器、snapshot 和 Markdown 增量，以下列收尾节点为最新证据。
- 收尾工作树 `source tools/env.sh && pnpm verify && pnpm test`：exit 0，420 个文件、3557 项通过。`pnpm typecheck`、`pnpm lint`、`pnpm release:check`、`pnpm dup` 与 `git diff --check` 通过。独立只读复核在较早节点复跑相应已有测试；收尾命令复验 run-accept、run-lock、json-ratchet-index、snapshot 终态与优先级均通过。这些是真回放、真浏览器和干净室测试的本地证据，不是远端 CI 运行。
- 生命周期 blocker 收尾：`pnpm test` 421 个文件、3563 项通过；隔离 home 上 research-face A/B 与 A/C 真回放 ALL PASS。两名独立只读复核均未报 blocker。
- 端口认领与进程树拆分后：`source tools/env.sh && pnpm verify && pnpm test` 通过，421 个文件、3564 项。`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm release:check` 与 `git diff --check` 通过。本变更触及的 TypeScript 文件在 `oxlint --type-aware` 下无诊断；全仓 `pnpm lint:type-aware` 仍有 42 条历史诊断，均不在本次改动文件上。`vitest run --project spec tests/run/harness/replay-lifecycle.spec.ts tests/run/harness/run-lock.spec.ts` 为 32 项通过。`node checks/smoke/snapshot-lifecycle.e2e.ts` 与 `node checks/smoke/snapshot-replay-halt.e2e.ts` 正例通过；cleanup-fail 只 boot 1 场并保留锁，SIGTERM 只 boot 1 场且 exit 143。`--negative-continue-after-halt` 仍以 cleanup-fail 启动 5 场报红。`DSH_HOME=<隔离 prepared home> node checks/smoke/snapshot-replay.entry.ts --read-only --layers a,b --face research-face` 与 `--layers a,c` 均 ALL PASS；两次运行都释放锁并删除本次 run 目录。未跑付费模型。
- 收尾前的一次全量因测试探针意外写入包产物自链接失败；只清理该自制链接后定向 MCP 17 项通过，重新全量也通过。此探针错误不计为修复，不修改或清理其他并发工作。

## Related

- [测试合同](../../../docs/testing.md) · [缺陷预防 issue](../../../_backlog/_archived/settled_issues/2026-12-23-agentic-defect-prevention.md)
- [快照运行触发条件](../../../_backlog/triggers.md) · [预防链研究题](../../../_backlog/_archived/research/agentic-bug-prevention/README.md)
- [SBTM 收口 Note](../bug-fix/2026-12-03-exploratory-sbte-class-hardening.md) · [预防性质量试点](../process/2026-11-20-preventive-quality-pilot.md)
