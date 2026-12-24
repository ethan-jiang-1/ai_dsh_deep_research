---
status: 已结
opened: 2026-12-23
---

# 推敲：让缺陷预防链在真实变更中生效

> 立卡：2026-12-23 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [缺陷预防链边界与验证 Note](../../../notes/implemented/testing/2026-12-23-defect-prevention-boundaries.md)（业务验收 owner：用户）

**问题与期望结果：** 多轮 bug hunt 在已有大量测试、门禁和预防资产后仍发现相邻变体与验收缺口。要减少未来逃逸，不能只追加原则或统计抓到的卡数；应让重要不变量从真实入口、独立判据、验证执行直至交付结论形成可证实的链，并把经反例证明有效的改进落入现有产品、测试或开发流程 owner。

**当前情况：** [研究题](../research/agentic-bug-prevention/README.md) 已对照外部材料、仓内历史与现有控制；其[综合研究](../research/agentic-bug-prevention/2026-12-23-synthesis.md)给出严格 JSON 入口范围、并发锁验收和 Markdown 共享解析器的具体例子。研究尚未独立复跑历史红绿、实际并发和远端 CI；不把这些线索当成新缺陷或总体因果结论。

**剩余边界：** 旧回执的可信时间仍需可信见证，真实 Critic 行为只有可执行评测设计（未授权付费模型调用），Windows 未验证。它们不冒充已解决，也不再靠同类样本累计或隐式推广到其他入口。

**下一步：** 已交付，验收证据和残余边界见 [边界 Note](../../../notes/implemented/testing/2026-12-23-defect-prevention-boundaries.md)。新的快照生命周期变更由[快照运行触发条件](../../triggers.md)约束。

**完成结论（2026-12-24）：** 三试点已形成可复查证据，有效改动进入既有 owner；快照生命周期补齐后经真回放和真浏览器验证；多种子代理审查后未留已证阻断项。不承诺从此没有 bug，也不声称未做的付费模型行为评测已通过。

## 范围与依赖

- **目标范围**：确定性边界与生命周期、测试和门禁自身、实际执行路由、修复证据与开发 agent 的前置对抗；模型判断另行取证，不以 keyless 或快照代替真模型表现。
- **本卡首批试点**：① 权威 JSON 多入口与静态守卫覆盖，参照 `BUG-1148`；② run-lock 所有权与并发验收，参照 `BUG-1150`；③ Markdown 围栏解析及邻近变体，参照 `BUG-1136/1137`。这些是不同失效机制，不预设它们都需要同一种修法。
- **依赖关系**：历史与当前基线 → 冻结不变量/真实入口/变体与独立 oracle → 复现旧错及检查当前控制 → 按结果选择结构、测试或执行路由改动 → 独立反证和负面回归 → 同已有 owner 落地并复核交付。某一试点无发现或无法重现也须如实结论，不强造修复。
- **不在首批范围**：全仓无差别重构、按卡逐一补测试、新增统一手写台账、把全部慢变异推入提交门禁、未经授权使用付费模型或修改远端分支保护；历史卡问题有独立覆盖或无法证实时不先宣称漏修。

## 已知与未决

- **历史 ADR 与否决边界核对**：[测试合同](../../../docs/testing.md) 已有失败类、最低可见层、类级负控与旧性质继承；[开发环](../../../docs/guides/dev-loop.md) 已要求高风险改动前独立探索。[预防性质量试点 Note](../../../notes/implemented/process/2026-11-20-preventive-quality-pilot.md) 已要求核对真实入口及实际执行证据，且其准入实验因泄漏等原因不能证明有效。[提交期质量 Note](../../../notes/implemented/testing/2026-12-21-quality-at-commit-deep-seams.md) 已落共享操作、静态防绕和变形 oracle，并否决提交期子进程变异与 import 图白名单；[守卫账本否决](../../../notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md) 不允许将账本缺项等同于缺少类级守卫。本卡先挑战其实际边界，不以新增账本或重复规则替代证据。
- **现有发现的边界**：`BUG-1148` 所列回归直接证明重复键，并不能单凭它证明同卡全部症状；`BUG-1150` 列举测试不能证明多进程互斥，但其他覆盖未全面核实。研究观察来自静态抽查，不是本卡试点结果。
- **原则与假设分离**：结构应优先考虑，但共享 helper 不保证自身正确；复发触发前提复核，不强制一律重构；外部输入及并发边界仍可需要运行时校验。模型错误与执行器约束可能同时存在。

