---
status: 已结
opened: 2027-01-01
---

# 落地：run-e2e 自动交付闸在拍板前门红/未跑时硬停，并修交付后门顺序

> 立卡：2027-01-01 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/bug-fix/2027-01-01-native-subagent-liveness-and-auto-delivery-guards.md)（业务验收：用户）

**问题与期望结果：** `run-e2e --auto-hitl2` 在交付卡前会跑 `runGates`，但不检查返回值；`hitl-answer` 的交付闸只看 readiness/final 绑定，不看拍板前可判定的门，所以门红时仍可自动选「定稿」。同时 `runGates` 先跑 node-gate 再跑 evidence-audit 且不 `--write`，而门 A 要求 `audit.md`；而完整 node-gate 在 HITL2 前本就有 ②/③/④/A/C 的预期未到段，不能要求全绿。期望：拍板前只判可判定门（`evidence-audit --write`、`silent-zone-audit`、node-gate ①/L/F/T/P/R、review 覆盖表合同）；任一红/未跑/`--no-gates` 都硬停，不调用 `hitl-answer`。完整 node-gate 仍在交付后按 `evidence-audit --write` → node-gate → silent-zone 顺序跑；显式 `--no-gates` 或零门执行按未通过收口。

**当前情况：** 代码级已确认：`tools/channel/run-e2e.ts` 的 `if (deliveryCard) runGates(...)` 后无条件调用 `hitl-answer`；`planAfterWatch` 的 `deliveryCard && autoHitl2` 返回 `answer`；`hitl-answer` 的 `deliveryAnswerGuard` 只接 readiness/binding。实际 run 中 `run-accept` 因 review 覆盖表与 silent-zone 两红拒绝，`run-e2e` 仍已 `present`/`RUN-SETTLED`。证据 = [研究题](../research/post-040-live-ui-audit/README.md) F08/F09/F14。

**范围与排除：** 只改 `run-e2e` 的拍板前/交付后门集合、自动代答决策、测试与 run-ops 文档。**不**在本卡把 `review_submit_readiness` 的覆盖表校验前移（C4 跨层重构，留待产品拍板）、不改 UI 的 delivered/accepted 呈现、不改 `run-accept` 的验收合同。

**已知与未决：**

- **历史 ADR 与否决边界核对：** [data-model.md](../../../docs/contracts/data-model.md)（执行事件/交付判定）· [run-ops.md](../../../docs/guides/run-ops.md) §0.05/§4（HITL 策略、拍板前门集）· [2027-01-01 delivery receipt self-heal](2027-01-01-delivery-receipt-self-heal.md)（交付回执与 run-accept 边界）· [2027-01-01 vendor pin migration](../../../notes/implemented/process/2027-01-01-vendor-pin-bump-040rc2.md)（0.4 验证链）。`notes/rejected/` 未查到允许 auto-HITL2 越过红门的否决；本卡把既有「先跑门」的意图变成拍板前可判定门的硬前置。
- **未决：** `--no-gates` 是显式调试逃生口；本卡选择「自动 HITL2 + `--no-gates` 也硬停」，手动 HITL2 不受影响；`--no-gates` 的收口按未跑（exit 1），不冒充全绿。`review_submit_readiness` 覆盖表校验与 UI acceptance 分层是后续决定，不在本卡扩权。

## 方案与取舍

**A（采用）· 拍板前子集 + 交付后完整门 + 自动代答硬停：** 抽 `runGateSpecsOf`（交付后固定顺序 `evidence-audit --write` → `node-gate` → `silent-zone-audit`）、`preHitl2GateSpecsOf`（拍板前 evidence/silent-zone）与 `preHitl2GateBlockers`（node-gate ①/L/F/T/P/R，RED/UNATTESTED/未知都阻断）；review 合同由 `reviewContractIssues` 单独查。`gatesGreenOf` 把 `--no-gates`/无 bundle/零门/任一非 0 都判非绿。`answerDeliveryAfterPreGates` 把「红门/未跑/跳过/无 bundle 不调用 answer」做成可注入回调的 seam；`--auto-hitl2` 只在拍板前检查全绿时调用 `hitl-answer`；完整 node-gate 仍在交付后跑。

**B（不采用）· 只在 hitl-answer 里再加门：** 会重复门实现；且 `run-e2e` 仍会先跑再忽略，难以证明。

**C（不采用）· 要求完整 node-gate 在 HITL2 前全绿：** 门②/③/④/A/C 在拍板前必然未到段，会让 `--auto-hitl2` 永不工作；否决。

**D（不采用）· 只改文档/操作顺序：** 不阻止自动路径在门红时继续；本轮真实 run 已经证明这个断层。

## 判据形状

