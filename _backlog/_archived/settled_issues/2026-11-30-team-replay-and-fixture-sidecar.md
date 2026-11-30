---
status: 已结
opened: 2026-11-30
---

# 推敲：团队协作的 keyless 回放证据，与快照 fixture 的可读 sidecar

> 立卡：2026-11-30 ｜ 状态：已结（2026-11-30）— 结论：Q2「现在做」（请求面 pin 已落地）；Q1「不做」（Team 机制归 vendor 层 + 真 run 并发派发使 first-call 序绑定非确定）。审查：agent — 契约测试负例 + 真回放 A/B/C 实跑 + 独立子代理对抗复核（见 §收口 末条）；可关闭：是 ｜ 类型：Feature ｜ 结论倾向：Q2 现在做 / Q1 不做
> 归档：2026-11-30 ｜ 去向：implemented — [请求面 pin Note](../../../notes/implemented/testing/2026-11-30-snapshot-request-pins.md)；Q1 重议条件 → [triggers](../../triggers.md)
> 由来：[DSH 测试策略 gap 收口](../../../notes/implemented/testing/2026-11-30-dsh-test-strategy-gap-closure.md) 的 R4——那轮把 R0–R3 全部落地后，这两项被判定「需要一次实测对照实验才能定性」，于是留给本卡。实施卡见 [已结卡](2026-11-30-dsh-test-strategy-gap-closure.md)。

**问题与期望结果：** 本仓的协作主通道是 Agent Teams（Lead `spawn_teammate` → 成员执行），但 `pnpm test` 里**没有任何一条 keyless 证据**覆盖这条通路：现有快照 5 份 fixture 全是单智能体单回合（`lead` 的 fixture：1 turn / 1 条 `assistant/message` / 0 次 `tool/call`），wave 只有文本契约（`wave-contract.spec.mjs` 读 markdown 做 regex），真团队行为只在 `team-preflight.e2e`（dev-only、需凭据）。次生的可审性问题：快照 fixture 把工具 schema 全量内联（单份 31–134 KB、`request/header.tools` 是 29 条 schema 的数组），改一个工具描述产生的 JSONL diff 没有人能审——这让「刷新后每个 diff 人工过目」这条纪律事实上执行不了。期望：团队通路有一条 keyless 回放证据；快照 fixture 的模型可见大段输入变成可读 sidecar。

**当前情况（已确定的事实）：**

1. `@deepseek-ai/dsh-llm-replay` 支持 `childFiles`（`session.<ordinal>[.vN].jsonl`）描述父子角色，但 README 明写**按 first-call 序绑定、假定顺序委派**：「a cut that runs sibling subagents concurrently would bind live sessions to recorded scripts non-deterministically」。
2. 同 README 还写着两条硬限制：纯 pre-chunk throw 与 cancel/hang 不能从 durable settlement 重建，需要 `replay.override.json` sidecar。
3. 本仓 `snapshot-replay.entry` 现在只喂单份 `session.v4.jsonl`（`config.file`），未使用 `childFiles`；`snapshots/replay/research-face/snapshot.json` 的 `roleFace` 是 5 个角色 preset，不是"一次 run 里的父子会话"。
4. 快照 sidecar 在 vendor 侧的形态是确定的：`request/header.tools` 存 `{{tools}}` 令牌、`system/message` 存 `{{system}}`，全文分别在 `tool-schemas.expected.json` 与 `system-prompt.expected.md`（`session-snapshot/README`「Pinning request headers and system prompts」）。本仓的录制器 `tools/record/record-role-fixture.mjs` 目前**不做**令牌化。

**未决问题（本卡要回答的两个判断）：**

