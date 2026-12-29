# Agent Note: 场景证据层对齐 vendor session-snapshot：不动点 / 输入即输出 / 独立世界 oracle

Status: implemented
Archived: 2026-12-30

## Problem

场景证据层此前只对齐了 vendor 五条不变量里的 `{{system}}`/`{{tools}}` pin：fixture 仍带着 `seq`/`time` 包络、随机 uuid 与录制机绝对路径，靠 B 层五条句式正则在比对时擦掉——句式一变正则就静默失配，插一个事件后面所有行都要重编号。A 层只认「哨兵落进 assistant 文本 + `turn/end completed`」，掉了 `tool/call`、`step/end` 缺席、`turn/end` 换 reason 都不会红。世界树一侧则在重新发明 vendor 已有的 `workspace.final: true` + `workspace.expected/`（连名字都一样），`digest`/`files` 与树本身是双份事实会漂。若不对齐这三处，回放证据会持续假绿，且 persona/工具表每变一次就得花 Key 重录。

## Decision

**① fixture 是归一化不动点（vendor：「Fix fixtures, not normalizers」）。**

- 挖掘结论：vendor 的 `snapshots/` 不是「录制文件夹」，是一条 keyless 证据车道——录一次真模型，之后
  `dsh-llm-replay` 把录制流喂给**真实** agent loop 永久回放；录制会话**既是回放输入也是期望输出**。
  它的五条不变量里本仓只对齐了 `{{system}}`/`{{tools}}` pin（当日早些时候）；fixture 仍保留 `seq`/`time`
  包络、随机 uuid、录制机绝对路径，靠 B 层 5 条**句式正则**在比对时擦——那是 vendor 明确否决过的替代方案
  （句式一变正则就静默失配；插一个事件后面所有行重编号）。
- 落地 = [checks/lib/shared/replay-project.ts](../../../checks/lib/shared/replay-project.ts)，**写入侧（录制器 / 迁移器）
  与比对侧（B 层对 live 日志）共用同一函数**：剥正文 `seq`/`time`（回放器 `parseSessionLog` 接受投影态并自补稠密 seq）；
  header `id`→`{{session:1}}`、`createdAt`→0、`cwd`→`{{cwd}}`；uuid 身份首见序**带类型**令牌（同值同令牌）；
  位置根（cwd / DSH_HOME / 仓根 / GUI 端口）→ **精确串**替换为 `{{cwd}}`/`{{dsh-home}}`/`{{repo-root}}`/`{{gui-port}}`；
  `time-context` 正文→`time-context:turn=N;step=M`。投影幂等，守卫 = `project(x) === x`。
- 5 份已有 fixture **keyless 原地迁移**（`tools/record/migrate-replay-fixtures.ts`），不重录；侧车同投影以保
  「fixture ↔ 侧车互为规范派生」。迁移器按**每份 fixture 自己的录制事实**建根表——实录 method-editor 录于 3106、
  其余录于 3105，一个全局端口假设会留下字面端口；守卫因此加「runtime-context GUI 端口槽」检查。
- 边界：`replayState.blocks[].signature`（DeepSeek reasoning 签名，uuid 形）是 captured-source 字段，原样保留；
  工具结果里抓回的页面正文可合法含 `127.0.0.1:3080`（scout 实录），不是位置身份，守卫只查「Web GUI URL」一句槽位。
  5 条句式正则退役后，句式与其余正文仍逐字全等——改前缀 / 删行 / 改策略模式照样红。

**② 录制会话既是输入也是输出（A·spine 回环脊柱）。**

- 本仓 A 层此前只认「哨兵落进 assistant 文本 + `turn/end completed`」——掉了 `tool/call`、`step/end` 缺席、
  `turn/end` 换 reason 都不会红。vendor 的「normalized re-persisted result must equal the fixture」在本仓不可
  逐字做（A 层离线：`web_fetch` 实得 ≠ 录制），故比**结构**：事件类型序 + `tool/call` name+callId + `turn/end` reason。
