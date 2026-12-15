# snapshots/ · 场景证据层

本层保存**经过选择、有真实消费者的场景证据**：一次录制（或采集）的完整上下文——会话流、场景声明、期望文件——放在一起，供开发验证与取证复核使用。它不是插件运行组件，不是任务清单，也不是开工前置；研究 run 的交付物住 `research-workspace/`，纯函数夹具住 [`tests/fixtures/`](../tests/fixtures/README.md)，普通运行产物住 `runtime/`。

## 场景声明

场景身份住场景目录的 `snapshot.json`，由 [replay 场景消费者](../checks/lib/harness/replay-scene.ts) 读取并校验，[snapshot-replay.entry](../checks/smoke/snapshot-replay.entry.ts) 是它的执行入口：

| 字段 | 含义 |
|---|---|
| `version` / `sessionFormat` | 声明格式版本与回放的 session 事件版本；`sessionFormat` 钉住现有录制代，故意换代须新 `session.vN.jsonl` + 人审。fixture 正文是**投影态**（见 §归一化不动点），回放器自补稠密 seq |
| `mcp`（可选 bool） | 录制窗口的 profile 是否含 MCP 行。`false` = MCP_PLAYWRIGHT=0 形态（fixture 不得含 `list_mcp_resources`）；缺省/`true` = 按 BUG-019 要求 MCP 组在场 |
| `scenario` / `profile` / `workspace` | 场景名、启动档、回放工作区（仓内相对路径；声明 `workspaceFinal` 的 case 改跑隔离目录，见 §终态世界树） |
| `cases[]` | 逐个角色的 `id`/`preset`/`fixture`，可带 `renderExpected` 渲染金标准（只在录制流确实产生渲染面时声明——空渲染的转录声明它只会得到假红）与 `workspaceFinal: true`（验收含工作区终态时声明；期望树住 `<caseDir>/workspace.expected/`） |
| `cases[].pins` | 请求面 pin 声明（可选）：`system` → `system-prompt.expected.txt`、`tools` → `tool-schemas.expected.json`，路径相对场景目录。声明是「这个面被 pin 了」的唯一入口——日志里有令牌却没声明、或声明了却没令牌被消费，两侧都在加载/还原期 fail-loud |
| `cases[].source` | 录制身份：`codeAnchor`（录制时本仓 HEAD——**被装配进请求的**模型可见输入（比对面五面 + 时钟序列）与该 commit 一致；录制后若改了**未被加载进请求**的文本，B 层基线仍有效，但须在该场 Note 记录，不能默默改锚点）、`vendor`（录制时的 vendor pin）、`recordedAt`、`recording`（`live` = 真模型录制）。前两者须为 40 位 commit 或如实标记 `unknown-historical`（历史缺失不许猜填） |

角色集的事实源 = 盘上 [presets/](../packages/deep-research-pack/presets/)；场景在 `snapshot.json` 声明 `roleFace`（缺省 = 研究四角色，D2；`research-face` 现含 `method-editor`，D37/W1-3）。声明列的 case 集必须与 `roleFace` 精确一致：漏登记、串角色、缺件、路径越界或 symlink 都在加载期 fail-loud，不会静默缩小场景。判据集由 consumer 固定为**已登记的比对面**（persona、全部 `request/header`、工作区指令、skill 目录、运行时上下文、时钟注入序列；**工作区指令**只在用户项目有 `AGENTS.md` 时出现——D40 后产品手册走 runtime context，两侧都缺席的场景跳过该面而非判红），声明不能削减它来凑绿；`system/message` 与 `user/message` 两侧的注入种类只要出现未登记者，回放即报红——新面必须先进比对面再重录基线，不存在静默吸收。

**请求面 pin（2026-11-30 起）：大段模型可见输入住可读 sidecar，日志只留令牌。** `request/header.tools`
存 `"{{tools}}"`、`system/message` 存 `"{{system}}"`（形态对齐 vendor `@deepseek-ai/dsh-session-snapshot`），
全文分别在 `tool-schemas.expected.json`（按 `request/header` 的 `reason` 分键，2 空格缩进）与
`system-prompt.expected.txt`（0.3.0 起一条 `system/message` 可携多 section text 块：每块在 fixture 里换成一个 `{{system}}` 令牌，侧车首块正文后按 `\n<!-- system/message block N -->\n\n` 连接后续块 + 恰一个尾换行；单块仍为正文 + 一个尾换行）——五份 fixture 合计 388 KB 中约三成（115 KB）就是这两块。

- **为什么**：内联时改一个工具描述 = 一整行 20 KB 的 JSONL diff，"刷新后每个 diff 人工过目"这条纪律
  事实上执行不了；抽出去后 diff 落到具体工具/字段，persona 改动也变成逐行 markdown。
