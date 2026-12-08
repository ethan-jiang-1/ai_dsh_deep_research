---
status: 已修
severity: P0
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-727：`pinBrowserClock` 注入函数在页面内引用 tsx/esbuild 的 `__name`，真浏览器入口 `client-load.entry` 直接崩溃

> 严重级别：P0｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：checks/lib/harness/{playwright,browser-tripwire}.ts / 真浏览器 L0 门禁

## 症状

`node --import tsx/esm checks/smoke/client-load.entry.ts` 在启动阶段抛 `page.evaluate: ReferenceError: __name is not defined`（`installPinnedDateProxy`），退出 1；修复前 CI/本地均无法完成驾驶舱真浏览器门禁。

## 复现

source tools/env.sh && node --import tsx/esm checks/smoke/client-load.entry.ts → 失败现场 runtime/smoke-workspace/client-load-*；日志 runtime/exploratory/client-load.log。

## 根因（已证）

tsx/esbuild 的 keepNames 会给 `installPinnedDateProxy` 内的具名函数/方法注入 `__name(...)`；Playwright 只序列化函数源码，页面上下文没有该 helper。

## 修法

改为用**字符串脚本**（`pinnedDateProxyScript(offset)`）注入 `addInitScript`/`evaluate`，字符串不经转译；保留函数版供 Node 单测；增加回归测试断言脚本不含 `__name` 且在独立 vm 上下文可安装 Date 代理。

## 修复判据

1) 新单测先红（脚本含 `__name` 或 vm 安装失败→红），修复后绿；2) `client-load.entry` 不再在启动阶段崩；3) `pnpm test` 与 `pnpm typecheck` 绿。

## 证据

runtime/exploratory/client-load.log；`tests/run/harness/browser-tripwire.spec.ts`

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/playwright.ts",
    "checks/lib/harness/browser-tripwire.ts",
    "checks/smoke/client-load.entry.ts",
    "tests/run/harness/browser-tripwire.spec.ts"
  ],
  "red": {
    "command": "node --import tsx/esm checks/smoke/client-load.entry.ts",
    "exit": 1,
    "output": "page.evaluate: ReferenceError: __name is not defined"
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
