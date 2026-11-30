---
status: 排查中
severity: P2
opened: 2026-12-01
---

# BUG-498：D28 三违约——绝对路径进 leads/leads-verified/evidence 卡 + 白名单外新顶层件

> 状态：排查中 — schema-scan 红证在手；修复未授权（本轮指令 = 报卡）｜严重级：P2
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（schema-scan 契约期 1/1 RED）。

**症状（三件，同场）：**

1. `evidence/t2-gap-nvidia-official-spec-table.md`、`leads.md`、`leads-verified.md` 含**本机绝对
   路径**（D28 新 run 禁绝对路径——回执与语料要可移交）；
2. lead 自创顶层件 **`leads-verified.md`**——D28 顶层白名单没有这个文件名（leads.md 的
   「验证过」变体被当成独立顶层件落盘，review.md 脚注还专门解释了它「在 run 根、不算证据卡」）。

**机械红证（已跑）：**

```text
node checks/run-gates/schema-scan.mjs research-workspace/drt_gaming-gpu-flagship-pick
  drt_gaming-gpu-flagship-pick [契约期 2026-11-30] ✗ RED：evidence/t2-gap-nvidia-official-spec-table.md 含绝对路径（D28 新 run 禁）；
  leads-verified.md 含绝对路径（D28 新 run 禁）；leads.md 含绝对路径（D28 新 run 禁）；
  未登记顶层条目 leads-verified.md（D28 顶层白名单）
```

## 分诊与授权

- 严重级：P2 — 交付可移植性面（绝对路径 = 换机即断）；白名单外顶层件 = schema 契约外发明。
- 表面 / 边界：run bundle 文件 / 真实 run bundle × 机械门。
- DSH 不变量：fail-loud（门如实红）。
- 触及面：a) run 侧修（绝对路径改写 + leads-verified 并回 leads.md 或移子目录）不触面；
  b) 若「leads-verified 是合理产物形态」→ schema 白名单/手册归 top-level 清单的改动触
  文档合同，等人拍板。
- 授权：未授（用户 2026-12-01 指示「有问题就报bug」——报卡不修）。

## 复现

复现状态：稳定 — 同一条 schema-scan 命令稳定红。

## 根因（假设 → 待证）

绝对路径：lead/analyst 在叙述性文件（leads 方向单元、gap 卡备注）里贴了 bundle 绝对路径——
手册对「证据卡路径写法」有相对路径纪律，但 leads.md 叙述字段没有同等明示，模型把绝对路径
当「写清楚」的礼貌。leads-verified.md：scout 复核产物没有正名位（leads.md 已被 W1.1 占用，
复核产物被模型命名为新顶层件）——**产物形态 vs 白名单**谁让步是产品判断。

## 牵出的失败类

- 绝对路径：D28 违约历史屡发（BUG-044 回执外流是同根因类）；本卡按「叙述文件没人管」收。
- 顶层件发明：第一例（白名单门立卡以来）——观察它是否复发再定类。

## 下一步

1. run 侧修：三文件绝对路径改相对；leads-verified.md 去向二选一（并入 leads.md 节 or 白名单
   增补 + 手册 §顶层清单同步——后者等人拍板）；
2. 修复判据：schema-scan 本场转绿 + 白名单用例保持红咬。
