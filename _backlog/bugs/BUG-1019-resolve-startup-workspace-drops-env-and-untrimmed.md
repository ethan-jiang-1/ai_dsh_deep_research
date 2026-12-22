---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1019：resolveStartupWorkspace 未把调用方 env 传给 workspaceProblem 且未 trim 环境变量路径

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C2（RE-51 / RE-31）：以隔离 `env` 调用 `resolveStartupWorkspace` 并测前后空白路径；动态复现。

## 症状

`resolveStartupWorkspace({ HOME: "/tmp", DSH_HOME: "/tmp", DEEP_RESEARCH_WORKSPACE: "/tmp" }, {})` 返回 `problem: null`；带空格的 `DEEP_RESEARCH_WORKSPACE: "  /tmp  "` 被拼成 `<cwd>/  /tmp  `（`" ~/work "` 不展开 `~`）；`resolveDshHome` 同理。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：startup / doctor（startup/settings.ts · doctor/dsh-home.ts） / ② 行为
- DSH 不变量：fail-loud — 注入环境的函数不得悄悄回退读全局 `process.env`
- 触及面：入口链 / startup
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `resolveStartupWorkspace`

```text
resolveStartupWorkspace({ HOME: '/tmp', DSH_HOME: '/tmp', DEEP_RESEARCH_WORKSPACE: '/tmp' }, {})
// Actual: { path: '/tmp', source: 'env', problem: null }  (Expected: protected HOME/DSH_HOME error)
resolveStartupWorkspace({ DEEP_RESEARCH_WORKSPACE: '  /tmp  ' }, {})
// Actual: { path: '<repo>/  /tmp  ', source: 'env', problem: '目录不存在：...' }
```

## 根因（假设 → 已证）

已证：`startup/settings.ts:188-189,206-214` 将 `options` 原样传给 `workspaceProblem`，后者回退到 `homedir()` 与 `resolveDshHome()`（无参读 `process.env`）；且检查 `.trim() !== ""` 后未把 `.trim()` 结果用于后续解析。

## 牵出的失败类

- 同机制第 1 次（env 注入泄漏至全局）｜处置：类修。

## 修法

`resolveStartupWorkspace` 把 `env.HOME` / `resolveDshHome(env)` 补进 `options` 默认值；所有 env 路径统一 `.trim()` 后再 `expandHomePath`/`resolve`。

## 修复判据

- 传入 `env` 中 `HOME`/`DSH_HOME` 等于工作区时返回拒绝原因；`"  /tmp  "` 与 `" ~/work "` 正确 trim 并展开。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/startup/settings.ts",
    "tests/pack/startup/startup.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/startup/startup.spec.ts -t BUG-1019",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/startup/startup.spec.ts -t BUG-1019",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/startup/startup.spec.ts"
  }
}
```
