---
status: 已结
opened: 2027-01-01
---

# 落地：watch-run 将活跃原生 worker 视为 RUNNING，停止误唤醒

> 立卡：2027-01-01 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/bug-fix/2027-01-01-native-subagent-liveness-and-auto-delivery-guards.md)（业务验收：用户）

**问题与期望结果：** DSH 0.4 删 workflow 后，Lead 的正常路径是派 `research-worker` 后结束当前回合；`watch-run` 仍只用 `turnOpen` 判 RUNNING，于是活跃 worker 被当 TIMEOUT，`run-e2e` 真发「继续」污染在飞 run。期望：只要 `liveSubagents` 非空且 health 未判 stalled，就判 RUNNING，不唤醒；worker 落定后再按既有分支走。

**当前情况：** 已在隔离实例复现并重放：`runStateOf` 在 `turn/end` 前缀返回 `turnOpen=false`、`liveSubagents=[worker-official, worker-quant]`、`runSettled=false`、`health.stalled=false`；`runStateOf` 已经计算 `liveSubagents`，`runSettled` 也已经包含它。缺的只是 `probes/analyze/watch-run.ts` 的 RUNNING 条件。证据 = [研究题](../research/post-040-live-ui-audit/README.md) F02/F03、`runtime/dsh040-ui-audit/c1-prefix.ts`。

**范围与排除：** 只改 watcher 状态判定、纯判据、测试、probe 头注/索引与 run-ops 文档。**不**在本卡改侧栏/顶栏 UI 的「等待队员」传播（C1 UI 需要产品文案与是否扩 `researchRun` 投影的决定，留在研究题的 B 组）。

**已知与未决：**

- **历史 ADR 与否决边界核对：** [data-model.md](../../../docs/contracts/data-model.md)（执行事件正本、四类状态）· [run-ops.md](../../../docs/guides/run-ops.md)（盯场/恢复操作）· [run-bundle-charter](../../../notes/implemented/architecture/2026-10-23-run-bundle-charter.md)；`notes/rejected/` 未查到禁止把活跃子代理纳入活性判定的否决。`runSettled` 已有「子代理未落定不得报 settled」的既有决定，本卡只把同一事实接到 RUNNING 条件。
- **未决：** C1 UI 传播另议；本卡不改变 UI 的「未完成 · 点此继续」文案。

## 方案与取舍

**A（采用）· 最小接缝：** 抽纯判据 `watchWindowOutcomeOf`；`turnOpen || liveSubagents.length > 0` 且未 stalled 时为 RUNNING；`watch-run` 消费它。保留 `runStateOf` 为唯一事实源，不新增协议、不读子代理日志以外的状态。

**B（不做）· 新建全量 RunActivity 投影：** 方向正确，但本卡范围只是 watcher；C1 UI 传播与全量投影应在产品口径拍板后另做。

## 判据形状

- 权威事实：`runStateOf` 的 `turnOpen` / `liveSubagents` / `runSettled` / `health.stalled` / `readable`；`liveSubagents` 由父日志 `subagent/catalog` + 子会话 `turnOpen` 派生。
- 读取方：`watch-run` 的 STATE 行与 `run-e2e` 的 `planAfterWatch`。
- 坏输入：日志不可读 → UNREADABLE（不猜 RUNNING）；`liveSubagents` 缺省/空 → 按既有 turnOpen 分支；health 缺失按未 stalled 的既有语义；任何 `stalled=true` 不判 RUNNING。
- 旧形态：无子代理的旧日志仍走原路径；`runSettled` 仍是「turn 收口 + final 在场 + 无活跃子代理」。
- 反证：活跃 worker + `turnOpen=false` 必须 RUNNING；worker 清空 + final 在场必须 RUN-SETTLED；`stalled=true` 必须 TIMEOUT；不可读必须 UNREADABLE。

## 验收标准

- 纯判据测试覆盖：活跃 worker/`turnOpen=false` → RUNNING；`runSettled` 优先 → RUN-SETTLED；`stalled=true` → TIMEOUT；不可读 → UNREADABLE；旧无 worker 路径不回归。
- 用本轮 `seq ≤ 204` 的真实前缀重放，`watch-run` 不再输出 TIMEOUT/wake；`run-e2e` 在该前缀上不再发「继续」。
- `probes/analyze/watch-run.ts` 头注与 `docs/guides/run-ops.md` 的 RUNNING 定义同步；probe 索引重新生成。
- `pnpm verify`、受影响单测与 typecheck 绿；不改侧栏/顶栏 UI。

## 关闭条件

上述验收通过、双轴审查通过，交付记录与批次 Note 同变更落盘，卡片归档。C1 UI 传播仍留在研究题，不因本卡关闭而视为解决。

## 修复落地

- **changes：** `checks/lib/shared/run-state.ts` 新增 `watchWindowOutcomeOf`；`probes/analyze/watch-run.ts` 用它判 RUNNING；`tests/run/shared/run-state.spec.ts` 新增优先级矩阵；`docs/guides/run-ops.md` 与 probe 头注同步。
- **red：** `pnpm exec vitest run tests/run/shared/run-state.spec.ts` 在 helper 前 1 failed（`watchWindowOutcomeOf is not a function`）；真实前缀 `turnOpen=false/liveSubagents=2/runSettled=false`。
- **green：** 同文件 35/35 passed；前缀重放输出 `STATE: RUNNING`（`runtime/dsh040-ui-audit-c1-watch-replay.log`），不再 TIMEOUT/wake。
- **guard：** 新测试钉住活跃子代理、HITL、settled、unreadable、stalled 的优先级；无 worker 旧路径仍走 turnOpen。
- **review：** Spec 轴无 C1 遗留；Standards 轴首轮提出的类型/重复问题已修，复核对 C1 无剩余项。
