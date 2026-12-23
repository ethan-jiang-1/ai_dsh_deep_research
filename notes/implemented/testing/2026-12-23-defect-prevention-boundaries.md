# Agent Note: 缺陷预防链的解析、提交路由与锁边界

Status: implemented

## Problem

既有共享 Markdown 遮罩、严格 JSON 棘轮和锁测试已在场，仍不能仅凭共享入口或测试名称证明所有相邻输入与交错被覆盖。引用中的列表标记遇 tab 时，原遮罩曾与 mdast 对同一嵌套代码块的归属不同；JSON 棘轮的扫描域与预提交路由也曾分离。锁测试中的单进程顺序成功不能证明跨进程竞争及释放时的世界状态。

这次围绕上述可观察边界加强现有资产，而不是另建缺陷分类账或把测试数量当作质量结果。依据和尚未定论的协议回执问题见 [研究题](../../../_backlog/research/agentic-bug-prevention/README.md)；[提交期质量 Note](./2026-12-21-quality-at-commit-deep-seams.md) 的共享原语和定向变异决定仍成立。

## Decision

1. **Markdown 结构按原始列位置处理 tab**：[markdown-mask.ts](../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts) 在识别结构前按实际列展开前缀 tab，保留围栏信息与正文原始内容；[一致性测试](../../../tests/contracts/markdown-mask-conformance.spec.ts) 对照递归 mdast，检查嵌套引用/列表、围栏闭合、正文保留和真实 readiness 消费。矩阵和样本是有限证据，不保证完整 CommonMark 输入空间。
2. **JSON 棘轮和预提交路由共用扫描域**：[json-parse-ratchet.ts](../../../checks/lib/harness/json-parse-ratchet.ts) 拥有既有目录及按文件计数基线，[no-raw 测试](../../../tests/checks/harness/no-raw-json-parse.test.ts) 扫描工作树；[变更路由](../../../checks/lib/harness/change-scope-route.ts) 对扫描域及规则实现的变更选择该快速测试。[索引扫描器](../../../checks/lib/harness/json-ratchet-index.ts) 在 pre-commit 读取 index blob，以相同基线检查暂存源码，同时要求策略文件实际执行字节与其索引 blob 相同；比较不经过 clean filter。路径收集采用 [pre-commit-paths.ts](../../../checks/lib/harness/pre-commit-paths.ts) 的 NUL 分隔、禁 rename 折叠，使移动的源和目标都可进入路由。
3. **运行锁变更同门串行且残留门不自动回收**：[run-lock.ts](../../../checks/lib/harness/run-lock.ts) 为主锁获取与释放共用接管门；门被占用时不删除，由诊断提示先确认相关进程结束，再仅清理残留门。门属主缺失、不可读或不匹配时保留现场并报错；锁路径 `lstat` 非 `ENOENT` 错误、读取 owner 或探测进程的非预期 I/O 失败均显式报告，不将其当成不存在或进程已死。调用侧报告释放失败；新增两入口早退的状态汇合经静态复核、未取得可靠故障注入实跑，不视为全部调用点或浏览器、安装完整验收已通过。该决定局部取代 [SBTM 收口 Note](../bug-fix/2026-12-03-exploratory-sbte-class-hardening.md) 中对旧接管锁的表述，不声称所有竞态已被穷尽。
4. **审核策略取自同一被审对象**：[run-accept](../../../checks/run-gates/run-accept.ts) 不再由父进程另读 `gates` 授权豁免；[protocol-audit](../../../checks/run-gates/protocol-audit.ts) 的机器模式只带无写入、强制且完整审计通过的协议对象。父进程解析失败或不合法时回退全量审查，旧档的无协议预检不当作强制审核通过。有效旧档的豁免仍按既有策略处理，不因此声称获审批或实际审查。代码不证明旧回执服务器时钟或跨文件的原子快照。
5. **模型行为与确定性证据分开**：Critic 评测仅有设计，未建立保留集、未运行真模型；静态装配、回放或 keyless 通过不证明模型裁决质量。

## Alternatives considered

- 不把 `checks/lib/shared` 整目录机械加入裸 JSON 禁令：其中既有不同语义的读者；本次未逐一核对兼容合同。按文件计数基线也无法阻止同文件等数替换，不能宣称棘轮覆盖所有权威 JSON。
- 不以自动删除陈旧接管门恢复活性：观察属主后删除有竞争窗口；残留时改为显式诊断和离线核实，代价是进程异常后可能需要人工恢复。
- 不把整套子进程变异纳入提交钩子，也不重做手写守卫账：保留 [提交期质量 Note](./2026-12-21-quality-at-commit-deep-seams.md) 及 [守卫账本否决](../../rejected/process/2026-12-09-guard-ledger-mechanism-key.md) 的成本与可验证性边界。

## Consequences

