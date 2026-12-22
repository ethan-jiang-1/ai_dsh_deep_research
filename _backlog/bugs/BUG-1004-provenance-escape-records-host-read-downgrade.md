---
status: 修复落地
severity: P0
opened: 2026-12-22
source: contract
---

# BUG-1004：provenanceOf 将越界/无效 local-file 写入 prov.records——读取宿主任意文件并将缺语料降级为 INFO

> 严重级别：P0｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C6（RE-51 / RE-31）：构造 `provenance/e1.json` 含 `path: "../../etc/hosts"` 调 `provenanceOf` 并走读 `evidence-audit-core.ts:417-429`；tmpdir 动态复现。

## 症状

`provenanceOf` 检出穿越/越界/缺字段/hash 不符后仍把记录塞进 `prov.records`。随后 `evidence-audit-core.ts:419` 用裸 `join(bundleDir, r.path)` 直接读取并哈希宿主文件 `/etc/hosts`，且 `:423` 用 `prov.records.size > 0` 把 `corpus.windowFiles === 0` 从 `MAJOR` 降级为 `INFO`。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/可用性主路径，须优先处理
- 表面 / 边界：run-gates（checks/lib/gates/provenance.ts · evidence-audit-core.ts） / ② 行为
- DSH 不变量：fail-loud — 无效/越界 provenance 记录不得进入有效集或降级审计严重度
- 触及面：门禁与验收合同
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — tmpdir 写 `provenance/e1.json` 后直调 `provenanceOf`

```text
// provenance/e1.json: { kind:'local-file', path:'../../etc/hosts', sha256:'0'.repeat(64), retrieved_at:'2026-12-01', channel:'local' }
const p = provenanceOf(bundle)
// Actual:   recordsSize=1, findings=2, firstPath='../../etc/hosts'
// Expected: recordsSize=0 (invalid/escaped record excluded from valid records)
```

## 根因（假设 → 已证）

已证：`checks/lib/gates/provenance.ts:71-86` 收集 `findings` 后未 `continue`，无条件执行 `records.set(id, ...)`；`checks/lib/gates/evidence-audit-core.ts:417-429` 未复用 `resolveContainedPath` 也未区分有效/无效记录数。

## 牵出的失败类

- 同机制第 1 次（校验产出 finding 但未从可信集合剔除）｜处置：类修。

## 修法

仅当记录通过全部校验（含 `resolveContainedPath`、非 symlink、required 字段齐备、hash 一致）才写入 `prov.records`；`evidence-audit-core` 对 `local-file` 读取也强制走 `resolveContainedPath`。

## 修复判据

- `path: "../../etc/hosts"` 与缺 `retrieved_at`/`channel` 的记录不进入 `prov.records`，不触发对 bundle 外文件读取，且 `corpus.windowFiles === 0` 保持 `MAJOR`。
- 负控：bundle 内合法 `local-file` 且 sha256 匹配仍正常计入 `validLocal`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/provenance.ts",
    "checks/lib/gates/evidence-audit-core.ts",
    "tests/run/gates/provenance.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/provenance.spec.ts -t BUG-1004",
    "exit": 1,
    "output": "AssertionError: 越界 local-file 不得进入 prov.records (1 !== 0)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/provenance.spec.ts -t BUG-1004",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/provenance.spec.ts"
  }
}
```