### 2026-12-23 续查：具体试点边界

本仓基线提交短号 `08ff2965`（完整身份可用 `git rev-parse 08ff2965` 恢复）；本节为开工时前置核对，下述“尚未”均指收束前该时点；增补证据见后文。记录完整本仓提交时，当时 `pin-agreement` 将其误作 vendor pin 并报红；此处保留短号，不以此推断门禁其他覆盖范围。

- **JSON / 兼容合同**：[protocol-core 测试](../../../tests/run/gates/protocol-core.spec.ts) 已覆盖契约同日早交付豁免、无效时间及 schema 优先。[protocol-audit 入口](../../../checks/run-gates/protocol-audit.ts) 在开工时只从读到的 JSON 提取非空 `acceptedAt`，不在此处校验回执 schema 或独立时间；schema 存在时 [判据核](../../../checks/lib/gates/protocol-audit-core.ts) 优先要求审计。伪造早时间如何与无 schema 旧场兼容及可信边界相容仍需实验和合同判断；不能直接删除已有早场豁免，也不能宣称整条 run-accept 必定被绕过。评估仅保留证据，未贸然收紧早期档。
- **锁 / 控制范围**：[run-lock 测试](../../../tests/run/harness/run-lock.spec.ts) 已覆盖单进程建锁、外部活属主、活 takeover 和坏 owner 等，不能称为没有行为测试；当时未找到同一陈旧 takeover 的受控交错测试。源码中两个竞争者可能先后对旧 owner 判死、删除后来者的门；这是当时的调度假说，后文区分它和动态观察。不以压力循环无异常证明互斥。
- **Markdown / 已观察差分**：在上述基线上直接调用生产 `maskMarkdownLines`、`extractFencedBlocks` 与仓内 `fromMarkdown`，输入 `> -\t```\n>   payload\n>   ```\n# tail`：mdast 将第 1–3 行归为嵌套 code、第四行归为 heading；生产遮罩返回 `['', '>   payload', '', '# tail']`，围栏抽取返回两个 `closed: false` 块。下面的命令正常结束并打印三者的实际结果。本观察只证明该输入的函数级差分，真实读取方影响和独立负控尚待验证；不能当成三族试点已完成。[现有差分测试](../../../tests/cockpit/lib/shared/markdown-mask-diff.spec.ts) 的 PBT 只核顶层 code/heading，不递归核嵌套 code；另有递归 mdast oracle 的[围栏矩阵](../../../tests/contracts/markdown-mask-conformance.spec.ts)，但此输入不在其组合中，因此不能笼统说此前没有差分或嵌套测试。

```sh
node --input-type=module -e 'import { maskMarkdownLines, extractFencedBlocks } from "./packages/deep-research-pack/src/lib/shared/markdown-mask.ts"; import { fromMarkdown } from "./checks/lib/test-infra/workspace-parsers.ts"; const doc = "> -\t```\n>   payload\n>   ```\n# tail"; process.stdout.write(JSON.stringify({input:doc,mask:maskMarkdownLines(doc),blocks:extractFencedBlocks(doc),ast:fromMarkdown(doc)},null,2)+"\n")'
```

## 方案与取舍

### 本轮试点冻结（2026-12-23）

用户当轮明确授权自主实施本 issue；基线为本仓 `08ff2965`，开工时工作树仅有本研究与 issue 文档，生产代码无未提交改动。排除修改 vendor、远端分支保护和未经单独授权的真模型调用。每条先固定样本与预期、记录红因再修改；进程测试使用独立临时目录，失败保留必要输出，不触碰开发 home。每条预算为一次定向调查与实现批，无法得出可靠判据则记未跑和阻断，不将重复压力当证明。

