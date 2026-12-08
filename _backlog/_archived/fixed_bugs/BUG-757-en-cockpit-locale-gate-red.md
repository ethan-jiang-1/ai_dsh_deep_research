---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-757：EN `cockpit-locale` 真浏览器门禁 3/8（S29/S30 5 红）

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：checks/smoke/cockpit-locale.entry.ts / helpers

## 症状

`node --import tsx/esm checks/smoke/cockpit-locale.entry.ts` 在 EN 下：S29 页面不可达、en 1 evidence file、S30 Settings 未打开、ContextMeter 命中 0、Methods & Preferences tab 不可读；exit 1。

## 复现

runtime/exploratory/cockpit-locale.log（3/8 PASS）。

## 根因（已证）

待分诊：helpers 仍假设原生 sidebar settings 槽/旧 ContextMeter DOM/工作台入口；部分是门禁陈旧（测试域），部分是 EN 标签被裁（产品域，见 747）。

## 修法

逐项分诊：更新 helper 到 pack 替换侧栏后的真实入口；ContextMeter 选择器若上游删除则退役补丁并更新判据；EN tab 修复后重跑；S29 状态页签复现。

## 修复判据

EN 门禁全绿且零 pageerror；每项失败都有归因。

## 证据

runtime/exploratory/cockpit-locale.log

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/playwright.ts",
    "checks/lib/harness/browser-tripwire.ts",
    "checks/smoke/client-load.entry.ts",
    "checks/smoke/cockpit-locale.entry.ts",
    "tests/run/harness/browser-tripwire.spec.ts"
  ],
  "red": {
    "command": "node --import tsx/esm checks/smoke/cockpit-locale.entry.ts",
    "exit": 1,
    "output": "cockpit-locale 3/8 PASS（S29 页面不可达 + __name）"
  },
  "green": {
    "command": "pnpm test && node --import tsx/esm checks/smoke/cockpit-locale.entry.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/harness/browser-tripwire.spec.ts"
  }
}
```
