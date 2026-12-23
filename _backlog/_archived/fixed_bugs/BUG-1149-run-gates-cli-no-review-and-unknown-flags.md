---
status: 已修
severity: P0
opened: 2026-12-23
source: gate
---

# BUG-1149：secret-scan/node-gate/silent-zone 等门禁 CLI 静默吞没拼错旗标并暴露无鉴权 --no-review

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 CLI 参数变异实跑（`secret-scan.ts --aal` 真实命令行退出 0）

## 症状
`secret-scan.ts <bundle> --aal` 静默忽略拼错旗标，跳过 `evidence/` 扫描并退出 0 打印「干净」；`node-gate.ts --no-review` 无鉴权旁路 Gate A1；`silent-zone-audit.ts --requrie`、`acceptance-check.ts --skip-fail` 与 `run-gate-cli.ts` 均静默吞没未知 `--*` 旗标。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：run-gates / L0
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-gate-cli-smuggling；批 Note：待补

## 复现
复现状态：稳定 — CLI 实跑对比
边界：run-gates / L0
```bash
# bundle 含 clean final/v1.md 与含 sk-1234... 密钥的 evidence/e1.md
node checks/run-gates/secret-scan.ts "$TMP/drt_x" --aal  # exit 0: 干净（1 个文件，交付物面）
node checks/run-gates/secret-scan.ts "$TMP/drt_x" --all  # exit 1: 1 处高置信凭据
```

## 根因（假设 → 已证）
`checks/run-gates/{node-gate,silent-zone-audit,acceptance-check,secret-scan,path-hygiene}.ts` 与 `checks/lib/gates/run-gate-cli.ts:62` 手写 `argv.includes(...)` 且未校验未知选项闭集；`--no-review` 无 `approval_basis` 校验。
根因证据：真实 CLI 输出：`secret-scan-aal-exit=0` vs `secret-scan-all-exit=1`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 统一共享 strict CLI flag parser

## 修法
所有 `checks/run-gates/*.ts` 经统一参数解析器对未知 `--*` 旗标立即 `exit 2/1`；`--no-review` 须显式留痕/受限于协议声明。

## 修复判据
`--aal`/`--requrie`/`--skip-fail`/`--bogus` 均非 0 退出并报未知选项；`--all`/`--require` 正常生效。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/cli-entry.ts",
    "checks/lib/gates/run-gate-cli.ts",
    "checks/run-gates/secret-scan.ts",
    "checks/run-gates/path-hygiene.ts",
    "checks/run-gates/acceptance-check.ts",
    "checks/run-gates/node-gate.ts",
    "checks/run-gates/silent-zone-audit.ts",
    "tests/contracts/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1149\"",
    "exit": 1,
    "output": "AssertionError: unknown flag silently accepted"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1149\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-p0.spec.ts"
  }
}
```