| ID | 待证伪命题与最低层 | oracle / 场景 | 停止条件与证据落点 |
|---|---|---|---|
| P1 | Markdown 嵌套容器的代码行均被遮罩，纯函数及实际消费者 | 仓内独立 mdast 与人工语法预期；历史例、列表/引用与 tab 邻近变体、普通正文负对照 | 红绿和相邻变体确证或报告方言歧义；原始输出及回归落现有测试和本卡 |
| P2 | 陈旧 takeover 的竞争不能删去后来活属主，真实文件与受控交错 | 两进程或可控调度屏障观察属主、互斥和清理；有活 owner 对照及删除/所有权负控 | 目标交错被观测或无法控制明确未跑；实测输出与所属测试落本卡 |
| P3 | 权威 JSON 与 legacy 豁免不能被畸形输入误导，真实 CLI | 重复键/合法输入及无 schema 旧场回执对照；核对现行兼容合同，审计退出状态和产物 | 完成输入/出口对照，兼容歧义不擅自改合同；命令和结果落本卡 |

**P3 首次执行（2026-12-23）**：独立上下文在隔离临时目录用 Node v24.23.0 驱动 `protocol-audit.ts --no-write` 八个合成 bundle；普通及 Unicode 转义等价重复键均 exit 1 并报 `duplicate JSON key: version`；合法单键 JSON 通过解析后因缺协议字段 exit 1（不算完整合法 bundle 绿例）。无 schema、仅含早期 `acceptedAt` 的回执 exit 0 且报告不适用；晚时间、非法时间、schema 在场及 `--require` 的相应场景均 exit 1 `[no-protocol]`。总耗时 1078ms，临时目录已清理。此结果证明该 CLI 信任单字段影响断代，不证明全链验收绕过，也不能证明真实旧档真实性；完整合法旧场、历史代码和 run-accept 尚未运行。真实性不能由可伪造的 JSON 形状或 mtime 独立证明；保留旧场兼容的可信见证与迁移方案仍需进一步评估。

**执行路由反证（2026-12-23）**：改动前预提交路由对 `checks/lib/gates/protocol-audit-core.ts` 与 `checks/run-gates/protocol-audit.ts` 均未选择现有 `semantic-guardrails`，尽管它的 JSON 棘轮扫描这两个目录。新增定向路由测试后，修复前两条分别以“必须路由 semantic-guardrails”失败（exit 1），补路由后整套 `change-scope-route.test.ts` 21 项通过，真实 `pre-commit-scope.ts --files` 对两路径均列出该测试。此项只修执行路由，**不证明** `checks/lib/shared` 已被扫描，也未证明 rename 跨目录与 index/worktree 不一致时的路由正确性。

**JSON 棘轮边界核对**：`checks/lib/shared` 含交付回执、会话/HITL 见证、旧事件回放和诊断等不同语义，既有棘轮并未扫描；同文件按数量豁免也不能阻止等数替换。对 `parseJsonNoBom` 增加直接裸调用静态规则虽能通过内存替换负控，却与已有重复键/BOM 行为测试重复且不能覆盖间接调用，故未保留该规则。其余权威读者须逐 owner 确认兼容合同和真实入口，当前不宣称全覆盖。

**评测设计**：[Critic 单行为评测方案](../research/agentic-bug-prevention/2026-12-23-critic-eval-design.md) 复用既有探针、隔离保留集与人工标注，列出预算、版本和保密限制；`node_modules/.bin/vitest run --project spec tests/run/probes/judge-calibration.spec.ts` 本轮 6 项通过，只证明纯核自检，不证明模型效果。未建立仓外保留集、未调用真模型，预算与是否强制必须另行批准。

### 落地记录（已交付）

