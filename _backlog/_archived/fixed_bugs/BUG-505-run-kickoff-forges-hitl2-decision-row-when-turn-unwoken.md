---
status: 已修
severity: P1
opened: 2026-12-01
---

# BUG-505：run-kickoff 对活等待的 HITL2 卡「自由文本关闭挂起」只写记账行——会话未唤醒却伪造交付决策记录

> 状态：已修 — 活等待（`timeout: -1`）在发送前拒绝（exit 2、bundle 零改动）；§Decisions 记账改为送达对账成立后落；共享谓词补现行 `timeout` 形态（历史 `wait` 仍认）。真通道实跑：live 会话拒绝 exit 2 + question.md 哈希不变；守卫 `resume-kickoff.spec` 5/5（红证 = 旧序 3 红）。（去向：none — 机械+类修，审查：agent — 语义自审）（2026-12-01）｜严重级：P1
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（lead 会话 `session-71b2cce3`，HITL2 交付审阅卡挂起中）。

**症状：** 用 `tools/channel/run-kickoff.mjs --session <id> --prompt '<修红指令>'` 向在飞 lead 会话注入
指令，工具报告：

```text
run-kickoff: prompt 已送入已存会话 session-…（续跑）
run-kickoff: 关闭挂起的记账行已落 §Decisions（anchor-2 → bundle drt_gaming-gpu-flagship-pick）
run-kickoff: 注入已发出但**送达未对账**
```

结果三件事同时成立：

1. **会话没有任何新事件**——日志在 `agent/inbox/spliced`（seq1649）之后停住，无 `user/message`、
   无 `turn/start`（模型未被唤醒）；
2. **bundle 侧却被写了一条 HITL2 决策行**：`- 2026-12-01｜**HITL 交互 = 操作侧代理模拟
   （run-kickoff 自由文本关闭挂起）**：交付审阅 → 「verdict-audit 预检两条红 + plan 门一条红…」`
   ——把注入指令原文当成「用户答复」记账；
3. 该行落在 `question.md §Decisions`，正是 **node-gate 门③（HITL2 拍板行）与人读交付记录的
   判据面**——等于给一场未拍板的 run 伪造了拍板记录。

**机制（已核，两层）：** HITL2 用 `ask_user_question timeout: -1`（开放回合），run-ops §3 明写「活等待只有
真浏览器一条路——对活等待发文本消息只会 splice 进 next-turn，而挂起的回合永不收尾，消息永不被
消费」。run-kickoff 的续跑模式在此形态下**只执行了记账动作**，把「未送达」如实报出，但没有
拒绝写 §Decisions；两个动作（记账 / 送达）不是原子的，且记账先于送达成立。
第二层：活等待判据 `askIndefiniteOf` / `parseAskArgs` 只认历史参数名 `wait: -1`，而现行 timed 工具的
模型参数是 `timeout`（`user-questions` 的 `TIMED_WAIT_PARAMETER`）——实测 ask 原文就是
`{"questions":[…],"timeout":-1}`，于是连「这是活等待」都判不出来（形态盲区，修法必须同时补判据）。

## 分诊与授权

- 严重级：P1 — 交付判据链被污染（门③ 读 §Decisions 行 + 人读记录）；且它让「操作侧代答」与
  「注入指令」两个语义混成一个。
- 表面 / 边界：run 通道工具（`tools/channel/run-kickoff.mjs`）/ 真机进程 × 真实 bundle。
- DSH 不变量：fail-loud（工具报了「送达未对账」，但没有拒绝写记账行——账先落、事实后不成立）；
  verify the world（写了不成立的事实就是假绿）。
- 触及面：**入口链**（run 通道工具写 bundle 决策面）——修法走等人拍板。
- 授权：未修（用户 2026-12-01 指令「停在合适位置」）；伪造行已由操作侧删除复原。

## 复现

复现状态：稳定（一次实机复现即成立；形态可重放——HITL2 挂起中任何 `--session --prompt` 注入）：

```text
source tools/env.sh
node tools/channel/run-kickoff.mjs --port 3083 --token <t> \
  --session session-71b2cce3-d57e-494f-8c1d-d6f36c8f0977 --prompt '<任何文本>'
→ 「关闭挂起的记账行已落 §Decisions」+「送达未对账」；会话日志无新事件；question.md 多一行决策记录
```

## 根因（假设 → 已证）

记账动作与实际送达解耦：工具在写 §Decisions 之前没有要求「答复事件已落地」这个前提（活等待形态
下文本注入**结构上不可能**被消费）。与 run-ops §3「应答通道按 ask 形态二分」的合同不一致——
工具自己就是那条二分规则的消费方，却没有按形态拒绝。

