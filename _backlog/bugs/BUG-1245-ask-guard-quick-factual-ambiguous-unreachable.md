---
status: 排查中
severity: P2
opened: 2026-12-27
source: contract
---

# BUG-1245：HITL2 守卫多 bundle fail-closed 抢在 quick_factual 豁免之前：fail-closed 场景下豁免不可达，与注释 «显式不拦截» 矛盾

> 严重级别：P2｜发现：2026-12-27｜状态：排查中


## 抓法
contract 纯判据核：`probe-09-askguard-multibundle.ts`（多 bundle + question.md quick_factual → 仍被 ambiguous 拒）。

## 症状
`listDrtBundlesSync` 返回两个 bundle，question.md 的 Research Type 为 quick_factual，HITL2 参数齐全
（id hitl2_delivery / timeout -1 / options）→ 返回 `多个 drt_* bundle，且当前会话没有可定位的写绑定`。
policy.ts:988 的注释「显式不拦截：…quick_factual…」在 ambiguous 分支不可达——
1031-1033 的 early return 在读 question.md 之前。

## 分诊与授权
- 严重级：P2 — 少见的 quick_factual + 多 bundle + 无写绑定组合会被误挡。
- 表面 / 边界：pack guards / ① 判据核
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — ask_user_question 守卫
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

## 复现
复现状态：稳定 — probe-09 第一行输出即该错误；`files` 含两份 `question.md` = `## Research Type\nquick_factual\n`。

## 根因（假设 → 已证）
`policy.ts:1030-1043`：ambiguous 判断（1031-1033）位于 quick_factual 检查（1037-1041）之前；
且 ambiguous 时无法定位目标 bundle 的 question.md → 设计上无法安全读 quick 标志。
根因证据：probe-09 输出 + 代码顺序。

## 牵出的失败类
- 同机制第 1 次｜处置：实例修（明确文档：fail-closed 覆盖 quick_factual；或允许候选中全部 quick 时放行）。
### 修法
要么改注释说明 quick_factual 在 ambiguous 下同样 fail-closed（文档契约统一），
要么在「所有候选 question.md 均 quick_factual」时放行；不要留注释与逻辑打架。

## 修复判据
多 bundle 全 quick_factual 的 HITL2 → 放行（或注释/文档改成明确拦截并同步）；
standard 的 ambiguous 仍拒；单 bundle 的 quick 行为不变。