- **P1**：共享 Markdown 结构解析器修复引用/列表的 tab 列宽与退出边界；真实 readiness 消费者与递归 mdast 负控落在 [一致性测试](../../../tests/contracts/markdown-mask-conformance.spec.ts)。原实现目标测试 exit 1，修复后目标测试绿；独立复核的 108 和 648 个有限组合均无差分，不能推断所有输入正确。
- **P2**：主锁获取和释放共用独占门，门残留 fail-closed 并提示确认无进程后只清门；owner 不可读、门所有权不匹配等异常不冒充成功。[真实进程 smoke](../../../checks/smoke/run-lock.e2e.ts) 覆盖活持有者竞争、写门 EIO 和受控递归释放交错，三项 PASS；相关单测覆盖附加故障。历史对照 `node runtime/race-second-probe.mjs`：隔离目录内两进程先判同一旧门失效，A 发布后 B 删除 A 的门（观察 ENOENT），再发布 B 的门；当前实现对照两者均拒绝，原 stale token 保留。这个受控插桩只证明门被删除及当前陈旧门保留，不证明历史两者同时进入临界区。snapshot 隔离终态切片注入 EIO：旧版 exit 1 但误打印 ALL PASS，新版 exit 1 且 FAILURE，无注入为 exit 0 / ALL PASS。其后再补了快照生命周期、真回放、真浏览器和两入口实跑注入，见下。
- **P3 与路由**：JSON 棘轮从重型守卫拆为 [轻量测试](../../../tests/checks/harness/no-raw-json-parse.test.ts)，扫描根和预提交选测同源；目标坏输入在旧、新测试均真红后恢复。Git 采集使用 NUL 与不折叠 rename，隔离仓验证过移动两端与备用 index；[索引扫描器](../../../checks/lib/harness/json-ratchet-index.ts) 直接检验暂存 blob，并对比实际策略文件与索引原始字节，防 clean filter 抹去差异。既有工作树测试仍可能对未暂存改动假红，hook 本身可被绕过；`checks/lib/shared`、同文件等数替换与语义别名仍未受保护。
- **全量证据**：中途 `source tools/env.sh && pnpm test` exit 0，420 文件、3544 测试；该节点 `pnpm typecheck` 与 `pnpm verify` exit 0；真实锁 smoke exit 0。后续索引、Markdown 和协议增量再跑全量，最新见下列记录。独立复核的“未找到已证锁 blocker”不代表所有竞态、快照生命周期或入口故障注入通过；不证明远端 CI、分支保护、真模型质量或未运行的进程交错。

**最终证据（2026-12-24）**：`source tools/env.sh && pnpm verify && pnpm test` exit 0，421 个文件、**3564** 项通过；`pnpm typecheck`、`pnpm lint`、`pnpm release:check`、`pnpm dup` 与 `git diff --check` 亦 exit 0。
真回放 `snapshot-replay.entry.ts --read-only --layers a,b --face research-face` 五个角色场景全绿；`--layers a,c` 的 scout C0–C5 真 Chromium 渲染层全绿；真实 `client-load.entry.ts --seed tests/fixtures/client-load-home --port 3109` 与 `release.entry.ts`（干净室安装、preset.e2e、卸载、端口释放）均 ALL PASS。以上为本地真实命令，不是远端 CI 运行，也未以真模型调用替代。

**快照生命周期（2026-12-24）**：[snapshot-replay.entry.ts](../../../checks/smoke/snapshot-replay.entry.ts) 以 `reclaimStale: false` 取运行锁，不自动接管死属主；每次运行在独占 `snapshot-replay-run-*` 目录放 DSH_HOME、cwd 和 patch，不再清理共享固定目录。[process-group.ts](../../../checks/lib/harness/process-group.ts) 对 detached 子进程组做 SIGTERM → 宽限 → SIGKILL，确认组探针 ESRCH 才返回成功；启动失败路径通过 [web-harness.ts](../../../checks/lib/shared/web-harness.ts) 的 `onSpawn` 收到可回收子进程句柄。[replay-lifecycle.ts](../../../checks/lib/harness/replay-lifecycle.ts) 让主循环与信号处理器共用串行所有权：中断或清理未确认后拒绝新场景，只释放被停句柄。正常收尾和 SIGTERM/SIGINT 先等待组静默并确认端口无残留，才释放锁；清理未确认保留锁与现场并停止后续场景。`snapshot-lifecycle.e2e.ts` 用真实子进程与忽略 SIGTERM 的后代验证组收割；`replay-lifecycle.spec.ts` 与 `snapshot-replay-halt.e2e.ts` 验证中断/清理失败后不再开下一场；stale lock 实跑 exit 2 且原锁保留；运行中 SIGTERM 实测无新增 listener、锁已释放。工具侧车按真回放刷新：非 Lead 移除越权 `present`，scout 的 subagent 枚举移除 `critic`。Windows、自建新进程组的后代和父进程 SIGKILL 后自动恢复不在已证范围。

