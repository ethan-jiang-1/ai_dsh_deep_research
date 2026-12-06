---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-681：silent-zone-core 的 defaultReadLogOf 只扫两层目录，导致 --sessions 指向单层会话目录时 run-accept.e2e 报 UNATTESTED

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — defaultReadLogOf 兼容单层 --sessions 扫描路径并保 UNATTESTED 负控，去向：none — 局部寻址一致性修复，审查：agent（2026-12-07）

## 症状

运行 nightly 回归 `node checks/smoke/run-accept.e2e.mjs` 在场景 ① 即失败（exit 1）：
- `FAIL silent-zone-audit 预检（静默区零播报） exit=2`
- 输出：`· sess | N/A 绑定会话日志不可读——按无证据处理，不静默放行`
- `silent-zone-audit — drt_x: UNATTESTED — 绑定 lead 会话 1 个日志不可读`

## 分诊与授权

- 严重级：P1 — nightly CI 交付验收回归 `run-accept.e2e` 红灯，且用户/脚本以 `--sessions <project-group-dir>` 调 `silent-zone-audit` / `run-accept` 时误判不可读
- 表面 / 边界：run-gates lib（`checks/lib/gates/silent-zone-core.mjs`） / ② 行为（单测 + 真 CLI `run-accept.e2e`）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — `checks/lib/gates/silent-zone-core.mjs` 属运行验收核心判据，修复须保留「真不可读仍判 UNATTESTED」的 fail-closed 负控
- 授权：等人拍板（触及验收判据，先立卡留证）
- 批：none

## 复现

复现状态：稳定 — 单命令 100% 稳定复现（exit 1）
边界：run-gates 真 CLI（`checks/smoke/run-accept.e2e.mjs`）

```sh
node checks/smoke/run-accept.e2e.mjs
```

## 根因（已证）

- `checks/lib/gates/silent-zone-core.mjs:208` 先用 `scanWitnessLogs(sessionsRoot, bare, { readLog })` 递归发现绑定会话（支持 1 层 `<sessionsRoot>/<sessionId>/session.v4.jsonl` 与 2 层 `<sessionsRoot>/<group>/<sessionId>/session.v4.jsonl`），得到 `{ sessionId: 'sess' }`；
- 随后 `defaultReadLogOf`（`silent-zone-core.mjs:275-282`）调用 `findSessionDir(sessionsRoot, sessionId)`（`checks/lib/shared/session-log.mjs:70-79`），该函数只检查两层路径 `join(sessionsRoot, group, form)`，从未检查直属单层路径 `join(sessionsRoot, form)`；
- `run-accept.e2e.mjs:61-62` 将会话写在 `join(TEMP, 'sessions', slug, 'sess', 'session.v4.jsonl')` 并传入 `--sessions join(TEMP, 'sessions', slug)`，于是 `scanWitnessLogs` 发现了 `sess`，但 `defaultReadLogOf` 返回 `null`，触发 `UNATTESTED`。
- 根因证据：实跑输出 `· sess | N/A 绑定会话日志不可读` 与源码 `session-log.mjs:70-79`、`silent-zone-core.mjs:275-282` 逐行互证。
- DSH 不变量：不适用（本仓内部两处会话目录查找语义不一致）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 统一 `scanWitnessLogs` 返回的定位信息（或让 `defaultReadLogOf` 在 `findSessionDir` 之外/内部显式支持已发现的精确 `logPath` 或单层直属 `<sessionsRoot>/<sessionId>`）。

## 修法

优先让 `scanWitnessLogs` 绑定会话结果保留已验证的物理路径（或在 `defaultReadLogOf` 优先使用 `scan` 命中的 `logPath` / 回退检查单层 `join(sessionsRoot, form)`），避免同一目录树被两套不同深度的寻址函数各扫一遍产生分歧；同步在 `tests/run/gates/silent-zone-core.spec.mjs` 补 1 层目录正例与真缺失/坏文件 `UNATTESTED` 负控。

## 修复判据

1. `tests/run/gates/silent-zone-core.spec.mjs` 新增 1 层 `--sessions` 目录正例（PASS / RED 正常判出）+ 日志确实不可读仍返 `UNATTESTED` 负控；
2. `node checks/smoke/run-accept.e2e.mjs` 退出 0 全绿；
3. `pnpm test` 保持全绿。

## 修复关联

- 落地：`scanWitnessLogs` 在 `boundSessions` 保留已扫描的物理 `logPath`，`silent-zone-core` `defaultReadLogOf` 优先走 `findSessionDir`，单层目录回落 `scannedLogPath`；真不可读仍 fail-closed 判 `UNATTESTED`。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/node-gate-session-gates.mjs",
    "checks/lib/gates/silent-zone-core.mjs",
    "tests/run/gates/silent-zone-core.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --test tests/run/gates/silent-zone-core.spec.mjs",
    "exit": 1,
    "output": "AssertionError: 单层会话目录不应误判 UNATTESTED: UNATTESTED !== PASS"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --test tests/run/gates/silent-zone-core.spec.mjs && node checks/smoke/run-accept.e2e.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/silent-zone-core.spec.mjs"
  }
}
```