- **比对面不减**：B 层先按声明还原全文再逐字比较（还原 = [replay-pins](../checks/lib/shared/replay-pins.ts)），
  工具表仍是"全部 `request/header` 逐字全等 + 顺序保留"，工具退役/新增照旧随重录基线更新。
- **同代机械面**：fixture 与侧车必须互为对方的规范派生（`pinLog(fixture 还原后)` 逐字节等于盘上 fixture，
  侧车逐字节等于其序列化结果），且不许有孤儿侧车——手改行、compact JSON、陈旧侧车、漏声明全部红
  （[replay-pins.spec](../tests/run/harness/replay-pins.spec.ts)）。
- **边界（必须一起读）**：侧车**内容**本身（删一个工具、改一段描述）该守卫抓不到——fixture 里只剩令牌，
  没有第二份原文可比。那一层由 B 层对着真 replay 的实得请求做逐字全等、以及"工具描述改动 → 侧车 diff
  可审"的人审纪律承担。pin 把"改了什么"变得可读，**不**把"谁改的"变得可信。

**归一化不动点（2026-11-30 起，[snapshots-vendor-alignment Note](../notes/implemented/testing/2026-11-30-snapshots-vendor-alignment.md)）：fixture 本身就是稳定形态，比对侧不再擦任何东西。**
规则正本 = vendor `snapshots/AGENTS.md`（`vendor/dsh/snapshots/AGENTS.md`，submodule 内文件不参与本仓链接面）「Committed sessions are normalization
fixed points … Fix fixtures, not normalizers」；实现 = [replay-project](../checks/lib/shared/replay-project.ts)，
**写入侧（录制器 / 迁移器）与比对侧（B 层对 live 日志）共用同一函数**：

- 正文行剥顶层 `seq`/`time` 包络（插一个事件不再让后面所有行重编号；回放器 `parseSessionLog` 接受投影态并自补稠密 seq）；
- header：`id` → `{{session:1}}`、`createdAt` → 0、`cwd` → `{{cwd}}`；
- 易变身份（uuid 片段）→ 首见序**带类型**令牌 `{{session:N}}`/`{{message:N}}`/`{{id:N}}`（同值同令牌，保关系）；
  非 uuid 形的 `call_…` 不令牌化（回放器原样回放，C 层按它锚定）；`replayState.blocks[].signature` 一类
  captured-source 字段原样保留（vendor：「Never redact arbitrary text merely because it resembles an identifier」）；
- 位置根 → **精确串**替换为带类型令牌：`{{cwd}}`（会话目录）、`{{dsh-home}}`（CI temp home 不在仓根下，故独立于
  `{{repo-root}}`）、`{{repo-root}}`（覆盖 harness checkout）、`{{gui-port}}`（runtime-context「Web GUI URL」句是
  唯一位置端口槽——实录 method-editor 录于 3106、其余录于 3105，迁移器按每份 fixture 自己的录制事实取端口）；
- `time-context` 正文：0.3.0 起 `<system-reminder>` 包裹，墙钟替换为 `{{time}}`、时长替换为 `{{elapsed}}`，保留 turn/step 与「浏览器时区 / 距上一模型可见消息」静态行（旧 `time-context:turn=N;step=M` 形态原样保留；投影幂等）。

守卫 = [replay-project.spec](../tests/run/harness/replay-project.spec.ts)：入库 fixture 必须满足 `project(x) === x`
（迁移前对 5 份全红、迁移后全绿；塞回一个 `seq` 即红）。**此前 B 层的 5 条句式正则因此退役**——它们存在的
原因正是 fixture 里带着易变值；句式一变正则就静默失配。现在句式与其余正文逐字全等：改前缀 / 删行 / 改策略模式照样红
（两侧令牌相同、句式不同即不等），而录制/回放异机、异端口、temp home 都归到同一令牌。

## 证据边界

**C 渲染金标准是场景级，不是每角色一份**：`renderExpected` 只在场景的 lead case 声明、由场景复用；渲染面与角色无绑定，逐角色 C 是重复证据（BUG-291/294 的边界）。

**skill 正文（on-demand 加载的 SKILL.md）不在 B 的比对面**：B 比的是 skill-catalog（名称/描述/路径）。正文金标准 = 随包 presets + `.agents/skills`（[tests/fixtures/skill-golden/manifest.json](../tests/fixtures/skill-golden/manifest.json)（每份 SKILL.md 的 sha256；消费 = [skill-golden.test.ts](../tests/checks/shared/skill-golden.test.ts)，重录 = `node tools/record/record-skill-golden.ts`）。改正文必须显式重录并把 diff 带进评审。

