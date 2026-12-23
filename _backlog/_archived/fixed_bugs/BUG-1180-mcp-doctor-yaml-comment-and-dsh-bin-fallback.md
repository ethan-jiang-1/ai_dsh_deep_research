---
status: 已修
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1180：mcp/doctor.ts 将 # 注释误判为有效密钥、无效 DSH_BIN 静默回退 PATH

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 诊断假绿探索（Node v24.23.0 动态复现）

## 症状
`.credentials.yaml` 仅含 `DEEPSEEK_API_KEY: # unset yet` 时，`runDoctor` 报告 `credentials: ok: true`；`DSH_BIN` 显式指向不存在路径时静默回退 `PATH` 上的 `dsh` 报绿；`--probe-mock` 异常路径漏调 `service.dispose()`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：mcp / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-parsegap-yaml；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 临时目录实测
边界：mcp / ② 行为
写入 `DEEPSEEK_API_KEY: # unset yet\n` 至 `.credentials.yaml` 并传 `env: { DSH_BIN: "/nonexistent/dsh-xyz", PATH: process.env.PATH }`，调 `runDoctor` 返回 `ok: true, exitCode: 0`。

## 根因（假设 → 已证）
`mcp/src/doctor.ts:266-268` 用 `/\s#/` 截注释却因冒号后仅 1 空格匹配后残留或逻辑误判；`:304-306` 在 `existsSync(env.DSH_BIN)` 为假时落入 `PATH` 查找；`:494` `service.dispose()` 不在 `finally` 中。
根因证据：Node v24.23.0 动态复现：`runDoctor` 返回 `{"ok":true,"exitCode":0,...,"id":"dsh-binary","ok":true,...,"id":"credentials","ok":true}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-980/1089）｜处置：类修 — 复用严格凭据判定与显式 `DSH_BIN` fail-closed

## 修法
复用 `doctor/credentials-status.ts` 或严格 YAML 解析；显式设置 `DSH_BIN` 但不存在/不可执行直接报 fail；将 `service.dispose()` 放入 `finally`。

## 修复判据
`DEEPSEEK_API_KEY: # unset yet` 与 `DSH_BIN=/nonexistent/dsh` 均返回 `ok: false`；`--probe-mock` 抛错仍执行 `dispose()`。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/doctor.ts",
    "mcp/tests/unit/round7-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-wave4.spec.ts -t \"BUG-1180\"",
    "exit": 1,
    "output": "AssertionError: YAML comment treated as API key"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-wave4.spec.ts -t \"BUG-1180\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/round7-wave4.spec.ts"
  }
}
```
