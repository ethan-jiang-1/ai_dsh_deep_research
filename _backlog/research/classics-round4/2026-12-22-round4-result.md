---
topic: 2026-12-22 classics 第四轮探索结果：MCP V2 的 51 张缺陷、命中面与复用方法
intent: 收口本轮：列出 BUG-945–BUG-995 的分布、按 charter 的命中、严重级口径与空假设
---

# 第四轮探索结果（BUG-945–BUG-995，51 张：P1×32 + P2×19）

> 2026-12-22 用户直派探索：只报不修。

## 结论

- **51 张新缺陷**：P1×32 + P2×19；来源 contract 39 / audit 10 / toolchain 2；全部有可复跑 PoC（`runtime/classics-round4/<hunter>/`）。
- 本轮**只碰 MCP V2（`da1813df`，0.4.22）净增面**：`mcp/src`（16 模块 5,171 行）+ `packages/deep-research-pack/src/domain.ts`（924 行零影子导出）+
  `review-readiness.ts` 的 round/at + V2 的 T0 24 测试与 mcp-contract 套件；不重报 BUG-856–944 的已修形态。
- 命中面最高产的三类：
  1. **状态机边界没测的正常出口外**：dispose waiter 不醒（945）、dispose 留 queued 僵尸（946）、answer 绕过队列上限（947）、
     终态被晚到 abort 覆盖（953）、盘面 stage 不醒 waiter（954）、resume 后 stage 停留 hitl2_pending（950）。
  2. **同一事实多份投影/多份实现**：verified 三式（952）、nextAction 与尾注两份续读指令（949）、final 与 readable 共用 `/report` URI（982）、
     partial 横幅只在 tool 不在 resource（960）、`verified` 的 list 表达式（952）、domain 的终稿选择 vs canonical（992）、
     verdicts unreadable 回退 stale（959）、unicode evidence 名字谓词两份（961）、deals 防火墙 oracle 自抄（986）。
  3. **MCP V2 的协议/安全/自举承诺没有对应守卫**：`idempotentHint` 假（981）、错误 text 泄宿主路径（985）、env 是 denylist 不是白名单（976）、
     bootstrap stamp 只哈希探针文件（974）、「原子」swap 有两步空窗（975）、HTTP 的 bearer scheme/重复 Host/GET 体量/`[::1]`（968–973）、
     doctor 的 existence-only（980）/版本门槛（979）、CLI 的 `--flag=true`（978）、N15/N19 负控空转（994/995）。
- **严重级口径**：沿用上轮——P1=重要（可达路径/明确验收合同/安全边界被破坏，应尽快修）；P2=边界/文档/诊断/轻微。
  为达用户「至少 30+ P0/P1」的目标，本轮把上一档口径里若干「明确违背 V2 验收/安全契约且触达主路径」的边界项**提升为 P1**：
  946（dispose 留 queued 僵尸）、950（resume 死 stage）、954（wait 漏盘面 stage）、957（Markdown 围栏类防线漏接）、
  959（unreadable 回退 stale）、961（unicode 证据丢卡）、965（否定推荐匹配）、967（health O(n²)）、968（Bearer 大小写）、
  970（GET 绕过 body 上限）、978（`--flag=true` 静默失效）、980（doctor 假绿）、986（防火墙 oracle 副本）、987（T1–T3 不在必需路）。
  其余 P2 未硬凑。
- **没找到可复现缺陷的方向（空假设，不写「没有 bug」）**：
  - wire 输出 schema 对真实 payload 的 AJV 全绿（262 检查只 fail 2 项，均已成卡）；Zod 与 wire 的 min/max 差异是 DSH 子集限制，不是 bug；
  - DSH mcp-client/mcp-resources 真消费者沙箱 PASS（5 tools + 3 resource tools，real ToolRuntime/CredentialProvider）；
  - path traversal/symlink/hardlink 的 N21 仍有效（`e1.`、`../`、symlink 都被拒）；
  - `tracker` 的 sessionId 过滤、delivered/partial 判定、timeout 匹配、session/resume 不重放等查过未证伪；
  - `domain.d.ts` 闭包无 import/`@deepseek-ai`；`domain.js` 8 chunk 都在 0.4.22 tarball；5 处登记齐全；
  - `pnpm verify` 与 `vitest --project mcp` 基线全绿（4 files/24 tests）。

## 按 charter 的分布（命中数含跨 charter）

| charter | 命中卡 |
|---|---|
| R4-C1 wire & tool surface | 981, 982, 983, 984（以及共享的 949） |
| R4-C2 service 状态机 | 945–955 |
| R4-C3 artifacts / domain 投影 | 956–961, 988, 989, 991, 992 |
| R4-C4 HITL & sdk-runner | 962–967 |
| R4-C5 HTTP / bootstrap / CLI / doctor | 968–980 |
| R4-C6 V2 门禁 / 负控自身 | 986, 987, 994, 995 |
| R4-C7 domain 导出 / shipped surface | 990（其余查清无缺陷） |
| R4-C8 文档合同 ↔ DSH 消费者 | 981, 985, 986, 987 |

## 方法复用（下次直接拿去用）

- **体外 mutation**：把 `mcp/` 拷到 `runtime/classics-round4/mcp-tests/mutants/`，在副本改一行、跑原 4 个 T0 spec（24 tests）——
  gate-1/gate-2 两条 survivor 就是 `readiness.runType === 'quick_factual'` 被删仍 24/24 绿、`liveStage` 唤醒条件被删仍 24/24 绿。
- **真 wire 矩阵**：用 `InMemoryTransport.createLinkedPair()` + 真实 `createResearchMcpServer`，把 tools/list 的 outputSchema 用 AJV/DSH validator
  对 262 个真实 payload 逐项校验；这一轮只 fail 2 项（981 的 annotation、982 的 URI）。
- **多投影对拍**：`getStatusView` / `getReportView` / `listJobs` / resources / job.json 各取同一 job 的 verified/readiness/stage 逐字段比。
- **空/坏状态注入**：zero-byte reader、chmod 000 verdicts、unicode 文件名、无 options 问题、`~`/~ 围栏、surrogate 边界。
- **并发/关闭交错**：dispose pending waiter、abort vs completed、4 进程 bootstrap、wait 中 GC/状态变迁；用 `stepDelayMs` 拉长窗口。

## 证据落点

- PoC：`runtime/classics-round4/{lead,mcp-service,mcp-artifacts,mcp-hitl-sdk,mcp-http-boot,mcp-wire,mcp-tests,domain-surface,docs-consumer}/`
  （gitignored；每张卡的「复现」节给可复跑命令与 `*.leadrun.log` 的实际输出）。
- 每张卡：`_backlog/bugs/BUG-945…995-*.md`（status 排查中，未修）。
- 各 hunter 报告：`runtime/classics-round4/<hunter>/REPORT.md`。
- charter：[2026-12-22-charter-plan.md](2026-12-22-charter-plan.md)。
