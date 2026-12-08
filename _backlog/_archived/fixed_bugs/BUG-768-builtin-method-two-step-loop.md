---
status: 已修
severity: P2
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-768：内置方法「以此为基础开始」需要点两次，第一次只回到同页 source 选择

> 严重级别：P2｜发现：2026-12-09｜状态：已修（探索性第 5 轮 P2 收口）｜表面：builtin-method-two-step-loop

## 症状

内置方法预览 →「以此为基础开始」→ 又落到 source 选择页且同一 builtin 已选中 → 再点一次才进访谈；第一击看起来像没生效。

## 复现

真实通道/组件布局；证据见 `runtime/exploratory/findings/` 与 `shots/`。

## 根因（已证）

applyBuiltinReference 只设置 selectedBuiltinSource 并 setWorkbenchStage('source')，没有预填草稿；真正预填在第二次 startBuiltinSource。

## 修法

applyBuiltinReference 直接调用 startBuiltinSource(entry)：预填 sections、进入 interview；source 选择页仍保留给「从零开始/从 run 开始」。

## 修复判据

一次点击「以此为基础开始」即进入访谈并带预填 sections；从零/run 路径不受影响。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/useDraftState.ts",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-768\"",
    "exit": 1,
    "output": "BUG-768 修复前断言失败"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  }
}
```
