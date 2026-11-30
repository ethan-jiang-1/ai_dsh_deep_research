# Agent Note: RFC：专职 synthesizer 角色（wave2 综合是否独立成角色）

Status: rejected — 九场 run 实测 lead 独任综合无过载，维持不拆角色

## Problem

综合（synthesis）目前归 Lead（D2：最薄队形）。若 lead 综合负载实测过高，拆出专职
synthesizer（第五角色）。

## 现状证据（2026-09-25 首个完整 run 实测，Q4 销账）

lead 独任综合**无过载**：journal 两次调度决策干净落地，标准报告 4 topic 规模全程无
瓶颈。结论 = 不拆角色，本条维持搁置（出处：
[m2-run-mechanics §实施记录](../../archived/architecture/2026-09-24-m2-run-mechanics.md)）。

### 重估追加（2026-09-26，两场 run）

第二轮证据来自 `drt_cn-llm-deep-research`（26 张证据卡 / 6 topic）与 `drt_cn-llm-infra`
（46 张证据卡 / 6 topic）。两场均为单 lead 独任综合，journal 未见调度或综合阶段的过载迹象，
critic 也未就"综合被压垮"提出任何 objection。**结论不变：不拆角色，维持搁置。** 第五至八场再重估：57 卡最大规模下 lead 独任综合依旧无过载
迹象（第七场 314 行 final 一步成稿），且第五场的教训是"综合期 critic 介入"而非"加综合角色"。

## Proposal

加第五角色 = 推翻 D2（角色数 4），须先登记新 D 号；person = "只综合不派工"，承接
synthesis skill；roster/镜像/门禁/测试随 `adding-a-research-role` 技能全链走。

## Alternatives considered

- **按规模阈值预备拆**（如 topic > N 即拆）：否决——无实测支撑的阈值是拍脑袋；
  维持"run 实测说话"。

## 验收（= 复活条件现状）

- 复活条件：run 实测 lead 综合负载过高（**✗ 单场 run 未见**；多 run / 大 topic 数
  run 后重估——「研究类型覆盖」条目可顺手取证）；
- 复活后验收：L1 真挂载 + L4-lite 新角色响应 + 一场含综合瓶颈场景的 run 证明分工收益。

## Related

> **重启条件（2026-09-27 搁置转否决时钉明）**：综合负载过高实证出现时重开（九场含 57 卡最大规模均无过载；大概率永不触发）。此前本条为**不做的决定**，不是待办。
> 归宿：本 Note（Q4 已销账：**维持不采纳**，证据在案；复议条件见首段与 §验收）。