- 权威事实：`runGateSpecsOf` 的交付后顺序与 `--write`；`preHitl2GateSpecsOf` 的拍板前集合；`preHitl2GateBlockers` 的 ①/L/F/T/P/R（RED/UNATTESTED 阻断）；`gatesGreenOf` 的「零门/跳过/无 bundle 不绿」；`answerDeliveryAfterPreGates` 的 answer 回调只在安全时执行；`summary.gates` 与 `needsHuman`；`NO_GATES` 是显式跳过。
- 读取方：`run-e2e` 的自动 HITL2 分支；`run-accept` 仍独立消费 bundle。
- 坏输入：拍板前门 exit 1/2、review 合同有 issue、node-gate 拍板前子集 RED/UNATTESTED、门命令无法执行、bundle 不在场、`--no-gates` → 自动 HITL2 不调用 `hitl-answer`；手动 HITL2 仍可由人执行；完整 node-gate 的 ②/③/④/A/C 在拍板前红不冒充实红。
- 旧形态：已有 `planAfterWatch` 的 settle/answer/wake/stop 分叉保持；`runGates` 在收口后的最终判定仍执行；不改 `run-accept`。
- 反证：拍板前 evidence-audit=1、silent-zone=1、review 合同有缺表、node-gate 拍板前子集 RED/UNATTESTED、`--no-gates`、无 bundle → 自动代答均被阻止；全绿时才允许；交付后门序列测试断言 evidence-audit 在 node-gate 前且带 `--write`；`gatesGreenOf` 对零门/跳过/无 bundle 判非绿；`answerDeliveryAfterPreGates` 的回调在红例中不执行。

## 验收标准

- 纯测试钉住 `runGateSpecsOf` 的交付后顺序、`preHitl2GateSpecsOf` 的拍板前集合、`preHitl2GateBlockers` 的子集（含 UNATTESTED）、`gatesGreenOf` 的未跑语义、`answerDeliveryAfterPreGates` 的 answer 回调不执行；钉住「红/未跑/--no-gates/无 bundle → 不得自动 answer」。
- `run-e2e` 代码路径在自动 HITL2 前检查拍板前门与 review 合同；红时写清日志、`needsHuman=true`、不调用 `hitl-answer`；手动 HITL2 仍可执行；完整 node-gate 仍在交付后跑。
- 在隔离 run 的同一 bundle 上，交付后门序列能先生成 audit.md，再让 node-gate 看到它；真实红项（如 review 覆盖表）会在拍板前被 review 合同阻断。
- `docs/guides/run-ops.md` 更新拍板前/拍板后门集、`--auto-hitl2` 的前置与 `--no-gates` 的未跑收口；`pnpm verify`、受影响测试、typecheck 绿。
- 不修改 `review_submit_readiness`、不修改 UI acceptance 分层、不扩权。

## 关闭条件

上述验收通过、双轴审查通过，交付记录与批次 Note 同变更落盘，卡片归档。

## 修复落地

- **changes：** `checks/lib/channel/run-e2e.ts` 新增 `runGateSpecsOf`、`preHitl2GateSpecsOf`、`preHitl2GateBlockers`、`gatesGreenOf`、`answerDeliveryAfterPreGates`；`tools/channel/run-e2e.ts` 用拍板前子集 + review 合同 + 可注入 answer seam；`docs/guides/run-ops.md` 同步拍板前/后门集与 `--no-gates` 未跑收口。
- **red：** 真实 run 的 `run-accept` 因 review 覆盖表/silent-zone 两红拒绝；旧 `run-e2e` 仍已 present/RUN-SETTLED；代码级 `if (deliveryCard) runGates(...)` 后无条件调用 `hitl-answer`。
- **green：** `run-e2e.spec.ts` 13/13 passed（含 pre-HITL2 子集、UNATTESTED、gatesGreenOf、answer seam）；真实交付 bundle 门顺序日志 `evidence-audit=0 → node-gate=1 → silent-zone=1`，node-gate 只剩覆盖表红，audit.md 已在场。
- **guard：** 纯测试钉住拍板前门顺序/子集、`UNATTESTED` 阻断、`gatesGreenOf` 未跑语义、`answerDeliveryAfterPreGates` 红例不调用 answer；`--no-gates`/无 bundle 均非绿；review 合同在拍板前检查。
- **review：** Spec 轴首轮指出无 bundle/未跑测试缺口，已加 seam 与红例；Standards 轴首轮指出 `--no-gates` 收口可假绿、auto helper 浅包装、门文档不一致，已改为拍板前子集 + `gatesGreenOf` + 可注入 seam，并同步 run-ops；第二轮仅剩日志把 UNATTESTED 写成 RED，已修。
