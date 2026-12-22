---
topic: 2026-12-22 classics 第四轮探索 charter 计划
intent: 把 RE-31 / RE-51 两份手册第四轮增量消化成 8 条可证伪 charter，在 MCP V2（0.4.22）全绿 HEAD 上换维找 30+ 张 P0/P1，并冻结预算、去重与停止条件
---

# 第四轮 charter 计划（classics-round4）

## 0. 起点（冻结）

- 代码版本：`da1813df feat(mcp): upgrade MCP V2 enterprise interface, zero-shadow ./domain surface, and 0.4.22 release`。
  `master` 比 `origin/master` 领先 6 个提交（本轮研究的就是这批 MCP V2 新增面）；工作树干净。
- 基线：`node checks/verify/verify.ts` exit 0（全绿）；`vitest run --project mcp` 4 files / 24 tests exit 0。
- 前三轮已修归档：BUG-856–888（33）、BUG-889–909（21）、BUG-910–944（35）；当前活跃 bug 0 张。
- 本轮目标：**≥30 张新 P0/P1**（P2 只当确证且值得记），**只报不修**。
- 预算：keyless 单轮；不改 `vendor/dsh`、不改生产代码、测试与既有卡；PoC 落 `runtime/classics-round4/<hunter>/`
  （gitignored）。收口只新增 `_backlog/bugs/BUG-9xx-*.md`、本题名目录与两个 README 索引。
- 本轮主面 = MCP V2 净增 **5,425 行**：`mcp/src/*`（16 个模块，约 5,171 行）、
  `packages/deep-research-pack/src/domain.ts`（924 行零影子导出）、`review-readiness.ts` 的 `round`/`at`、
  `mcp/tests/unit/*`、`checks/smoke/mcp-contract.entry.ts` 与 5 处 shipped-surface 登记。
  旧面只做回归/双投影对拍，不再做无边界泛扫。

## 1. 仓库自己的测试策略（本轮据此选层，不另造框架）

- `docs/testing.md`：**L0–L4 五面**；**三环**（回归环 / 装配环 / 发现环）；
  **四账**（资产账 / 失败类与守卫账 / 证据账 / 探索账）；
  **五关**（准入 / 变更类 / 必需 / 退役 / 复盘）；**判据形状**=「判据不猜，投影不编」，
  **完成判断四分离**（能加载≠有行为证据≠能安装≠已获交付批准）。
- 失败类 → 最低可见层（C1 fail-open / C2 消费者遗忘 / C3 双份事实 / C4 边界解析 /
  C5 状态竞态 / C6 路径安全 / C7 假绿 / C8 假红 / C11 文档漂移）。
- **E2E 只是发现雷达，不是回归终点**；新守卫须同边界负控（先红后绿），
  「未跑 ≠ 通过」；`vendor/dsh` 只当 oracle 读。
- 上三批 classics 的教训（`classics-batch-retro`）：同一条语义两份实现 / 门禁相信被审对象自述 /
  状态机只测正常出口 / 测试替身代替生产装配 / 身份作用域 key 少一维。
- 本轮新增 V2 的专有证据面：`mcp/`（T0 24 测试）→ `checks/smoke/mcp-contract.entry.ts`（T1–T3）
  → `probes/behavior/mcp-sdk-e2e-probe.ts`（T4 真模型）；`mcp/README.md` 与
  `notes/implemented/architecture/2026-12-22-mcp-v2-...` 是承诺正本。
- **本轮主 oracle 独立化**：MCP 的 5 条投影（`getStatusView` / `getReportView` / `listJobs` /
  MCP Resources / `job.json`）不互相当真，用盘上 canonical 文件 + `domain` 底层函数重算对拍；
  负控 = 修改输入/注入变故，断言必须红。

## 2. 两份手册的第四轮消化（只列本轮真正要用的新招）

### RE-31 动态验证五重武器

