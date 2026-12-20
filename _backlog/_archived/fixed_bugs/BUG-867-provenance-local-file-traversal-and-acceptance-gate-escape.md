---
status: 已修
severity: P1
opened: 2026-12-20
source: contract
---

# BUG-867：`provenance.ts` `local-file`、`node-gate-reader-gate.ts` 与 `acceptance-check.ts` `../` 越界访问

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；新增 resolveContainedPath，给 provenance/reader-gate/acceptance-check 三处路径加 bundle containment（词法+realpath）；去向：none — 机械修复；审查：通过 — agent 自审，三 spec 29 passed）

## 抓法
读 `checks/lib/gates/provenance.ts` 的 local-file 路径处理、`node-gate-reader-gate.ts` 与 `acceptance-check.ts` 的路径拼接；用临时 node 脚本在 tmp bundle 写 `provenance/e1.json` 的 `path:"../outside_secret.txt"` + 对应 sha，调用 `provenanceOf` 观察 records 成功且 findings 为空。

## 症状
三处只拒绝对路径前缀或完全不做包含检查，`../` 可逃出 `bundleDir`；provenance 的 local-file 会读取并哈希 bundle 外文件，acceptance / reader-gate 的路径同样可以越界访问。

## 分诊与授权
- 严重级：P1 — 越界读 / 哈希背书 bundle 外文件，影响审计真实性与本机文件边界。
- 表面 / 边界：run gates（`checks/lib/gates`） / ② 行为
- DSH 不变量：verify the world — 路径归属必须限定 bundle 内
- 触及面：门禁与验收合同
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`provenanceOf`）

```text
C6_PROVENANCE_RECORDS: [["e1", {"kind":"local-file",...,"path":"../outside_secret.txt",...}]]
FINDINGS: []
```

## 根因（假设 → 已证）
路径拼接 `join(bundleDir, rec.path)` 后无 `resolve` 包含检查 / realpath 检查。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「bundle 内相对路径未做 containment 校验」。

## 修法
所有 local-file 路径 `resolve` 后必须落在 bundle 根内（含 realpath 检查），拒绝 `..`、绝对路径、symlink。

## 修复判据
上述 PoC 出 CRITICAL / 红；负控：合法 bundle 内相对路径通过。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`provenance.spec.ts` / `node-gate-reader.spec.ts` / `acceptance-check.spec.ts` 29 passed）

```json fix-evidence
{
  "changes": ["checks/lib/gates/bundle-path.ts", "checks/lib/gates/provenance.ts", "checks/lib/gates/node-gate-reader-gate.ts", "checks/lib/gates/acceptance-check.ts", "tests/run/gates/provenance.spec.ts", "tests/run/gates/node-gate-reader.spec.ts", "tests/run/gates/acceptance-check.spec.ts", "checks/README.md", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/run/gates/provenance.spec.ts tests/run/gates/node-gate-reader.spec.ts tests/run/gates/acceptance-check.spec.ts -t BUG-867", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/run/gates/provenance.spec.ts tests/run/gates/node-gate-reader.spec.ts tests/run/gates/acceptance-check.spec.ts -t BUG-867", "exit": 0 },
  "guard": { "path": "tests/run/gates/provenance.spec.ts" }
}
```
