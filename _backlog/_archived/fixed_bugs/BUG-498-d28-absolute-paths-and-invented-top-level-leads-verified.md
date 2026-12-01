---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-498：D28 三违约——绝对路径进 leads/leads-verified/evidence 卡 + 白名单外新顶层件

> 状态：已修 — 4 处 home 绝对前缀改 <HOME> 占位；leads-verified.md 按用户选择并入 leads.md（全量引用改指）后删除——schema-scan 由 RED 转「核心 schema 全齐」；守卫 schema-scan.spec 增引文内绝对路径用例 + <HOME> 合规负控（去向：none — 机械修复，审查：agent）（2026-12-01）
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
- 授权：实例修（绝对路径）自授权落地（用户 2026-12-01 批量指示「准备一个一个修」）；白名单收编 = 产品拍板。

## 复现

复现状态：稳定 —同一条命令稳定红：

```text
node checks/run-gates/schema-scan.mjs research-workspace/drt_gaming-gpu-flagship-pick
  → RED：evidence/t2-gap-…、leads-verified.md、leads.md 含绝对路径；未登记顶层条目 leads-verified.md
```

## 根因（假设 → 待证）

绝对路径：lead/analyst 在叙述性文件（leads 方向单元、gap 卡备注）里贴了 bundle 绝对路径——
手册对「证据卡路径写法」有相对路径纪律，但 leads.md 叙述字段没有同等明示，模型把绝对路径
当「写清楚」的礼貌。leads-verified.md：scout 复核产物没有正名位（leads.md 已被 W1.1 占用，
复核产物被模型命名为新顶层件）——**产物形态 vs 白名单**谁让步是产品判断。

## 牵出的失败类

- 绝对路径：D28 违约历史屡发（BUG-044 回执外流是同根因类）；本卡按「叙述文件没人管」收。
- 顶层件发明：第一例（白名单门立卡以来）——观察它是否复发再定类。

## 修法（实例修 + 产品决定）

1. **绝对路径（已落地）**：三文件报错引文里的 home 绝对前缀替换为 `<HOME>` 占位（保留 EPERM
   诊断形态，去掉换机即断前缀）——复跑 schema-scan，三处「含绝对路径」红全部转清。
2. **leads-verified.md 归属（待拍板三选一）**：a) 内容并入 leads.md 对应节后删除（最贴「leads
   分片」语义，改动最大）；b) 移入 `leads/` 目录（白名单允许 leads 目录；注意 leads 分片另有
   登记判据）；c) 白名单收编 `leads-verified.md`（改 schema-scan-core 的 TOP_LEVEL_ALLOWED +
   手册顶层清单同步——触 pack 面）。倾向 a/b（不改合同），随 W3 批请用户定。

## 修复判据

- 报告例（路径面，已满足）：schema-scan 的「含绝对路径」三条转清——同一命令复跑；
- 报告例（白名单面，待拍板后修）：「未登记顶层条目 leads-verified.md」转清；
- 负控：schema-scan 的 ABS_PATH_RE / 白名单判据用例在库（schema-scan.spec），改坏即红。

## 修复落地（路径面，2026-12-01；白名单面待拍板）

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-498-d28-absolute-paths-and-invented-top-level-leads-verified.md",
    "research-workspace/drt_gaming-gpu-flagship-pick/leads.md",
    "research-workspace/drt_gaming-gpu-flagship-pick/leads-verified.md",
    "research-workspace/drt_gaming-gpu-flagship-pick/evidence/t2-gap-nvidia-official-spec-table.md",
    "tests/run/gates/schema-scan.spec.mjs"
  ],
  "red": {
    "command": "node checks/run-gates/schema-scan.mjs research-workspace/drt_gaming-gpu-flagship-pick",
    "exit": 1,
    "output": "evidence/t2-gap-nvidia-official-spec-table.md 含绝对路径（D28 新 run 禁）；leads-verified.md 含绝对路径（D28 新 run 禁）；leads.md 含绝对路径（D28 新 run 禁）（修复前实跑）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/run/gates/schema-scan.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/schema-scan.spec.mjs"
  }
}
```

- 路径面实例修已落地（4 处 `<HOME>` 替换）；schema-scan 复跑：绝对路径三条全清，仅剩
  「未登记顶层条目 leads-verified.md」——归属三选一待拍板（修法②）。
- 白名单面满足前本卡不翻修复落地（判据第二面未闭合）。