- 剔除三类由回放 patch **刻意**改写的簿记（禁 title LLM → 少 `session/title-llm-request` / 一次 `session/title`；
  `delivery-accepted` 随 LLM 消费者数走）——它们是 harness 侧簿记，不是 agent loop 的行为。
- 实测 5 角色真实 live 日志对 fixture：脊柱 17/41/17/17/17 逐位一致（lead/scout/analyst/critic/method-editor，不含 header）；
  scout 的 fixture 51 vs live 48 全部事件差正是这三类。

**③ workspace 是独立 oracle（vendor `workspace.final`，取代本仓原「场景世界树设计稿」）。**

- 原设计稿在重新发明 vendor 已有的 `workspace.final: true` + `workspace.expected/` + `.empty`（连名字都一样）。
  逐字采用：case 声明 `workspaceFinal: true` ⟹ 回放跑**隔离 cwd**（位于本次运行的独占 `snapshot-replay-run-*` 根下，按 face/case 分目录，开跑前清空，`<caseDir>/workspace/` 在场则作 scenario-local 种子），回合后对完整树
  （文件集 + 相对路径 + 字节数；symlink 拒绝）与 `workspace.expected/` 逐项比。
- **独立**的含义被机械守住：`--update-expected`（ui 金标准）不碰它；重写只有显式 `--update-workspace-expected --why`，
  `staged-change-pairing` 对增 / 改 / 删都对账 `lastRewrite.why`。
- 首个消费者 = scout（`.empty`）：探针 prompt 明令「不要写任何文件」，现在它是可审计的负断言——skill / web_search /
  web_fetch 路径与 harness 本身都不得往 cwd 写。当前没有任何场景写 bundle；首个写的场景出现时机制已在。

**④ persona / 工具表变更走 keyless `--refresh-sidecars`，不花 Key 重录。**

- 旧纪律「模型可见输入变更 → 重录（真模型档）」对 persona / 工具 schema 是浪费：回放**本来就观察不到模型行为**
  （README 已明言），重录只会让哨兵 / 脊柱 / C 随新模型的随机回复漂移，而真正要换的只是请求面金标准。
  vendor 的 `refresh` 正是为此：重放已提交脚本，只回写期望输出。
- 落地：`--refresh-sidecars --why` 从 live 组装出的请求回写两份侧车；fixture 正文与录制身份**不动**。守卫：回写后
  `restore→pin` 必须逐字节等于 fixture——live 请求头的 reason/config 形状变了 = fixture 不再是当前请求的脚本，
  拒写、只能重录。该跑次 `B·persona` 红是预期信号（exit 1 照报），人审 `git diff` 后提交。
- 边界：skill 目录 / 工作区手册 / 新工具调用住在 fixture **正文**或改变脚本本身，仍须重录。

## Alternatives considered

- **直接 `import` vendor 的 `dsh-session-snapshot`**：它 "imports vitest and is therefore available only inside a vitest run"，
  本仓是 `node:test`，进不来。重写 manifest / pin 那几百行是被迫的；但 `identity.ts` / `normalize.ts` 的**规则**可以移植（MIT）。
- **保留比对侧正则、只补 pin**：正则存在的原因正是 fixture 带着易变值；每加一个位置值（CI temp home、异机 cwd、
  非默认端口）就多一条句式正则，且句式一变即静默失配。
- **全日志逐字相等（vendor 原样）**：需要 scenario-owned HTTP fixture 把 `web_fetch` 结果也录下来本地回放——本仓
  A 层离线闸（`replay-network-offline`）与此冲突，且本仓关心的失效类（掉调用 / 换 reason）脊柱已覆盖。
- **`workspaceFinal: { dir, digest, files }`（原设计稿）**：`digest`/`files` 与树本身是双份事实会漂；vendor 的
  「`final: true` + 约定目录名 + 树即真相」更少一层腐烂。字节级内容比对由 `writeExpectedTree` 的逐字节复制保证同源。
