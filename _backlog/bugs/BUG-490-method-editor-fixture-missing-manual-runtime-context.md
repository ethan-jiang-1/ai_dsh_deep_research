---
status: 排查中
severity: P2
opened: 2026-11-30
---

# BUG-490：method-editor 快照 fixture 的 runtime-context 缺研究手册，`replay-fixtures` 世代守卫在 HEAD 常红

> 立卡：2026-11-30 ｜ 状态：排查中 ｜ 严重级：P2
> 发现于：2026-11-30 DSH 测试策略 gap 收口（[实施卡](../_archived/settled_issues/2026-11-30-dsh-test-strategy-gap-closure.md)）跑全量 `pnpm test:spec` 时的既有红，与本次改动无关（本次未触碰 `snapshots/` 与 `packages/deep-research-pack/content/`）。

**症状：** `tests/run/harness/replay-fixtures.spec.mjs:157`（「5 角色入库录制流与当前 pack 源 persona / skill-catalog / manual.md / vendor pin 逐字同代」）在干净 HEAD 上红，唯一问题项：

```text
method-editor: runtime-context 与当前 content/manual.md 漂移（疑似陈旧 profile 录制）
```

**当前情况（已确认的事实）：**

1. `snapshots/replay/research-face/method-editor/session.v4.jsonl` 的 `runtime-context` 正文 **938 字符**，不含 `content/manual.md`（9,993 字符）；`lead` 同型 fixture 的 runtime-context **含手册**。
2. 两个 fixture 的 `user/message` 种类一致（`user` / `runtime-context` / `skill-catalog` / `time-context` 各 1）——差异在**正文内容**，不在注入种类。
3. `method-editor` fixture 的最后提交 = `87c16fe8`（2026-11-30，12 维健康检查批重录，`source.codeAnchor = 2e26aa86…`）；`content/manual.md` 最后提交 = `1487583e`（2026-11-21）。**fixture 比手册新，却缺手册** —— 排除「手册更新后未重录」这一类，指向重录当时的 profile 形态或录制器路径。
4. 其余 4 个角色（lead / scout / analyst / critic）的 runtime-context 均含手册，守卫对它们全绿。

**假设（未证实，须对照实验）：** method-editor 会话在录制时未挂 `dsh-deep-research-pack/content`（手册注入者），或录制器对非研究角色走了不同的 profile/patch 形态。**证伪/证实方式** = 用当前 pack 重录 method-editor 一条并比对渲染出的 runtime-context 是否含手册；若含，则旧录制是陈旧件（修 = 重录 + 更新 `source`）；若不含，则守卫的期望面对 method-editor **不成立**（修 = 在守卫里按 `roleFace` 显式声明"该角色无手册面"并写理由，而不是放宽全部角色）。

**为什么没早发现：** 该守卫在 `pnpm test:spec` 里，2026-11-30 健康检查批重录了 method-editor 但未复跑全量 spec（或复跑后未归因到本用例）。守卫本身是有效的——它抓到的正是"录制代次与源码不同代"，属设计内行为。

**下一步：** 需要一次真模型档重录（`tools/record/record-role-fixture.mjs --role method-editor`，需 `DEEPSEEK_API_KEY` + 通道 boot）来做对照实验；重录属模型可见面的基线变更，按 `snapshots/README` 的重录纪律须人审 diff。**未重录前不动守卫、不动 fixture**——改守卫迁就数据就是"改断言迁就实现"。

## 修复判据

- 对照实验结果落卡（重录产物的 runtime-context 是否含手册）；
- 若含 → 重录 method-editor fixture 并把 `snapshot.json` 的 `source`（`codeAnchor` / `recordedAt`）同 diff 更新，`replay-fixtures` 全绿；
- 若不含 → 守卫按角色显式声明手册面（`roleFace` 级），并在 `snapshots/README` 的判据面登记，`replay-fixtures` 全绿；
- 无论哪条，`node --import tsx/esm --test tests/run/harness/replay-fixtures.spec.mjs` 绿，且负例留证（改手册 1 字仍能抓红）。