固定模型流的回放证明四层：**A 回放通路**（零真模型、哨兵落进 assistant 文本、`turn/end completed`）、**A·spine 回环脊柱**（事件类型序 + `tool/call` name+callId + `turn/end` reason 与录制逐位一致——掉了调用、`step/end` 缺席、换 reason、多一次注入都红；vendor「录制会话既是输入也是输出」的结构半边，剔除回放 patch 刻意静音的 title LLM 三类簿记）、**B 组装请求**（persona / header 全序列 / 四处注入逐字）、**A·world 终态世界树**（声明 `workspaceFinal` 的 case）。它**不**向模型发请求，因此**不**证明真实模型会遵守新写的 persona 或 skill，也推不出未录制行为；工具结果正文不逐字比（A 层离线，`web_fetch` 实得 ≠ 录制）。真实模型行为由独立真模型档证据承担（[密钥与档位](../AGENTS.md)）。

`ui.expected.md` 一类的期望文件只有在**独立编写**且被判据实际消费时才是 oracle；从回放渲染直接重写只是刷新金标准，必须人审，并且只许重写、不许放宽比对或加归一化凑绿。

## CI 车道

A/B 层（A 回放通路 + A·spine 脊柱 + 声明了 `workspaceFinal` 的 A·world + B 组装请求 diff）进 CI job `snapshot-replay`：fresh temp home → `boot-run --prepare-profile`
装当前 pack + 团队层 → `snapshot-replay.entry --read-only --layers a,b`。位置身份已令牌化（§归一化不动点），录制在 dev home、回放在 CI temp home 归到同一令牌。C 渲染层不在 CI（需 Chromium，
且对侧栏同名会话敏感），仍是本地/里程碑档。

## 维护

- **persona / 工具 schema 有意变更 → `--refresh-sidecars --why <载体>`（keyless，[snapshots-vendor-alignment Note](../notes/implemented/testing/2026-11-30-snapshots-vendor-alignment.md)）**：重放已提交脚本后，
  只从 live 组装出的请求回写两份侧车，fixture 正文（assistant 文本、`tool/call` 脚本）与录制身份**不动**——回放本来就
  观察不到模型行为，为改 persona 花 Key 重录只会让哨兵 / 脊柱 / C 随机漂移。该跑次 `B·persona`/`B·headers` 红是**预期信号**
  （exit 1 照报），`refresh 侧车已回写` 行说明已写；人审 `git diff`（persona 逐行 / 工具表逐字段）后提交，再无 flag 跑一次应全绿。
  守卫：回写后 `restore→pin` 必须逐字节等于 fixture——live 请求头的 reason/config 形状变了 = fixture 不再是当前请求的脚本，
  refresh 拒写、只能重录。实录：改 lead persona 一个词 → `B·persona` 红并点名该词 → 侧车 diff 恰一行、fixture 零变化；
- **skill 目录 / 工作区手册 / 新工具调用 → 重录该场景（真模型档）**并更新 `source` 身份：这些面住在 fixture 正文（不是侧车），
  或改变了脚本本身，keyless 刷不出来；比对先红是预期信号；
- 工具 schema 按**全等**比对（`request/header` 逐字；侧车还原后比，见 §请求面 pin），不保留"工具退役后旧场景照跑"的容忍——退役工具必须随 refresh / 重录基线更新，旧容忍已由此严格比对取代；
- 录制器不代写场景声明：新角色或重录后由人登记 case、`pins`、`workspaceFinal` 与录制身份，漏登记即 fail-loud；录制器写 `session.v4.jsonl` 前**先投影**（§归一化不动点；写盘前 `fixedPointViolations` 非空即拒写），**同时**写两份侧车（同一 `pinLog` 正本，故 fixture 与侧车永远同代）；
- **已有 fixture 的投影迁移** = `node tools/record/migrate-replay-fixtures.ts`（keyless；按每份 fixture 自己的录制端口建根表；投影后仍有残留 = 整批拒写）。重跑条件：`replay-project.ts` 新增一条投影规则（新规则 → 固定点守卫红 → 跑它 → 绿）；
- **新鲜度 owner = 本页**：模型可见面或工具行改动后，旧场景按「`snapshot.json` 的 `source` 身份不覆盖当前 pack」判
  stale——persona / 工具表走 refresh、其余重录，或在 `snapshot.json` 写明 `staleWhy` 并挂 `_backlog/triggers.md` 的重议条件；
  `ui.expected` / 侧车 / `workspace.expected` 三类金标准重写都必须带 `why`（`staged-change-pairing` 对账 M/R/D；A = 首份随声明落地）。没有 owner 的旧场景会静默老化为假绿；
- 新分类只在出现持久消费者时建立（探针证据、浏览器视觉证据同此律），不为未来的可能性预建空目录。

## 终态世界树（已实施，[snapshots-vendor-alignment Note](../notes/implemented/testing/2026-11-30-snapshots-vendor-alignment.md)；取代原「设计稿」）