- **Q1 团队回放用什么键？** 必须先做一次对照实验：跑一场「Lead 派一个成员」的真模型 run，看会话树是「一个 session + 子 session」还是「多个顶层 session」，以及 `llm-replay` 的 first-call 序在 `snapshots/replay` 这种**逐角色独立场景**（每角色一个独立会话、不是一次 run 的父子）下是否还能成立。若并发 fan-out 下绑定非确定，就不能照抄 `childFiles`，要么把场景限定为"顺序委派"（并把这个前提写成判据面的一部分），要么改用可判定的键（会话 id / preset 名）并接受 vendor 侧的等价改造。
- **Q2 sidecar 动了谁？** 令牌化改的是录制器的写入形状 + B 层的比较方式（现在 B 层逐字比 `request/header.tools` 数组）。两条路：(a) 全量令牌化（对齐 vendor，diff 可审但需要重录全部 5 份）；(b) 只对 `tools` 做 sidecar、`persona` 保持内联（改动小，但 `diff 可审` 只解决一半）。选哪条取决于"改一个工具描述时，人要在 diff 里看见什么"。

**下一步：** 先做 Q1 的对照实验（一次真模型 run + 会话树取证），结论落本卡；Q2 等 Q1 之后按其形状定（若团队场景要走多层 sidecar，则一次令牌化到底，不做两次重录）。两项都定性后再决定 `现在做 / 以后做`。

## 收口（2026-11-30）

**实测取证（补上立卡时缺的对照实验；不跑新 run——dev home 里已有的真 run 会话日志就是现场）：**

5. **会话树形状**：teammate 会话不是嵌套目录，而是同一 session 组内的**扁平独立日志**——header 带 `parentSession` / `origin:"subagent"` / `delegationDepth` / `agentPreset`（实测：child `9e5ad79c` 的 header 指向父 `session-27771b5d`，`delegationDepth: 1`）。teammate 与 `subagent` 子会话**同形**；teammate 因 `composeFrom Lead` 反而记 `agentPreset:"lead"`，回放侧只能靠 first-call 序区分。
6. **真 run 是并发派发**：一场 run 在**同一 step 连发 4 个** teammate（调用 seq 203/208/213/218；每个 child 在派发后 10–19 ms 内建立，彼此相隔 65–147 ms）；另一场 9 次 spawn 里有两组各 3 次落在同一 step（seq 213/218/223、975/980/985）。→ 并发下 child 的**首个模型调用**顺序不受派发顺序保证，正是 `childFiles` 的非确定区。
7. **pack 对 Team 通道的拥有面只有两处**：guard 政策（谁能调 `spawn_teammate`／谁能更新任务板）已由 [guards-effect](../../../tests/pack/guards/guards-effect.spec.mjs) ⑤ keyless 直测；派发时机由 Lead persona/技能文本决定，是模型行为（回放只能重演已录决定）。Team 机制行本身归 vendor `agent-team-profile` 层（本包 `cordis.patch.yml` 明确不声明）。
8. **pin 不需要重录**：令牌化是从已人审 fixture 的纯投影（抽出 → pretty-print → 令牌占位），同一个 `pinLog` 也是录制器的写盘路径，故 fixture 与侧车天然同代（实测：`pinLog(HEAD 版 fixture)` 逐字节等于入库 fixture，两份侧车也逐字节等于其规范序列化）。

**Q1（团队回放用什么键）：结论 = 不做。** 理由 = 事实 5/6/7 三条合起来：可判定的键不存在（形状同形、并发下 first-call 序非确定），唯一可做的形状（单次顺序派发探针）不是产品走的形状，且它证明的是 vendor 管道（vendor 自己的 subagent 快照已覆盖）。重议条件已登记 [triggers](../../triggers.md)（vendor 给出按会话 id / preset 名的可判定绑定、或 Team 行移进本包 owner、或机制级回归两次以上）。

**Q2（sidecar 令牌化改谁）：结论 = 现在做，全量令牌化（tools + persona 一次到位，即原「(a) 全量」）。** 已落地：`{{tools}}`/`{{system}}` 令牌 + `tool-schemas.expected.json` / `system-prompt.expected.txt` 侧车，比对侧还原后**逐字全等**（比对面不减），5 份 fixture 从现有基线派生、零重录——原假设的"全量令牌化必须重录 5 份"被实测证伪。