- **把 `workspace.expected` 刷新并进 `--update-expected`**：违反 vendor「record and refresh do not rewrite this
  independent oracle」——一个会顺手改写世界的 bug 会静默变成新基线。独立命令 + 独立 `--why`。
- **在活的 `research-workspace` 上比「前后差异」**：25 个真实 run bundle 既无法绝对比对也无法入库；vendor 的
  绝对树语义只在隔离 cwd + scenario-local 种子下成立。
- **为 ① 预建空 `workspace.expected/`**：仓规「不为未来的可能性预建空目录」；scout 的 `.empty` 是真实负断言，不是占位。
- **令牌化 `call_…` 与 reasoning `signature`**：前者回放器原样回放、C 层按它锚定；后者是 captured-source 字段——vendor 均原样保留。
- ** blanket 扫 `127.0.0.1:\d+` 当残留**：工具结果里抓回的页面正文合法含字面端口（scout 实录 3080）；守卫只查位置槽。
- **refresh 跑次 exit 0（把 B 红吞掉）**：红是驱动 refresh 的信号，吞掉它等于「refresh 不看 diff」——vendor 明令禁止。
  现状：exit 1 照报 + `refresh 侧车已回写` 行说明已写 + 人审 diff + 无 flag 复跑全绿。

## Verification

全部 2026-11-30 本机实跑；`source tools/env.sh` 后。

1. **固定点守卫红先绿**：迁移前 `replay-project.spec` 8 条单元绿、「入库 fixture 全部是投影不动点」红并逐类点名
   （header uuid / createdAt / cwd、每行 seq/time、uuid 身份、time-context 未结构化、位置根）；`migrate-replay-fixtures.mjs`
   迁移 5 份（各缩小 1.5–3 KB）→ 9/9 绿；向 lead 第 2 行塞回 `"seq":0` → 红；还原 → 绿。
2. **迁移器残留拒写实录**：首轮按全局 3105 建根表，回放 `B·runtime-context` 对 method-editor 红
   （expected `3106` / actual `{{gui-port}}`）——旧正则把任意端口都擦掉所以从未暴露。守卫加端口槽检查、迁移器改读
   每份 fixture 的 `Web GUI URL` 句 → 复跑 method-editor `--layers a,b` ALL PASS（EXIT=0）。
3. **vendor 回放器接受投影态**：`snapshot-replay.entry --read-only --layers a,b` 全场景 25/25 PASS
   （5 角色 × A 通路 + B·persona/headers/skill-catalog/runtime-context/time-context/coverage×2/settlements），
   **B 层零正则**。
4. **A·spine**：`replay-request.spec` 49/49；5 角色真实 live 日志脊柱逐位一致（lead 17 回环事件 / scout 41）。
5. **A·world 全链路**：`--update-workspace-expected --why … --scenario scout` → 隔离 cwd 回放后零文件 → `.empty` 生成、
   `lastRewrite` 落盘；`--read-only` 复跑 → `workspace.expected：0 文件逐项一致` 绿；把 oracle 换成 `phantom.md`
   → `缺 phantom.md——世界已变` 红（exit 1）；还原 → 绿。`replay-workspace.spec` 6/6（含 symlink 拒绝 / `.empty` 互斥）。
6. **`--refresh-sidecars` 端到端**：源码 + 安装态镜像同时把 lead persona「语气简短、判断先行；」改为
   「…（REFRESH_PROBE）；」→ `--refresh-sidecars --scenario lead --layers a,b`：A·spine PASS（17 事件）、
   **B·persona FAIL 并点名该词**（预期信号，exit 1）、`refresh 侧车已回写` PASS；侧车 diff **恰第 4 行一处**、
   fixture `diff -q` 逐字节不变、`replay-pins.spec` 7/7（同代守卫在刷新后的侧车上仍绿）；全部还原，`git diff --quiet` 证源码 == 索引。
   （首次只改安装态拷贝被 `profileLayerIssues` 镜像一致性守卫挡在 exit 2——正确行为，记录于此。）
