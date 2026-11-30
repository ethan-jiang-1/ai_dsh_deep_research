---
status: 排查中
severity: P1
opened: 2026-12-01
---

# BUG-505：run-kickoff 对活等待的 HITL2 卡「自由文本关闭挂起」只写记账行——会话未唤醒却伪造交付决策记录

> 状态：排查中 — 实机复现一次（2026-12-01 07:36）；伪造行已删除复原；未修（用户指令 = 停在合适位置）｜严重级：P1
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

**机制（已核）：** HITL2 用 `ask_user_question timeout: -1`（开放回合），run-ops §3 明写「活等待只有
真浏览器一条路——对活等待发文本消息只会 splice 进 next-turn，而挂起的回合永不收尾，消息永不被
消费」。run-kickoff 的续跑模式在此形态下**只执行了记账动作**，把「未送达」如实报出，但没有
拒绝写 §Decisions；两个动作（记账 / 送达）不是原子的，且记账先于送达成立。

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

## 下一步

1. 修法候选：run-kickoff 在写入 §Decisions 前检查该 ask 是否已有答复事件；活等待（`timeout: -1`）
   形态下拒绝注入并给「用真浏览器作答 / 或让 lead 重发卡」的处方；
2. 修复判据：同一命令在 HITL2 挂起中注入 → exit 2 且 `question.md` 零改动；
   正常 timed 形态（非开放回合）仍可送达并记账；
3. 连带：`guides/run-ops.md` §3/§5 与 `hitl-answer` 的处方对齐（当前只说「文本注入不被消费」，
   没说「工具会写假账」）。
