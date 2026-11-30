---
status: 推敲中
opened: 2026-11-30
---

# 推敲：团队协作的 keyless 回放证据，与快照 fixture 的可读 sidecar

> 立卡：2026-11-30 ｜ 状态：推敲中 ｜ 类型：Feature ｜ 结论倾向：未定 ｜ 可关闭：否
> 由来：[DSH 测试策略 gap 收口](../../notes/implemented/2026-11-30-dsh-test-strategy-gap-closure.md) 的 R4——那轮把 R0–R3 全部落地后，这两项被判定「需要一次实测对照实验才能定性」，于是留给本卡。实施卡见 [已结卡](../_archived/settled_issues/2026-11-30-dsh-test-strategy-gap-closure.md)。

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

## 已知与未决

- 已知：上面「当前情况」四条都是实测事实（vendor README 原文 + 本仓 fixture 计数 + 录制器源码）。
- 未决：Q1 / Q2。**不预设方案**——本卡的价值是把两个判断点写死，避免下次又从头考古。

## 方案与取舍

（待 Q1/Q2 定性后填写。）

## 判据形状

（引入判据时填写；当前无新判据，写「不适用」。）

## 验收标准

（需 `现在做` 才填写。当前倾向未定，不写空头标准。）

## 关闭条件

Q1 与 Q2 各有结论与去向（`现在做` → 验收标准 + 去向；`以后做` → 延后理由 + 可观察的重议条件；`不做` → 理由）。