7. **模式判据与配对门禁**：`snapshot-readonly.test` 3/3（三种写模式互斥 / 缺 `--why` 拒 / 可并用）；
   `staged-change-pairing.test` 17/17（`workspace.expected/**` 与两份侧车的 M/R/D 对账、A 放行）。
8. **触及的全部 spec 合跑**：112/112（replay-project / pins / request / scene / workspace / fixtures / snapshot-mode / pairing）。

残余风险与未做：多代保留 / 迁移覆盖未立（硬钉 `sessionFormat === 4`；换 pin 到 v5 时要么全量重录要么立多代——
登记在 snapshots/README §已知限制）；`agent-instructions` 面在有 `AGENTS.md` 的隔离 cwd 下尚未有真实场景；
C 层在隔离 cwd 下的 UI 工作区行按 basename 定位，本轮未带 Chromium 复验。

## Related

出处 = 用户指令「跑到 vendor/dsh 挖掘 snapshots 的意义，把它安排恰当，长远做对」；承接同日的
[快照请求面 pin](../../archived/testing/2026-11-30-snapshot-request-pins.md)（pin 只改 fixture 的**存储形状**，本 Note 把其余全部
易变值也收进同一投影，并补上 vendor 三律里本仓缺的两律）。机制权威 = vendor
`snapshots/AGENTS.md`（`vendor/dsh/snapshots/AGENTS.md`） + `dsh-session-snapshot` README`（`vendor/dsh/packages/test-support/session-snapshot/README.md`）
+ 两份 note（`corpus`（`vendor/dsh/.agents/notes/implemented/testing/2026-08-24-session-log-snapshot-corpus.md`） ·
`envelope projection`（`vendor/dsh/.agents/notes/archived/testing/2026-08-18-session-snapshot-envelope-projection.md`））。
消费侧正本 = [snapshots/README](../../../snapshots/README.md)（§归一化不动点 / §终态世界树 / §维护）· [testing.md](../../../docs/testing.md)。

## Consequences

- **代价 = B 层的开销从五条句式正则换成一套投影与守卫**：剥 `seq`/`time`、header `id`/`createdAt`/`cwd`、uuid 身份令牌与位置根全部收进 `replay-project.mjs`，fixture 一旦不是投影不动点即红，5 份既有 fixture 只能走 `tools/record/migrate-replay-fixtures.ts` 原地迁移、不能手改；换来的是 B 层零正则跑出全场景 25/25 PASS，句式变化不再静默失配，插一个事件不再让后面所有行重编号。
- **代价 = persona/工具表变更仍要一次 keyless refresh 加人审**：`--refresh-sidecars --why` 只回写两份侧车，该跑次 `B·persona` 红要照报 exit 1，用 exit 0 吞掉红就等于「refresh 不看 diff」；换来的是不再花 Key 重录，fixture 正文与录制身份不动，且 `restore→pin` 必须逐字节等于 fixture 才允许回写。
- **代价 = workspace 金标准另立一条命令**：`--update-expected`（ui 金标准）不碰 `workspace.expected/`，重写只走显式 `--update-workspace-expected --why`，`staged-change-pairing` 对增/改/删都对账 `lastRewrite.why`；换来的是世界是独立 oracle，一个会顺手改写世界的 bug 不会静默变成新基线。
- **残留风险**：多代保留/迁移覆盖未立，硬钉 `sessionFormat === 4`，换 pin 到 v5 时要么全量重录要么立多代（登记在 snapshots/README §已知限制）；`agent-instructions` 面在有 `AGENTS.md` 的隔离 cwd 下尚无真实场景；C 层隔离 cwd 的 UI 工作区行按 basename 定位，本轮未带 Chromium 复验。