vendor 规则原文（`vendor/dsh/snapshots/AGENTS.md`）："A scenario that mutates the workspace
sets `workspace.final: true` and commits the complete result under `workspace.expected/`; use only the `.empty` marker for
an empty result. Record and refresh do not rewrite this independent oracle. Model prose and tool-result text do not prove
the external effect." 本仓逐字采用，实现 = [replay-workspace](../checks/lib/harness/replay-workspace.ts)：

```
snapshots/replay/<scene>/<case>/
  workspace.expected/    # 冻结的 run 结束世界（独立 oracle；record / --update-expected / --refresh-sidecars 都不写它）
    .empty               # 空终态的唯一合法表示（git 不跟踪空目录；与任何文件并存即红）
  workspace/             # 可选：scenario-local 种子，开跑前复制进隔离 cwd（vendor「Workspace seeds stay scenario-local」）
```

- 声明 `workspaceFinal: true` 的 case 跑在**隔离 cwd** `runtime/smoke-workspace/snapshot-replay/<face>/<case>/workspace`
  （运行锁内确定性路径，开跑前清空）；未声明的 case 仍跑活的 `research-workspace`（它的世界树无法绝对比对也无法入库）。
  cwd 对 B 层透明：两侧都投影成 `{{cwd}}`；
- 比对面 = 文件集合 + 相对路径 + **字节数**（symlink 一律拒绝不跟随）；不把 mtime/owner 当判据；
- 回合落定后快照 cwd 与 `workspace.expected/` 逐项比：缺 / 多 / 内容漂移都红；
- 重写 = 独立命令 `--update-workspace-expected --why <载体>` + 人审（`staged-change-pairing` 对账增 / 改 / 删）；
- **首个消费者 = scout**：探针 prompt 明令「不要写任何文件」，`.empty` 把它变成可审计的负断言（skill / web_search /
  web_fetch 路径与 harness 本身都不得往 cwd 写）。实录：幻影 oracle → `缺 phantom.md——世界已变` 红；还原 → 绿。
- 首个**写 bundle 的**场景（如 lead 立项落 `drt_*/`）出现时，`--update-workspace-expected` 一次生成其期望树并人审即可——机制已在。

## 已知限制与延后工作

- 目前只有 `replay/research-face` 一个场景族；探针与视觉证据的分类尚未建立。
- **角色面已显式化（W1-3）**：consumer 用 `presetRoles()` 作允许集，场景自带 `roleFace`（缺省 = 研究四角色）；新增非研究场景族（方法库 / 视觉面等）必须在 `snapshot.json` 声明 `roleFace`，不再硬编码 `researchRoles()`。
- 场景不进入默认 `pnpm test` 与 pre-commit 链；A（通路 + 脊柱 + 世界树）/ B 由 CI `snapshot-replay` job 驱动，C 与重录 / refresh 由 [开发环的任务型路由表](../docs/guides/dev-loop.md) 驱动。
- **多代保留 / 迁移覆盖未立**：本仓硬钉 `sessionFormat === 4`，单代 fixture；vendor 的 `v2/v3/v4` 并存 + corpus policy（当前代占多数、历史代有界）在本仓无对应物。**触发条件**：首次换 pin 使 `SESSION_FORMAT_VERSION` 升到 5——届时要么全量重录，要么立多代保留（`session.vN.jsonl` 并存、按数值最高选）。
- **2026-11-13 C UI 已复验**：C0 改用 `data-row-key`（`openSessionById`）+ `dismissPreviewNotice` 关首访遮罩后，C0–C5 全 PASS；`ui.expected.md` 由真实 UI 捕获重写（卡片 2 / 活动行 3，含 💬 行）。C 仍不在 CI（需 Chromium）。
- **场景资格三态未立**：场景集发现已是发现式——`snapshots/replay/` 下含 `snapshot.json` 的全部目录都进冒烟（判据核 = [lib/replay-scene.discoverReplayFaces](../checks/lib/harness/replay-scene.ts)；`snapshot-replay.entry --face <name>` 定向单集），新场景集落地即被发现；但 runnable（进冒烟）与证据（只留档不跑）尚无区分。**触发条件**：首个声明"不跑冒烟"的场景集或首个降为永久证据的场景集出现时，立资格三态 + 带判定日期的资格理由 + 声明↔盘面秒级结构门禁（company replay-scene-liveness 形态）——判定日期与 recordedAt 是两件事（录制时刻 ≠ 判据最近全绿时刻），场景数增长后缺它即过期不可见。
- **体积预算未立**：当前总量有界（单场景族、无按次累积来源）。**触发条件**：任何"每轮一份"的累积型证据类别（探针按次留档、轮末拷贝）入库时，立总量 + 唯一无界源分类子预算（company 64/16 MiB 形态）。
