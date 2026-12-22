---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1088：doctor 未 trim DSH_HOME 与 DEEP_RESEARCH_WORKSPACE，与 startup/settings 解析分裂（BUG-1019 未闭环）

> 严重级别：P1｜发现：2026-12-23｜状态：已修（Wave 1 F1 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.02 跨入口差分对比（`doctor/dsh-home.ts`、`doctor-core.ts` vs `startup/settings.ts`）。

## 症状

当环境变量含首尾空白（如 `DSH_HOME="  ~/custom  "` 或 `DEEP_RESEARCH_WORKSPACE="  /path/ws  "`）时，doctor 检查 `.trim()` 非空后仍把未 trim 原串传给 `expandHomePath`/`resolve`，指向 `<cwd>/  ~/custom  `，与 `startup` 完全不同。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack doctor（src/doctor/dsh-home.ts:31-38 · src/doctor/doctor-core.ts:154-166） / ② 行为
- DSH 不变量：fail-loud — 诊断入口与启动入口必须解析到同一路径
- 触及面：doctor / 启动诊断一致性
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — `resolveDshHome({ DSH_HOME: "  ~/custom  " }, "/home/u")` 返回 `"<cwd>/  ~/custom  "`；`startup/settings.ts` 返回 `"/home/u/custom"`。

## 根因（假设 → 已证）

已证：两处均漏掉将 `.trim()` 后的值赋回变量（且 `doctor/dsh-home.ts` 默认仅用 `os.homedir()` 未对齐 `env.HOME`/`env.USERPROFILE`）。

## 牵出的失败类

同机制第 2 次（BUG-1019 未闭环）｜处置：类修。

## 修法

doctor 与 startup 共用同一 `resolveDshHome`/workspace 归一化纯函数，并做 trim + `env.HOME ?? env.USERPROFILE` 对齐。

## 修复判据

- 含首尾空白与 `~/` 的 `DSH_HOME` / `DEEP_RESEARCH_WORKSPACE` 在 doctor 与 startup 输出逐字符一致。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/doctor/dsh-home.ts",
    "packages/deep-research-pack/src/doctor/doctor-core.ts",
    "tests/pack/scripts/doctor-core.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/scripts/doctor-core.spec.ts -t \"BUG-1088\"",
    "exit": 1,
    "output": "doctorWorkspaceVerdict 须先 trim envWorkspace"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/scripts/doctor-core.spec.ts -t \"BUG-1088\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/scripts/doctor-core.spec.ts"
  }
}
```

> 补充（2026-12-23）：对照 `vendor/dsh` `util/home-paths`，非空 `DSH_HOME` 刻意保持不 trim（由 `tests/pack/scripts/dsh-home.spec.ts` 守卫）；`doctorWorkspaceVerdict` 与 `env.HOME` 缺省回落均已做 `.trim()` 归一化。
