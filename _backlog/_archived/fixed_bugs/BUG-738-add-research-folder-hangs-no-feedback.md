---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-738：「添加研究目录…」无限挂起且零反馈

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：workspace-boot pickDirectoryPath / sidebar add folder

## 症状

POST /api/directoryPicker/pick 发出后 6s+ 无响应；无 dialog/alert/notice/spinner，菜单直接关闭；BUG-644 的 in-app browse fallback 只在特定 throw 时触发，挂起时不触发。

## 复现

sb-addfolder2：全部空间 → 添加研究目录…；重复 3 次。

## 根因（已证）

`pickDirectoryPath()` 无超时；host 宣称 native 但不回包时 Promise 永久 pending，fallback 永远到不了。

## 修法

给 pick 加有界超时/取消，超时后开 in-app 浏览或显式错误；菜单项显示 busy。

## 修复判据

picker 不响应时 ≤N 秒出现 browse 或可见错误，不再静默挂起。

## 证据

runtime/exploratory/shots/sb-addfolder2-1280x800.json；sbS1-after-add.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/workspace-boot.ts",
    "packages/deep-research-pack/src/client/apply.ts",
    "tests/cockpit/client/workspace-boot.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/workspace-boot.spec.ts --test-name-pattern \"BUG-738\"",
    "exit": 1,
    "output": "picker 永不回包时 chooseWorkspace 永不 settle"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/workspace-boot.spec.ts"
  }
}
```
