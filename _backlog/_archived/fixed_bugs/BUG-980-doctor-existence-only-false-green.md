---
status: 已修
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-980：doctor 的 required 门只做 existsSync：文本文件当 pack-source、目录当 dsh-bin、目录名 .credentials.yaml 都 PASS/exit 0

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/doctor.ts:124-137`（pack-source 只 existsSync）、:46-63（dsh-bin 只 existsSync）、:169-180（凭据只 existsSync）。PoC：`runtime/classics-round4/mcp-http-boot/poc-doctor-gates.ts`。

## 症状

packSource=<写着 not a pack 的文本文件> → pack-source ok=true、report.ok=true、exit 0；空目录当 --dsh-bin → PASS；.credentials.yaml 是目录 → credentials PASS。

## 分诊与授权

- 严重级：P1 — doctor 的前置体检把「路径存在」当「可用」：坏 pack source / 非可执行 dsh / 空凭据目录都能通过。用户按 doctor 绿去启动，随后才在 bootstrap 处失败。
- 表面 / 边界：mcp/doctor / ② 行为
- DSH 不变量：fail-loud — required 门必须验证形状/可执行性/凭据内容，不能只 existsSync
- 触及面：none — `mcp/src/doctor.ts:46-63,124-137,169-180` 的存在性判据
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/poc-doctor-gates.ts`

```text
pack-source(text file) -> ok=true report.ok=true exit=0
pack-source(empty dir) -> ok=true report.ok=true exit=0
dsh-binary(directory) -> {"id":"dsh-binary","ok":true,...}
credentials(.credentials.yaml is a directory) -> {"id":"credentials","ok":true,...}
```

## 根因（假设 → 已证）

已证：pack-source 分支只 existsSync(abs) 就 push ok（doctor.ts:124-137）；resolveDshBinary 对显式值只 existsSync(explicit)（:46-63），目录也真；credentials 只 existsSync(join(dshHome,'.credentials.yaml'))（:169-180），文件夹也算。只有 probe-mock 或实际启动才会在后面炸。

## 牵出的失败类

- 同机制第 1 次（C7 诊断假绿）｜处置：类修 — 复用安装形状判据（core.patch.yml/lib 等）与可执行/文件类型判断。

## 修法

pack-source 至少校验 package.json name/version + core.patch.yml + lib；dsh-bin 用 stat.isFile() + X_OK 或 spawn 试跑；credentials 要求常规文件且非空/含键（或与 pack doctor 同一 parser）。

## 修复判据

- 伪 pack / 目录 dsh / 目录凭据 → 对应 required 项 FAIL、exit 2、给 remedy。
- 真 pack、node 可执行路径、真凭据文件 PASS。
- 不动 probe-mock 的语义。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/cli-entry.spec.ts` 的 BUG-980 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/doctor.ts",
    "mcp/tests/unit/cli-entry.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/cli-entry.spec.ts -t 'BUG-980'",
    "exit": 1,
    "output": "× BUG-980：doctor pack-source required 门校验 pack 形状（文本文件/空目录 FAIL + remedy），真 pack PASS\nAssertionError: 伪 pack 不得 PASS：/tmp/.../bogus-pack.txt\ntrue !== false\n× BUG-980：doctor dsh-binary required 门拒绝目录（必须常规可执行文件），node 可执行路径 PASS\nAssertionError: 目录不得当可执行 dsh\ntrue !== false\n× BUG-980：doctor credentials required 门拒绝目录/空凭据文件（真凭据文件 PASS）\nAssertionError: 目录形态的 .credentials.yaml 不得 PASS\ntrue !== false\nTests  3 failed | 6 skipped (9)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/cli-entry.spec.ts -t 'BUG-980'",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/cli-entry.spec.ts"
  }
}
```