**持久锁原语试点**：`node runtime/tmp-snapshot-lock-pilot/pilot.mjs` 在自建临时目录对 [start-lock](../../../checks/lib/channel/start-lock.ts) 实跑：持锁进程被 SIGKILL 后，竞争者 exit 2 且 owner 文件保留；其自建子进程退出后离线清理。正常释放后竞争者可获锁；owner 部分写入 EIO 能报告失败，清理也失败时残留锁并拒绝竞争。此试点不启动 snapshot、DSH 或浏览器，不证明进程树静默、信号处理或跨平台；该脚本在 gitignored 运行区，不是常驻回归。

**协议自免对照**：此前同一真实 CLI 夹具中，无协议旧档 exit 0 报不适用，随后 node-gate 显式 `--no-review`、verdict 跳过，伪造 gates 走的正是父进程自行读取路径。修复后原旧档仍可预检，写入 gates 的两个对照不授权自免；强审结果合法时才消费其中同一份对象，对无协议强审、坏 JSON、非法枚举及 exit 2 均不授权。现有真实 CLI smoke 有对应正反控。合法旧档的 `none/off` 豁免仍按原策略处理；旧 `acceptedAt` 的可信时间仍无法由同权限盘面证明，无法以改文件伪装成可信审批。

**入口释放补查**：`client-load` 早退先释放再固定 exit 2 会吞掉释放失败，`release` 的 exit 重试也有同类折码遗漏；修复后以真实入口注入 EIO：两者 exit 1、报告运行锁释放异常且不打印 ALL PASS，未释放的锁保留后按属主确认清理。真实 `client-load` 与 `release` 的正常路径亦全绿。release 的 finally 中锁报告和 home 清理失败可显式报告；不覆盖 Windows 或 exit 重试自身抛错。


1. **建立基线**：记录精确 commit、脏工作树、样本选取规则和排除项；逐试点列出权威行为、输入边界、真实生产入口与现有测试/门禁/CI 路由。不能仅凭 import、测试标题、账本条目或自述证明覆盖闭合。对路径清单给出发现方法和可能遗漏，不宣称穷尽。
2. **冻结反证并独立审阅**：每类至少一个真实历史错例、一个未用于设计既有守卫的邻近变体和一个合法对照；在运行前固定预期及独立来源。旧版本不可取或不能隔离时标 `未跑` 并给原因，不把猜测当红。将对当前产品的观察与对历史守卫的重放分开。
3. **实跑可观测行为**：JSON 验证重复键及正常数据从真实权威入口到裁决；锁用可控交错或多进程观察互斥、释放归属和失败恢复；Markdown 对照约定方言与独立预期检查围栏闭合及后续正文。各按最低真实可见层选现有测试基础设施；保留命令、输入、输出、版本、红因和时长，失败/误报/未跑都入结果。
4. **用证据选择承接**：先查既有实现和守卫能否吸收；比较消除非法状态、统一带所有权操作、类型/静态墙、独立行为回归和真实装配各自收益、绕过面、兼容性与成本。证明实际缺口后才修改对应 owner；新守卫须有目标回归真红→修复绿与合法负对照，必要时再以另一未用于设计的变体验证。若不足以决定，则保留具体待决问题，不靠文档宣告根治。
5. **交付链闭环**：把验收判据逐项映射到具体可重放证据与实际执行时机；区分静态配置、实际 CI 运行、远端保护和未跑。对已证可复用的断口，在现有开发环、语义审查或测试资产中形成有 owner 的改进，评估是否增加执行成本及误报；不得只交复盘和新的提醒。
6. **模型轨道单列**：先设计一个有业务后果的行为（候选为 Critic 证据裁决），冻结任务来源、隔离、模型版本、配对方案、反例和样本预算，区分工具/状态断言与模型判断。真模型调用、预算以及是否阻断合并另行确认；少量试跑只作为探索，不能证明总体效果。