## 已知与未决

- 已知：上面 1–8 全部是实测事实（vendor README 原文 + 本仓 fixture/录制器源码 + dev home 会话日志的会话树与派发序 + 一次完整真回放 A/B/C 与一次定向 live 红证）。
- 已决：Q1 = 不做（带可观察重议条件）；Q2 = 现在做（已交付）。
- 残余（如实登记）：pin 的机械面只能证明"形状/同代/无孤儿"——侧车**内容**被改（删一个工具、改一段描述）抓不到，那一层由 B 层对着 live 逐字比 + 侧车 diff 人审承担（详见 Note §环境状态 与 snapshots/README §请求面 pin 的边界条）。

## 方案与取舍

**Q2 落地形状**：`cases[].pins` 声明 → 加载期校验落点（越界/symlink/缺件/形状漂移 fail-loud）→ 比较侧 `restoreEvents` 还原（令牌无 pin、pin 无人用、非数组工具表一律 throw）→ B 层照旧逐字比。写入侧 = `pinLog` 单一正本（录制器 + 本次 5 份基线派生共用）。

**取舍（输掉的方案，理由正本见 Note）**：重录 5 份（无新信息）· 只抽 tools（persona 仍 9 KB 单行）· `system-prompt.expected.md`（被文档门禁当文档解析，实测 10 条假红）· 侧车 digest 防篡改（同时改两处等价于改内联 fixture）· 顺序委派的团队回放场景（为产品不走的形状建永久 CI 面与真模型录制）。

## 判据形状

- **权威输入**：`snapshot.json` 的 `cases[].pins` + 盘上两份侧车 + fixture 里的令牌。写入者 = 录制器（`pinLog`）；读取者 = `loadReplayScene`（形状/落点）与 `snapshot-replay.entry`（还原后比较；**还原在开跑前做，坏基线一律 exit 2 = 未跑**——llm-replay 本身不读侧车，是入口的前置校验要求基线完整）。
- **缺**：令牌无对应 pin → 还原期 fail-loud（exit 2，不留部分还原）；声明在而侧车缺件 → 加载期 exit 2。
- **非法 / 互斥**：同 reason 两份不同工具表、多条不同 persona、半令牌化日志 → `pinEvents` 直接拒绝；侧车换 compact JSON、fixture 被手改一行、persona 侧车缺尾换行 → [replay-pins.spec](../../../tests/run/harness/replay-pins.spec.mjs) 红。
- **反证**：live B 层改侧车一个字 → `A` 仍 PASS、`B·headers` FAIL（实测 @484）；还原复绿。
- **旧形态退场**：内联工具表的 fixture 不再是入库形态（`case.pins` 缺声明即由"fixture 与侧车互为规范派生"用例咬住）；无删除路径——旧 fixture 无法回退成内联而不红。

## 验收标准

Q2（已交付，逐条可跑）：

1. 5 份 fixture 的 `request/header.tools` 与 persona 正文不再内联（`replay-pins.spec` 断言 header 全为 `{{tools}}`）。
2. `pnpm test` 绿，且 `replay-pins.spec` 覆盖形状/同代/无孤儿/persona 尾换行四类失败。
3. 真回放 `--read-only --layers a,b,c` 5 场景全 PASS（含 `B·headers` 还原后逐字全等、scout 的 C0–C5 渲染金标准）。
4. 改侧车一个工具描述的一个字 → `B·headers` 红；还原复绿。

Q1（不做，不需要验收标准）：去向 = [triggers](../../triggers.md) 的可观察重议条件。

## 关闭条件

Q1 与 Q2 各有结论与去向 —— **已满足**：Q1 = 不做 + [triggers](../../triggers.md) 重议条件；Q2 = 现在做 + 验收标准 1–4 全绿 + [Note](../../../notes/implemented/testing/2026-11-30-snapshot-request-pins.md) 与 `snapshots/README` 同变更。
