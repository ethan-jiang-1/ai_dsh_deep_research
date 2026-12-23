---
status: 已修
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1142：guards/index.ts resolveAgentPreset 对空串 "" 短路回退链导致守卫全失灵

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51 双投影漂移对照 `host/assembly-preset.ts`（Node v24.23.0 动态复现）

## 症状
当 `agentPresets.composedPreset()` 或 `presetForSession()` 返回空串 `""` 时，`guards/index.ts` 的 `resolveAgentPreset` 停止回退到 `session.header.agentPreset`，使 `critic-readonly`、`method-editor-readonly` 与 `team-channel` 全部 fail-open 放行。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：host plugin / ③ 注册
- DSH 不变量：registrations are effects
- 触及面：pack 公共行为 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F3-guard-bypass；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 动态挂载 `guards/index.ts`
边界：host plugin / ③ 注册
挂载 `guards/index.ts`，注入 `agentPresets: { composedPreset: () => "" }`，以 `agent.session.header.agentPreset = "critic"` 写 `drt_demo/evidence/e1.md`（或 `method-editor` 写 `drt_demo/findings.md`），均返回 `undefined`（放行）。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/guards/index.ts:185-194` 使用 `??` 连接 fallback，仅跳过 `null`/`undefined` 而未像 `host/assembly-preset.ts:42-50` 那样跳过 `""`。
根因证据：Node v24.23.0 动态复现：`C4 critic: undefined`、`C4 method-editor: undefined`。
DSH 不变量：违反 registrations are effects。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1111）｜处置：类修 — 与 `host/assembly-preset.ts` 复用同一 `resolveEffectiveAgentPreset`

## 修法
删掉 `guards/index.ts` 重复实现，直接调用 `host/assembly-preset.ts` 的规范解析器（过滤空串与空白）。

## 修复判据
`composedPreset()` 返回 `""` 或 `"  "` 时仍回退 `presetForSession`/`header.agentPreset`，critic 与 method-editor 越权写入均被拦截。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/contracts/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1142\"",
    "exit": 1,
    "output": "AssertionError: empty string short-circuited"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1142\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-p0.spec.ts"
  }
}
```