## 牵出的失败类

- 同机制第 N 次：**代理动作先记账后核事实**（历史同类：代理代答 provenance 行记账纪律、
  G8 操作侧补齐行）——凡是「替人记账」的动作，都必须以盘侧事件为前置。
- 处置：类修候选——所有写 §Decisions 的代理路径统一以「答复事件已落盘」为写前门。

## 修法

1. `checks/lib/channel/resume-kickoff.mjs` 承接续跑注入的决策与写盘时序（CLI 只做参数搬运）：
   活等待在**发送前**拒绝并返回 exit 2（不调 `session/prompt`、不碰 bundle）；记账行只在
   `reconcileInjectedMessage` 对账到本条 `user/message` 之后写；
2. 活等待判据收敛到 `run-state.askIndefiniteOfArgs`：`timeout === -1`（现行）或 `wait === -1`
   （历史会话/旧夹具）都算无限期，`ask-drive.parseAskArgs` 与 `hitl-answer` 的形态自报共用；
3. 处方与合同对齐：`guides/run-ops.md` §3/§5 写明活等待拒绝与「记账只在送达后」；`hitl-answer`
   的驱动计划按 `timeout:-1` 打印。

## 修复判据

1. 活等待（`timeout:-1` 或历史 `wait:-1`）注入 → exit 2，`question.md` 零改动，且不发送 prompt；
2. 送达未对账 → exit 1，§Decisions 零改动（记账不得先于事实）；
3. timed/无挂起形态送达后 → 记账行恰好一条，`journal.md` 有对应备注；
4. 共享谓词对 `timeout:-1` / `wait:-1` / `timeout:600` / 无参四种形态判型正确；
5. `pnpm verify` 与 `pnpm test` 绿（本卡触及面）。

## 修复落地

```json fix-evidence
{
  "changes": [
    "_backlog/_archived/fixed_bugs/BUG-505-run-kickoff-forges-hitl2-decision-row-when-turn-unwoken.md",
    "tools/channel/run-kickoff.mjs",
    "checks/lib/channel/resume-kickoff.mjs",
    "checks/lib/channel/ask-drive.mjs",
    "checks/lib/shared/run-state.mjs",
    "tests/run/channel/resume-kickoff.spec.mjs",
    "tests/run/channel/ask-drive.spec.mjs",
    "tests/run/shared/run-state.spec.mjs",
    "tests/checks/shared/local-date-usage.test.mjs",
    "tests/fixtures/guard-ledger/ledger.json",
    "docs/guides/run-ops.md",
    "tools/channel/hitl-answer.mjs",
    "checks/README.md"
  ],
  "red": {
    "command": "node --import tsx/esm --test tests/run/channel/resume-kickoff.spec.mjs",
    "exit": 1,
    "output": "3 红：timeout:-1 活等待仍发送并写 §Decisions；wait:-1 形态同样未拒绝；送达未对账也留下「已拍板」假账（旧序：记账在发送后、对账前）"
  },
  "green": {
    "command": "node --import tsx/esm --test tests/run/channel/resume-kickoff.spec.mjs tests/run/channel/ask-drive.spec.mjs tests/run/shared/run-state.spec.mjs tests/checks/shared/local-date-usage.test.mjs",
    "exit": 0,
    "output": "resume-kickoff 5/5；ask-drive 与 run-state 的 timeout/wait 四形态绿；local-date 接线绿（合计 96 例）"
  },
  "guard": { "path": "tests/run/channel/resume-kickoff.spec.mjs" }
}
```

## 证据与边界

| 关键事实 | 证据 | 边界 |
|---|---|---|
| 真通道对 live 活等待会话拒绝注入 | 2026-12-01 实跑：同一会话 `session-71b2cce3…` → exit 2，`question.md` sha256 前后相同 | 该会话仍挂着；拒绝不改变 run 状态 |
| 旧实现「记账先于送达」 | 抽离旧序后 spec 3 红；伪造行原文见症状 | 旧伪造行已由操作侧删除，未重放写入 |
| 活等待参数名是 `timeout` 不是 `wait` | 会话日志 ask 原文 + vendor `TIMED_WAIT_PARAMETER='timeout'` | 历史 `wait` 形态保留兼容，不追改旧卡 |

**不证明：** 不证明 timed 形态在真实模型下的消费时序（本卡只证工具侧拒绝/记账次序与判据形态）；
不证明该会话能靠文本注入被唤醒——相反，本修法确认它不能，处方仍是真浏览器作答。
