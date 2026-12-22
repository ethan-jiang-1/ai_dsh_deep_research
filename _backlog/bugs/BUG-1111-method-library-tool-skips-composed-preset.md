---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1111：method-library-tool.requireAuthorizedSession 漏调 agentPresets.composedPreset(agent.ctx)，与守卫身份判定分裂

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.02 跨层身份对比（`method-library-tool.ts` vs `guards/index.ts` & `assembly-preset.ts`）。

## 症状

在组合/重绑上下文下，`composedPreset(agent.ctx)` 与 `presetForSession`/`header.agentPreset` 不一致时，`method-library-tool` 鉴权结论与 `guards` / prompt 装配背离。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack host tool（src/method-library-tool.ts:131-139） / ② 行为
- DSH 不变量：fail-loud — 所有权限判定必须使用唯一预设解析顺位
- 触及面：pack 公共行为 / 授权一致性
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：未复用 `guards/index.ts` 与 `host/assembly-preset.ts` 的 `composedPreset ?? presetForSession ?? header.agentPreset` 解析链。

## 牵出的失败类

同机制第 2 次（身份双源）｜处置：类修。

## 修法

抽出共享 `resolveEffectiveAgentPreset(ctx, agent)` 供 `guards`、`assembly-preset`、`method-library-tool` 三处共用。

## 修复判据

- 当 `composedPreset` 返回非预期角色时，`method-library-tool` 与 `guards` 一致拒绝越权调用。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/method-library-tool.ts",
    "tests/pack/contract/method-library-tool-defaults.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1111\" tests/pack/contract/method-library-tool-defaults.spec.ts",
    "exit": 1,
    "output": "composedPreset=critic did not reject when presetForSession=lead"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1111\" tests/pack/contract/method-library-tool-defaults.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/method-library-tool-defaults.spec.ts"
  }
}
```
