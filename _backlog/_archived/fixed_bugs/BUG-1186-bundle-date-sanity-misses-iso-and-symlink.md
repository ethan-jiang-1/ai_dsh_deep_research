---
status: 已修
severity: P1
opened: 2026-12-23
source: gate
---

# BUG-1186：bundle-date-sanity 仅认纯 YYYY-MM-DD，漏检 ISO 未来时间戳与 symlink 证据卡

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 格式变异探索（Node v24.23.0 临时目录实测）

## 症状
证据卡 frontmatter 写 `retrieved_at: 2099-12-31T12:00:00Z` 时，`futureDateFindings` 返回空数组 `[]`（误判 PASS）；同时忽略 BOM、`* ` 列表与 symlink 证据卡。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：run-gates / L0
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-gate-false-green；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 临时目录实测
边界：run-gates / L0
写入 `evidence/e1.md` 含 `retrieved_at: 2099-12-31T12:00:00Z`，调用 `futureDateFindings(bundleDir)` 返回 `[]`。

## 根因（假设 → 已证）
`checks/lib/gates/bundle-date-sanity.ts:12,24-27,31-37,62-75` 的 `DATE` 正则硬锚结尾 `$` 拒绝时间尾缀；`walkMd` 仅看 `isFile()` 忽略 symlink；日志扫描未调 `stripBom` 且仅认 `- `。
根因证据：Node v24.23.0 动态复现：`[]`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 复用 ISO 日期解析与 BOM/symlink 安全扫描

## 修法
支持提取 ISO-8601 前缀日期（校验真实日历有效），`stripBom` 后扫描 `[-*]` 列表，并对 symlink 证据卡显式报错而非静默跳过。

## 修复判据
`2099-12-31`、`2099-12-31T12:00:00Z`、BOM 首行、`* 2099-12-31` 均检出未来日期；合法历史日期正常放行。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/bundle-date-sanity.ts",
    "tests/contracts/round7-wave5.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1186\"",
    "exit": 1,
    "output": "AssertionError: expected false to be true"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1186\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave5.spec.ts"
  }
}
```
