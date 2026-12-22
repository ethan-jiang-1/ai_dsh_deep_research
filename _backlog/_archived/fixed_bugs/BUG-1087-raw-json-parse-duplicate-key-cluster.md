---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1087：pack 与 mcp 多处权威 JSON 解码器仍使用裸 JSON.parse（重复键走私与 revision 1e100）

> 严重级别：P1｜发现：2026-12-23｜状态：已修（Wave 1 F1 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.02 ParseGap 全仓 grep 排查 + node 当场复现。

## 症状

`defaults/command.ts:171`、`research-defaults.ts:232,250`、`method-library-operation.ts:23,58`、`startup/settings.ts:110`、`doctor-core.ts:131` 及 `mcp/src/{http-server,service,sdk-client,stdio-client}.ts` 仍直调裸 `JSON.parse`，重复键静默后值覆盖；`parseDefaults` 另放行 `revision: 1e100`（丢精度破 CAS）。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack + mcp（多处权威解码器） / ② 行为
- DSH 不变量：fail-loud — 与 `json-strict.ts` 单一事实源对齐，拒绝重复/转义重复键与非安全整数
- 触及面：pack 公共行为 / mcp 公共行为
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — `parseDefaults('{"effort":"quick","effort":"deep","revision":1e100}')` 实测 `problems: []`、`revision: 1e+100`；`parseMethodLibraryCommand` 对双 `name` 静默取 `"evil"`。

## 根因（假设 → 已证）

已证：Round 5 `dfbf98dc` 仅迁移了部分文件，未加静态门禁封禁新增/残留权威面裸 `JSON.parse`。

## 牵出的失败类

同机制第 3 次（联动 BUG-1081）｜处置：类修。

## 修法

权威 JSON 解码全部收口至 `parseStrictJson`；`research-defaults.ts` 的 `revision` 改用 `Number.isSafeInteger`；MCP HTTP 在缓冲后进入 `@modelcontextprotocol/server` 前执行重复键预检。

## 修复判据

- 上述各入口对重复键、Unicode 转义重复键与 `revision: 1e100` 均显式拒收。
- 建议同批增加 `no-raw-json-parse` 静态棘轮守卫。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/research-defaults.ts",
    "packages/deep-research-pack/src/defaults/command.ts",
    "packages/deep-research-pack/src/lib/method-library/method-library-operation.ts",
    "packages/deep-research-pack/src/startup/settings.ts",
    "packages/deep-research-pack/src/doctor/doctor-core.ts",
    "tests/pack/defaults/research-defaults.spec.ts",
    "tests/pack/defaults/defaults-command.spec.ts",
    "tests/pack/startup/startup.spec.ts",
    "tests/pack/scripts/doctor-core.spec.ts",
    "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/defaults/research-defaults.spec.ts tests/pack/defaults/defaults-command.spec.ts tests/pack/scripts/doctor-core.spec.ts -t \"BUG-1087\"",
    "exit": 1,
    "output": "重复键必须报 problem"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/defaults/research-defaults.spec.ts tests/pack/defaults/defaults-command.spec.ts tests/pack/scripts/doctor-core.spec.ts tests/pack/startup/startup.spec.ts -t \"BUG-1087\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/defaults/research-defaults.spec.ts"
  }
}
```

> 补充（2026-12-23）：MCP 侧残留裸 `JSON.parse`（`service.ts`、`http-server.ts`、`sdk-client.ts`、`stdio-client.ts`）已在 Wave 4 `e847164b` 复用 `dsh-deep-research-pack/domain` 的 `parseStrictJson` / `duplicateJsonKeyOf` 收口，并落地 `no-raw-json-parse` 静态棘轮。