| 武器 | 第四轮落点 |
|---|---|
| 变异测试 | 对 V2 新增的 N15–N26 负控与 24 个 T0 测试做「删一条 enum/guard/常量，原测试还绿吗」的**体外** mutation（只在 runtime 拷贝里改，不改树）；专门找「断言只 measure 存在、不 measure 值」的假绿。 |
| 差分 & 蜕变 | 同一盘上事实的多投影逐字段对拍（status ↔ report ↔ list ↔ resource ↔ `job.json`）；分页拼回守恒 / `offset` 单调 / `section` ⊆ 全文；`domain` wrapper 与底层 pack reader 同输入同判；schema 声明 vs 运行时输入（zod 更严/更松）。 |
| PBT | service 状态机交错（`answer` vs `abort`、`wait` 唤醒、队列满载、GC、重启、`dispose`）；幂等指纹的归一化；摘要/大纲/章节提取的幂等与保留性；HITL 决策函数的全称性质。 |
| Fuzzing | 「合法形状、恶意语义」的 MCP 入参（schema 通过但越界：空 `selected`、错 id、重复 id、超范围数字经 JSON 边界）；evidenceId / 路径 / symlink / hardlink；HTTP `Host`/`Origin`/`Content-Length`/chunked；最终输出 schema 对真实 payload 的 AJV 验证。 |
| 特征测试 | 输出快照保真：`research_report` 每个 view 的「必有字段 / 不应泄露字段」；`outline`、banner、`nextOffset`、`returnedChars` 在分页边界上不能丢；错误不对结构化内容发。 |
| 分诊工厂 | 每条候选必须一条可复跑命令 + 观察输出；纯读码猜测不入卡；先与 BUG-856–944 查重（`pnpm backlog:history`）。 |
| Agent 层反博弈 | 以「只读下游 + 不放审批弹窗」的攻击者视角：描述里的承诺 vs 实现、`structuredContent` 与 text content 不一致、`localPaths`/错误文本/`resourceUri` 泄密、`annotations` 误报。 |

### RE-51 测试即数据 / 约束 DSL / 双投影 / 三域

| 主题 | 第四轮落点 |
|---|---|
| 双投影（Printer/Parser） | 同一事实的多个 reader 是否都消费 canonical：readiness（`review/readiness.json` ↔ `readinessDetails` ↔ `report.readiness`）、claims 计数、evidenceCount/gapCount、stage。任一处少算/错算都是候选。 |
| 审批与侧信道 | `localPaths` 只在显式 flag 时出现；`resourceUri` 不代表真实资源？`nextAction` 文案别教坏下游 `read_file`；`partial_unverified` 的 banner 是否跨 `section`/分页/资源都保留。 |
| 三域保护 | 守卫/测试/生产边界；`domain.ts` 是否真的零影子、类型闭包无 `@deepseek-ai/*`；shipped-surface 5 处登记是否齐；`mcp/tests` 是否只是 mocks。 |
| 载体阶梯 | 不造新 DSL。候选的「牵出的失败类」里只给类修建议，不再加测试资产。 |
| 反认知投降 | 不数测试数量；追「删掉守卫会红吗」「真实入口还成立吗」；本轮不毕业守卫（只报不修）。 |

## 3. 本轮 charter（先冻结，再执行）

