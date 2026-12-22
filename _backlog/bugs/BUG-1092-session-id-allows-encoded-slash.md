---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1092：sessionFileOf 与 parseEvidenceAddress 允许 sessionId 内含 %2f/%5c

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地（Wave 1 F1 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.02 路径/URI 差分测试；node 当场复现。

## 症状

输入 `dsh-resource://file/session/a%2Fb/drt_x/final.md` 或 `.../evidence/e1.md` 时，解码后的 `sessionId` 变成 `"a/b"`，与下游 URI 拼接/目录定位发生解释分裂。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack lib（src/lib/run/final-target.ts:592-601 · src/lib/run/evidence-card.ts:44-70） / ② 行为
- DSH 不变量：fail-loud — 单段 ID 不得解码出路径分隔符
- 触及面：pack 公共行为
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — 上述两个函数均实测返回 `{ sessionId: "a/b", ... }`。

## 根因（假设 → 已证）

已证：两函数仅检查后续路径段是否含分隔符，未校验 `sessionId` 段的 `%2f`/`%5c` 或解码后 `/`、`\`。

## 牵出的失败类

同机制第 1 次（URI 解码边界遗漏）｜处置：类修。

## 修法

在共享 helper 中统一拒绝含 `/`、`\`、`..`、`.`、`\0`、`%2f`、`%5c` 的 `sessionId`。

## 修复判据

- `a%2Fb`、`a%5Cb`、`..`、`a%00b` 均返回 `null`；合法 ID 仍正常解析。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/final-target.ts",
    "packages/deep-research-pack/src/lib/run/evidence-card.ts",
    "tests/run/gates/final-target.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/final-target.spec.ts -t \"BUG-1092\"",
    "exit": 1,
    "output": "sessionFileOf returned a/b"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/final-target.spec.ts -t \"BUG-1092\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/final-target.spec.ts"
  }
}
```
