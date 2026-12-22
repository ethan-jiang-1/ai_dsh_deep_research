---
status: 已修
severity: P2
opened: 2026-12-22
source: audit
---

# BUG-979：doctor 的 node-version 只看 major≥24：24.0.0 / 24.22.2 / 25.0.0 都 PASS，但 package engines 是 ^24.22.3 || >=26.13.1

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/doctor.ts:112-120` 与 mcp/package.json 的 engines；PoC：`runtime/classics-round4/mcp-http-boot/poc-doctor-gates.ts`。

## 症状

把 process.versions.node 伪造成 25.0.0 / 24.0.0 / 24.22.2，runDoctor 的 node-version 项都 ok=true；ackage engines 写明 ^24.22.3 || >=26.13.1。

## 分诊与授权

- 严重级：P2 — doctor 的版本门槛与 package engines 不同判——低于声明版本（或不受支持的 25.x）被给绿灯。
- 表面 / 边界：mcp/doctor / ② 行为
- DSH 不变量：fail-loud — doctor 必须复述 engines 的同一判定（最好直接读 package.json）
- 触及面：none — `mcp/src/doctor.ts:112-120` 的 node-version 检查
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/poc-doctor-gates.ts`

```text
node-version(25.0.0) -> ok=true detail=Node 25.0.0
node-version(24.0.0) -> ok=true detail=Node 24.0.0
node-version(24.22.2) -> ok=true detail=Node 24.22.2
```

## 根因（假设 → 已证）

已证：doctor.ts:112-113 是 const major = Number(process.versions.node.split('.')[0] ?? '0'); const nodeOk = major >= 24，没有 min 版本比较，也没复用 engine 的 semver。

## 牵出的失败类

- 同机制第 1 次（C7 诊断一致性）｜处置：类修 — doctor 直接解析自身 package.json engines 并用同一 semver 判据。

## 修法

读 mcp/package.json 的 engines.node，用同一个 satisfies semver 比较；对 24.0.0/24.22.2/25.x vs 26.13.1/24.22.3 正反都测。

## 修复判据

- 24.22.3、26.13.1 PASS；24.22.2、25.0.0 FAIL 并有修法。
- doc 与 CLI 输出一致。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/cli-entry.spec.ts` 的 BUG-979 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/doctor.ts",
    "mcp/tests/unit/cli-entry.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/cli-entry.spec.ts -t 'BUG-979'",
    "exit": 1,
    "output": "× BUG-979：nodeVersionSatisfies 以 mcp/package.json engines.node 判定 Node 版本\nAssertionError: doctor.ts 必须导出 nodeVersionSatisfies\nExpected: \"function\" Received: \"undefined\"\n× BUG-979：runDoctor node-version 门按 engines 判据（24.22.2 / 25.0.0 FAIL 并带 remedy，24.22.3 PASS）\nAssertionError: Node 24.22.2 -> ok=true (Node 24.22.2)\ntrue !== false\nTests  2 failed | 7 skipped (9)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/cli-entry.spec.ts -t 'BUG-979'",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/cli-entry.spec.ts"
  }
}
```
