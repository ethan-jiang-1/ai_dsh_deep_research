---
status: 已修
severity: P2
opened: 2026-11-18
---

# BUG-295：client-load 的角色选择器只断言四个研究角色，method-editor（D37）不在断言内

> 严重级别：P2 ｜ 发现：2026-11-18 ｜ 状态：已修（2026-11-18）— 结论：client-load 选择器断言含 Method Editor；去向：implemented — [批 Note](../../../notes/implemented/bug-fix/2026-11-18-low-confidence-20-round2.md)；审查：agent — 红证回放 + 全量 verify/test/pack.e2e
>
> 探索轮 = [低置信区 20 卡（第 7 轮）](../settled_issues/2026-11-18-low-confidence-20-round2.md)。

## 症状

client-load 注释/断言是“四个 Deep Research preset 连续相邻”；method-editor 是第五个 preset（D37），角色选择器/驾驶舱没有它的断言。

## 根因（已证）

角色集事实源是 presets/，入口测试仍写死四个。

## 复现

复现状态：稳定（读码/临时 fixture/局部脚本）。

```sh
# 证据见本卡症状与当前源码；临时验证只读，不改仓库
```

## 修法

1. 为该字段/入口补判据或缓存身份；
2. 加正反控与旧场/迁移豁免；
3. 与同类字段共用单一正本。

## 修复判据

- 该缺口有正反控；旧场/合法路径不误伤；
- `pnpm verify` / `pnpm test` 绿。

## 修复落地（2026-11-18）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/role-picker.mjs",
    "checks/smoke/client-load.entry.mjs",
    "tests/checks/harness/role-picker.test.mjs"
  ],
  "red": {
    "command": "node --test tests/checks/harness/role-picker.test.mjs",
    "exit": 1,
    "output": "not ok 1 - 角色选择器：缺 Method Editor → 红（BUG-295）"
  },
  "green": {
    "command": "node --test tests/checks/harness/role-picker.test.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/harness/role-picker.test.mjs"
  }
}
```