## 判据形状

- **权威事实**：由现行产品合同决定的外部结果、实际磁盘/锁所有权与真实入口返回值；历史基线取对应 Git 对象，不以 bug 卡文字代替运行结果。
- **读取方**：现有单测/真实进程测试、门禁与交付审查；实际 CI 证据须区分仓内 workflow 配置和远端运行状态。
- **坏输入与状态**：重复/非法 JSON 不能误判为合法权威事实；互斥不能让两个持有者同时进入，失败和释放不能破坏他人所有权；未闭合/嵌套围栏按已确认方言处理，合法正文不误吞。合同尚有歧义时先裁决，不自行制造期望。
- **旧形态**：保留兼容及持久化消费方，变更和退役条件在具体方案中列出；无条件删除兼容层不作为本卡前提。
- **反证**：旧错或针对性故障注入与邻近变体分别留原始红因；合法对照防假红；并发以可观察交错证明，源码正则和单进程成功不替代互斥证据。

## 验收标准

| 行为 / 类别 | 验收信号、负对照与证据 owner | 人工判断 |
|---|---|---|
| 三类风险链核验（确定性 / 装配） | 每类冻结基线、不变量、入口、正反样本和独立预期；逐项记录捕获、漏捕、误报或未跑及可复核命令/输出。历史错例不可重放时记原因，不计通过。证据归本研究与相应测试 owner。 | 审查合同歧义与样本适用性。 |
| 预防措施落地（确定性 / 流程） | 对试点中已证实且值得治理的共性断口，至少形成一个由现有 owner 承接的实质变更；目标旧错或注入变异先红后绿，另有邻近反例及合法输入对照；陈述扫描范围、例外、成本与未覆盖。若三类均无可证实缺口，必须以独立复核与原始证据说明，而不能虚造变更。 | 跨公共行为、架构、门禁或验收合同的取舍按仓库流程评审。 |
| 验收与执行不冒充（流程 / 装配） | 抽样判据逐项对应独立可观察结果和执行时机；复核历史两张示例是否已有其他有效证据。已证且值得治理的缺口由现有审查或测试 owner 承接；无此缺口则提交逐项证据与独立复核，不强造改动。未跑、skip 和远端未知分列。 | 决定是否需要变更必需门禁与可接受成本。 |
| 模型行为评测设计（模型） | 交付可执行的单行为评测设计，写清样本来源与保留集、对照、评判、版本、预算、风险和不确定性；不得把 replay 或 L4-lite 绿说成模型质量已证明。未经授权不执行付费调用。 | 用户决定成本、样本风险与是否进入强制车道。 |
| 项目验证与独立审查 | 按实际改动面选用 [开发环](../../../docs/guides/dev-loop.md) 的命令；至少 `pnpm verify` 与 `pnpm test`，新增门禁按其技能证明目标反例先红后绿，跨面交付由独立上下文对抗审查，实报未跑。 | 用户按风险验收。 |

## 关闭条件

试点的必需项未跑不能算试点完成；未跑不等于无发现。若三类均完成且独立复核没有证实需治理的断口，可依据原始结果另行定性为不做或并入既有，按对应状态守卫关闭，不虚造实现。

若发现值得治理的断口，选择 `implemented` 去向时须实质变更、owner、实施验收与必要审查成立后关闭；选择 `proposed` 去向时，按仓库规则在承载决定的 RFC 成立后关闭，由 RFC 继续承担实施及其验收，不把试点结果说成实施完成。此时才可说明哪些具体断口被覆盖，不承诺从此没有 bug 或未经对照验证的逃逸率下降。
