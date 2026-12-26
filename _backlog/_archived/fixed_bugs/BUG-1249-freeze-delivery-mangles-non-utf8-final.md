---
status: 已修
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1249：bundle_freeze_delivery 对非 UTF-8 的 final.md：哈希按原始字节、写出用 toString(utf8) 重编码 → 冻结副本与哈希不一致，present 必红

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 C 修复，审查：agent，去向：none — 结构性批修）


## 抓法
contract 判据核（子代理用真实 ToolRuntime 复现）：`final.md = Buffer.concat([Buffer.from('# 报告\n\n'), Buffer.from([0xff,0xfe]), Buffer.from('\n')])`，
readiness.finalSha256 = 原始字节 sha。

## 症状
`bundle_freeze_delivery` 返回成功并给出 finalSha256，但写出的 `final/v1.md` 是 `finalBytes.toString('utf8')`
（非法字节变 U+FFFD 重编码，20→24 字节），`sha256(final/v1.md) !== finalSha256`。
随后 `present` 守卫（对 final/vN.md 原始字节重算）必 `hash_mismatch`；而冻结是不可覆写的 → 版本被污染。

## 分诊与授权
- 严重级：P1 — 数据损毁（字节变了）+ 成功假绿后必红。
- 表面 / 边界：pack host research-tools / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — bundle_freeze_delivery
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 C P1 自授权
- 批：C — bundle_freeze_delivery 完整性（同批：BUG-1248、1249、1255、1256）

## 复现
复现状态：稳定（子代理 ToolRuntime 实测）。最小输入见上；预期：要么拒绝非 UTF-8，要么逐字节复制。

## 根因（假设 → 已证）
`research-tools.ts:462-467`：`finalText = finalBytes.toString('utf8')`，`finalSha256` 却对 `finalBytes` 计算（字节）；
:554 `writeWorkspaceFileAtomic(..., finalText, ...)` 写的是被替换字符后的字符串。
根因证据：源码路径 + 实测（字节数变了）。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 「先算哈希再写字符串」的正文统一按原始 Buffer 写。
- 横切：其它 `readFileSync utf8` + 哈希 的路径。

## 修法
冻结用 `writeFileSync`/原子写 Buffer（`finalBytes`），不要 round-trip 字符串；或在 read 时先确认
`Buffer.from(finalText,'utf8').equals(finalBytes)`，否则 RT_INVALID_ENCODING 拒。

## 修复判据
含非法 UTF-8 的 final.md：要么拒（无冻结副本）、要么原字节复制且 sha 对得上；
正常 UTF-8 不变；present 对冻结副本通过。

## 修复关联

none — 批 C 结构性修复（无独立 Note）；同批卡：BUG-1248、1249、1255、1256。

## 修复落地（2026-12-27）

审查：agent — 批 C 兄弟调用点扫描 + 全量 L0/typecheck；未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/research-tools.ts",
    "tests/pack/contract/research-tools.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/research-tools.spec.ts tests/pack/contract/freeze-transaction.spec.ts tests/run/gates/node-gate-reader.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 2 failed | 1 passed (3); Tests 3 failed | 17 passed (20) — BUG-1249 非 UTF-8 负例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/research-tools.spec.ts tests/pack/contract/freeze-transaction.spec.ts tests/run/gates/node-gate-reader.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/pack/contract/research-tools.spec.ts" }
}
```