- 共享解析器的结构变体与真实消费者一起验证，但已知样本通过不代表任意嵌套与方言均正确。
- 索引棘轮直接检查暂存 blob，工作树测试仍会另行检查工作树：暂存内容干净但工作树有违规时可能假红。基线豁免、扫描域外入口、同文件等数替换、工作树 hook 被修改或 `--no-verify` 跳过仍是边界；隔离扫描器测试不证明完整 hook 链。
- 异常退出可能留下接管门；核实无人操作后只删除该门，不能把提示理解为可删除主锁。主锁 owner 仍依据 PID，死 PID 的自动接管仍在；snapshot 进程组的信号处理和释放到静默未由本次变更覆盖，不能据此宣称消除了 PID 复用或所有外部文件系统竞态。
- 审批 `acceptedAt` 仍来自可编辑回执，不提供权威签发。协议机器结果引用的是审计看到的对象，不是全部文件快照；不能据同对象消费推出整个 bundle 验证与写盘期间内容不变。独立 `start-lock` 原语未接通 snapshot，不把一次父崩溃后的残留锁看作已恢复。
- `acceptedAt` 旧场兼容与可信见证、模型效果和远端 branch protection 不在本次已证范围。snapshot 释放故障使用隔离真实入口终态切片，跳过了实际回放与浏览器，不证明完整回放成功。

## Verification

- 旧代码执行 `node_modules/.bin/vitest run --project spec tests/contracts/markdown-mask-conformance.spec.ts`：exit 1，payload 遮罩、闭合态与 terminal readiness 三项失败；修复后定向 parser 34 项通过。嵌套矩阵 120 组、独立 mdast 比较 108 和 336 组均零 mismatch；336 组对 HEAD 零新增回归。这只是所选样本的比较。
- JSON 棘轮：分别在旧、新扫描域中的 `checks/run-gates` 临时注入一个裸 `JSON.parse`，各 exit 1 且报 `1 > baseline 0`；恢复后为绿。该反证不覆盖域外和同文件等数替换。
- `node checks/smoke/json-ratchet-index.e2e.ts` 在隔离 Git 仓的备用 index 上验证暂存坏/工作树好报红、暂存好/工作树坏不因 index 误报、策略字节不一致及 clean-filter 负控、删除、伪 owner 和冲突项；最新隔离 smoke 通过。该测试直接执行扫描器，不执行完整 hook。
- 锁变更后 `node checks/smoke/run-lock.e2e.ts`：3 个 PASS，覆盖活持有者与竞争者、owner 写入故障及受控释放窗口。
- [snapshot 终态切片](../../../checks/smoke/snapshot-release-verdict.e2e.ts) 对真实入口隔离副本的正常、释放失败、已有失败、未跑四态检查通过；恢复旧 exit-handler 释放作为负控时触发断言红。另有已有失败与后续恢复失败的优先级两态通过。场景回放循环被跳过或插入控制分支，仅证入口终态/优先级，不作真实回放、浏览器或进程组生命周期证据。
- 隔离历史交错 `node runtime/race-second-probe.mjs`：旧代码中 A 发布门后 B 删除该门，父进程读取时报 ENOENT；当前代码对相同陈旧门的两个进程均返回 false，原 token 保留。该观察只证明这个中间态，不证明旧代码实际出现双临界区。
- 定向复核运行 `vitest run tests/run/harness/run-lock.spec.ts tests/checks/harness/no-raw-json-parse.test.ts tests/checks/harness/change-scope-route.test.ts`：3 个文件、47 项通过；后续又增加锁故障路径覆盖。
- owner 读取 EISDIR / 进程探测 EIO 的目标断言在修复前因缺少预期异常而红，修复后锁定向测试 20 项通过。
- 接管门 owner 被替换或缺失，以及锁路径 `lstat` 返回 EIO，均以实际注入验证红绿；最新锁定向测试 22 项通过。
- 较早节点 `pnpm typecheck`：exit 0；`source tools/env.sh && pnpm test`：exit 0，420 个文件、3544 项通过（128.38 秒）；`pnpm verify` 亦通过。该节点尚无后续索引扫描器、snapshot 和 Markdown 增量，以下列收尾节点为最新证据。
- 收尾工作树 `source tools/env.sh && pnpm verify && pnpm test`：exit 0，420 个文件、3554 项通过。`pnpm typecheck`、`pnpm lint`、`pnpm release:check`、`pnpm dup` 与 `git diff --check` 通过。独立只读复核在较早节点复跑相应已有测试；收尾命令复验 run-accept、run-lock、json-ratchet-index、snapshot 终态与优先级均通过。这只是下列已实跑范围，不能当作真实回放、浏览器或进入远端 CI。
- 收尾前的一次全量因测试探针意外写入包产物自链接失败；只清理该自制链接后定向 MCP 17 项通过，重新全量也通过。此探针错误不计为修复，不修改或清理其他并发工作。

## Related

- [测试合同](../../../docs/testing.md) · [缺陷预防 issue](../../../_backlog/issues/2026-12-23-agentic-defect-prevention.md)
- [仍待验证的快照运行触发条件](../../../_backlog/triggers.md) · [预防链研究题](../../../_backlog/research/agentic-bug-prevention/README.md)
- [SBTM 收口 Note](../bug-fix/2026-12-03-exploratory-sbte-class-hardening.md) · [预防性质量试点](../process/2026-11-20-preventive-quality-pilot.md)