| ID | 假设（要杀死的命题） | 最低层 | oracle / 变异 | 停止条件 |
|---|---|---|---|---|
| **R4-C1** MCP wire & tool surface | 「5 工具的 input/output schema、annotations、描述、资源已 100% 自洽」 | 真 `McpServer` + in-memory transport（process-in） | `tools/list` + `tools/call` 原始 wire；AJV / `assertSupportedJsonSchema` 对真实 payload；schema 声明 vs Zod 校验；annotations 语义 | ≥1 新缺陷或 30 分钟 |
| **R4-C2** Service 状态机 | 「waitForStatusChange / answer / abort / 队列 / 幂等 / GC / 重启 / dispose 的边界都测过」 | 纯函数 + fake timers / 临时 fs（T0） | 交错序列、晚到事件、suspended→resume 的 stale 字段、`maxQueuedJobs` 计入面、重启后记录、`dispose` 在飞 | ≥1 新缺陷或 30 分钟 |
| **R4-C3** 工件读取与 domain 投影 | 「artifacts.ts 的路径/分页/摘要/大纲/进度/readiness 投影与 canonical 同源且守恒」 | 纯函数 + 临时 bundle | 同事实多投影对拍；`v10/v2`；Summary 中文/围栏/表格；offset 拼接；symlink/hardlink/`..` | ≥1 新缺陷或 30 分钟 |
| **R4-C4** HITL & SDK runner | 「三级 HITL 决策、自动补研、预算/超时、事件过滤、session resume 的边角都稳」 | 纯函数 + FakeRunner + SDK 假服务（不允许真模型） | 决策矩阵全枚举（clarification / hitl1 / hitl2 × mode × readiness × autoReruns）；偏好匹配；`answers[]` 校验；event sessionId 过滤；`delivered` 判定 | ≥1 新缺陷或 30 分钟 |
| **R4-C5** HTTP / stdio / bootstrap / CLI / doctor | 「Host/Origin/Bearer/限流、profile 原子物化、环境清洗、关闭收割、flags/数值边界都封了」 | 纯函数 + 临时 fs + 本机 HTTP（loopback） | 畸形 Host/Origin/没有 Origin；HTTP framing；staging 并发；stamp 失效；`--flag=value`；env 洗白；doctor 的 `--home` 路径 | ≥1 新缺陷或 30 分钟 |
| **R4-C6** V2 门禁 / 负控自身 | 「N15–N26、T0 的 24 个测试与 smoke 的断言会在真回归上红」 | 体外 mutation（runtime 拷贝）+ 读测试 | 逐条删 guard / 改断言常量 / 改 enum 后看原测试；空跑与假绿；测试是否真的走了生产入口 | ≥1 新缺陷或 30 分钟 |
| **R4-C7** `./domain` 导出与 shipped surface | 「新子路径导出零影子、零类型泄露、5 处登记齐、`review-readiness` 的 round/at 改动无回归」 | 纯函数 + `pack.e2e` / `shipped-surface` / d.ts 闭包 | 反向 import 边界；`files`/`exports`/`tsdown`/`tsconfig` 漏一项会怎样；`round`/`at` 解析（非法类型） | ≥1 新缺陷或 30 分钟 |
| **R4-C8** 文档合同 ↔ 实现 & DSH 消费者 | 「mcp/README、AGENTS、Note、Describe/nextAction 的承诺与实现一致；DSH mcp-client + mcp-resources 真挂载可完成全链」 | 读 → 真 `mcp-client`/`mcp-resources` 沙箱（`mcp/sandbox`） | `mcp/README` 每条 bullet 逐条核对；`structuredContent` 走 DSH 的 `ToolRuntime`；`resource_link`；`expandTemplates`；真实 `tools/list` 输出 | ≥1 新缺陷或 30 分钟 |

### 已预判的高价值方向（不占 charter 名额，先打）

1. `mcp/src/sdk-runner.ts` 的 `delivered` 判定与 `reviewNotPassed && deliveredPath !== null` 分支。
2. `waitForStatusChange` 唤醒判据只看 `liveStage`/`hitlLog`，而 `status` 的 stage 由盘面推导——「盘面变了但不醒」。
3. `answer()` 的 `answers[]` 不校验 `id`/覆盖率/选项合法性；「空 answers 项」与多题只答一题。
4. `listJobs` 的 `verified` 与 `getStatusView.verified` 的表达式不同；readiness/claims 两投影。
5. `getReportView` 的 `section` + `offset` + banner 组合；`returnedChars` 与 `content.length`。
6. `artifacts.ts` 的 `extractMarkdownOutline`/`extractMarkdownSection` 的围栏、缩进、`~~~`。
7. `domain.ts` 的 `extractExecutiveSummary` 中文 `## 结论` 正则会因 `\b` 失效（已复现，待建卡）。
8. `bootstrap.ts` 的「原子切换」有一个 destDir 空窗；stamp 的 mtime 粒度。
9. `http-server.ts` 的 `verifyBearerToken` 大小写、GET/HEAD 无体上限、`req.destroy()` 与 413。
10. V2 的 24 个 T0 测试里可能「只断言不报错」而没有值断言（测弱）。

## 4. 分诊与交付

- 每条候选：一条可复跑 PoC 命令 → 输出与预期对照 → 与 BUG-856–944 查重 → 建
  `_backlog/bugs/BUG-<N>-<slug>.md`（`status: 排查中`，`severity: P0|P1|P2`，
  `source: contract|audit|toolchain|e2e`）。
- 授权行写「用户 2026-12-22 直派探索（只报不修）」。
- 收口：回填题名页 `产出的卡` 与 `结论`；更新 `_backlog/research/README.md` 与 `_backlog/bugs/README.md`；
  跑 `pnpm verify` 确认新卡不破门禁。
- 本轮**不改生产代码、不加测试、不修 bug**。
