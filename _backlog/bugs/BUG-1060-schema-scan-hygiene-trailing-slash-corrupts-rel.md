---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1060：schema-scan hygieneOf 用 bundleDir.length + 1 切相对路径——尾斜杠 drt_foo/ 漏扫且误扫根文件

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C6（RE-51 / RE-31）：传入 `bundleDir` 与 `bundleDir + "/"` 对拍 `hygieneOf`；tmpdir 动态复现。

## 症状

传 `drt_foo/` 时 `rel` 被切成 `"vidence/e1.md"`、`"vidence/extra.json"`、`"udit.md"`：`evidence/extra.json` 漏扫，`audit.md` 被误扫成 `"udit.md"` 报红，且 `stripEvidenceVerbatimQuotes` 失配。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：run-gates（checks/lib/gates/schema-scan-core.ts） / ② 行为
- DSH 不变量：fail-loud — 门禁结果不得受 CLI 尾斜杠（Tab 补全）影响
- 触及面：门禁与验收合同
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — tmpdir 动态复现

```text
hygieneOf(bundle)       // ["evidence/e1.md 含绝对路径（D28 新 run 禁）","evidence/extra.json 含绝对路径（D28 新 run 禁）"]
hygieneOf(bundle + '/') // ["udit.md 含绝对路径（D28 新 run 禁）","vidence/e1.md 含绝对路径（D28 新 run 禁）"]
```

## 根因（假设 → 已证）

已证：`checks/lib/gates/schema-scan-core.ts:200-215` 用 `p.slice(bundleDir.length + 1)` 而非 `relative(bundleDir, p)`。

## 牵出的失败类

- 同机制第 1 次（手写路径切片）｜处置：类修。

## 修法

改为 `relative(bundleDir, p).replaceAll("\\", "/")`。

## 修复判据

- `hygieneOf(bundle)` 与 `hygieneOf(bundle + "/")` 输出逐项完全一致。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/schema-scan-core.ts",
    "tests/run/gates/schema-scan.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/schema-scan.spec.ts -t BUG-1060",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/schema-scan.spec.ts -t BUG-1060",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/schema-scan.spec.ts"
  }
}
```
