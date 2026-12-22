---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1021：doctor/credentials-status 与 vendor credentials-local 严格校验 5 处假绿漂移

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C2（RE-51 / RE-31）：逐行对比 `vendor/dsh/packages/credentials/credentials-local/src/index.ts:203,232-246`；动态复现。

## 症状

以下 5 类会被 vendor 启动时直接拒绝的文件，doctor 均返回 `ok: true`：(1) `version: "1"`（字符串）；(2) `DEEPSEEK_API_KEY: ""` 配 env；(3) `DEEPSEEK_API_KEY: 123 # comment`（未剥行内 `#` 注释）；(4) 任意缩进嵌套的 `OTHER:\n  DEEPSEEK_API_KEY: sk-...`；(5) 同文件另含非法 `BAD-KEY: ""`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：doctor（src/doctor/credentials-status.ts）× vendor `credentials-local` / ② 行为
- DSH 不变量：fail-loud — doctor 报 ok:true 时宿主启动不得因同一凭据文件崩溃
- 触及面：doctor / 启动诊断
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — tmpdir 创建 mode 0600 `.credentials.yaml` 并调用 `credentialStatus`

```text
// .credentials.yaml (mode 0600):
// version: "1"
// refs:
//   DEEPSEEK_API_KEY: 123 # comment
//   OTHER:
//     DEEPSEEK_API_KEY: sk-nested
credentialStatus({ env: {}, dshHome: root })
// Actual:   {"ok":true,"source":"credentials","detail":"DSH 凭据文件含 DEEPSEEK_API_KEY"}
// Expected: ok=false (vendor credentials-local crashes boot on all 3 defects!)
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/doctor/credentials-status.ts:116-174` 手写宽松正则（未剥行内注释、未锁缩进层级、未验整份 `refs` 键名与空值、未区分数字与字符串 `version`）。

## 牵出的失败类

- 同机制第 2 次（BUG-904 残余，RE-51 影子解析器漂移）｜处置：类修。

## 修法

对齐 vendor `credentials-local` 的解析规则（严格数字 `version: 1`、只认 `refs:` 下直接子键、逐条校验 POSIX 键名与非空字符串、先剥行内 `#` 注释再判 scalar 类型）。

## 修复判据

- 5 类畸形凭据文件在 `credentialStatus` 全部返回 `ok: false` 并指明原因。
- 负控：合法 `version: 1` + 顶层 `refs.DEEPSEEK_API_KEY: sk-test` 返回 `ok: true`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/doctor/credentials-status.ts",
    "tests/pack/scripts/credentials-status.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/scripts/credentials-status.spec.ts -t BUG-1021",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/scripts/credentials-status.spec.ts -t BUG-1021",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/scripts/credentials-status.spec.ts"
  }
}
```
