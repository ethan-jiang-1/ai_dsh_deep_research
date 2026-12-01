---
status: 已修
severity: P1
opened: 2026-12-01
---

# BUG-507：活等待的 HITL 卡被静默取消后回合悬空——驾驶舱与 watch-run 都不报停摆

> 状态：已修 — 停摆判据纳入「工具结果错误」与「悬空回合」（`dangling = turnOpen && lastEventType === tool/result`）+ 悬空无错误时双语横幅 `runStalledNoError`；health.spec 12/12。（去向：none — 机械修复，审查：agent — 交付自审）（2026-12-01）｜严重级：P1（交付卡静默死亡，用户无从恢复）

**症状（用户视角）：** 真 run 走到 HITL2（交付审阅卡，模型按合同传了 `timeout: -1` 开放等待），
约 20 分钟后卡片**自己消失**，会话停在「正在等待回答」的残影里：没有错误横幅、没有停摆提示、
`watch-run` 报 `TIMEOUT` 而 `health.stalled = false`。用户回到页面只会看到一张再也提交不了的卡。

**盘侧事实（可复判）：** isolate 实例 `runtime/agent-b-home`，会话
`session-e79cadf9-421c-4eb2-af9d-d8d907dd3d07`，事件时间线（UTC+8）：

```text
07:41:41  tool/call   ask_user_question  {timeout: -1, 交付审阅 3 选项}
08:01:21  agent/inbox/spliced {target:"next-turn", removedCount:1, inserted:[], outcome:"canceled"}
08:01:22  tool/result  "Error: ask_user_question was aborted before the user answered"
          ——此后零事件：没有 step/end、没有 turn/end、没有任何模型调用（回合永久悬空）
```

`watch-run` 在同一时刻的输出（修复前）：`turnOpen:true`、`liveSubagents:[]`、
`health:{quietMs:1309639, lastTurnError:null, stalled:false}`、`STATE: TIMEOUT`。

**根因（两层，两个 owner）：**

1. **上游（vendor，只读）**：活等待的 `ask_user_question` 随 `agent/inbox` 的 canceled splice 一起
   被 abort，工具结果落成 `Error: … aborted …`，而本轮**再没有后续 step**；回合保持 open，
   卡片不可再答，也没有恢复入口。
2. **本包（pack，本卡修复面）**：停摆判据太窄——`runHealthOf` 只把 `llm/retry` 与 `data.error`
   当「最后回合错误」，**工具结果里的 `Error: …` 没人读**；且「turn 未收口 + 最后事件是 tool/result」
   这种悬空形态完全不在判据里。于是最需要告警的静默死亡恰好是唯一不告警的形态。

**修法（同 diff，pack 侧）：**

- `src/lib/run/health.ts`：`failureOf` 扩到 `tool/result`（首块文本以 `Error:` 开头即记为该回合错误，
  截断 200 字）；`runHealthOf` 增加 turn 开合跟踪与悬空判据
  `dangling = turnOpen && lastEventType === 'tool/result'`，`.stalled = quiet ≥ stallMs && (error || dangling)`。
  长工具在飞（最后事件是 `tool/call`）仍是合法长回合，不误报。
- 停摆横幅：悬空但无错误文本时不渲染空引号，新增双语键 `runStalledNoError`（zh/en 同 diff）。
- 判据测试：`tests/cockpit/lib/run/health.spec.mjs` 新增三例（悬空超阈值 → stalled；
  结果后仍有步骤 → 不报；最后事件是 tool/call → 不报），并登记 `guard-ledger`。

**判据（实跑）：**

- 红：修复前 `node --import tsx/esm --test tests/cockpit/lib/run/health.spec.mjs` →
  「回合悬空…必须判 stalled」`false !== true`。
- 绿：同一命令 12/12；`client-locale.spec.mjs` 键集对齐绿。
- 真实会话回归：`watch-run session-e79cadf9…` 现在在静默超阈值时打印
  `watch-run: STALLED——最后活动 N 分钟前；最后回合错误：Error: ask_user_question was aborted…`。

**不证明（边界）：**

- 不修上游的取消语义：**为什么** 20 分钟后 inbox 项被 canceled（goal 轮驱动 / 交付卡开放等待的
  交互），本卡未定位到 vendor 唯一原因——那是上游反馈项，需另立 vendor 侧证据。
- 不改变 `TIMEOUT` 退出码语义（watch-run 仍 exit 1），只补上「为什么静默」的可读判据。
- 未跑真模型档；本卡证据全部来自既有会话日志与进程内判据测试。

## 修复判据

1. `runHealthOf` 对「turn 未收口 + 最后事件 tool/result + 静默 ≥ stallMs」判 `stalled: true`；
2. `tool/result` 的 `Error: …` 文本进入 `lastTurnError`（截断 200 字）；
3. 负控：`tool/result` 之后仍有 `step/*` 活动、或最后事件是 `tool/call`（长工具在飞）→ 不判停摆；
4. 悬空无错误文本时横幅走 `runStalledNoError`（zh/en 同键）；
5. `pnpm verify` 与 `pnpm test`（含 `client-locale`）绿。

## 修复落地

```json fix-evidence
{
  "changes": [
    "_backlog/_archived/fixed_bugs/BUG-507-dangling-turn-after-hitl-abort-goes-unflagged.md",
    "packages/deep-research-pack/src/lib/run/health.ts",
    "packages/deep-research-pack/src/client/locales/zh.ts",
    "packages/deep-research-pack/src/client/locales/en.ts",
    "tests/cockpit/lib/run/health.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "node --import tsx/esm --test tests/cockpit/lib/run/health.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-507：回合悬空（tool/result 后再无活动）超阈值 → stalled：false !== true"
  },
  "green": {
    "command": "node --import tsx/esm --test tests/cockpit/lib/run/health.spec.mjs tests/cockpit/client/locales/client-locale.spec.mjs",
    "exit": 0,
    "output": "health.spec 12/12；client-locale 键集对齐绿"
  },
  "guard": { "path": "tests/cockpit/lib/run/health.spec.mjs" }
}
```

## 证据与边界

| 关键事实 | 证据 | 边界 |
|---|---|---|
| 活等待 ask 在 20 分钟后被 canceled splice 中止 | 上述会话事件（`tool/call` → `agent/inbox/spliced` → `tool/result Error`） | 单场实例；取消触发源未定位到 vendor 代码行 |
| 修复前 `health.stalled=false` 而 `quietMs≈22min` | `watch-run` 实跑输出（卡内贴） | 判据阈值 `DEFAULT_STALL_MS=30min`；本例静默已跨阈值 |
| 修复后同一判据对悬空回合告警 | `health.spec` 新增 3 例 + `STALLED` 输出 | 悬空判据只认「最后事件 = tool/result」，不覆盖「最后事件 = assistant/message」的潜在悬空 |
