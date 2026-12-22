---
status: 已修
severity: P2
opened: 2026-12-22
source: audit
---

# BUG-993：0.4.22 发布后 CONTRIBUTING.md 仍写 “not part of the 0.4.21 release”

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

`git grep -n '0\.4\.21' -- CONTRIBUTING.md` → CONTRIBUTING.md:7；对照已一致升到 0.4.22 的 README/AGENTS/package.json/_dist/package-catalog。

## 症状

唯独 CONTRIBUTING.md:7 的 mcp 说明还停在 0.4.21；所有其它 tracked 版本面已 0.4.22。

## 分诊与授权

- 严重级：P2 — 版本漂移文档（用户会以为 mcp 是 0.4.21 发布的，与 README 矛盾）。
- 表面 / 边界：docs / ② 行为
- DSH 不变量：不适用（文档漂移）
- 触及面：none — `CONTRIBUTING.md:7`
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `git grep -n '0\.4\.21' -- CONTRIBUTING.md`

```text
CONTRIBUTING.md:7:… (`private: true`; not part of the 0.4.21 release).
```

## 根因（假设 → 已证）

已证：CONTRIBUTING.md:7 是字符串 0.4.21；git grep 0.4.21 在 tracked 非历史文本里仅此一处。

## 牵出的失败类

- 同机制第 1 次（C11 文档版本漂移）｜处置：实例修 — 改 0.4.22。

## 修法

把 CONTRIBUTING.md 的 0.4.21 改 0.4.22；可顺手把当前版本改为读 package.json 而不再写字面量。

## 修复判据

- CONTRIBUTING 不再含 0.4.21。
- verify/docs 门禁仍绿。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`tests/checks/repo/docs-consistency.test.ts` 的 BUG-993 用例红→绿）

```json fix-evidence
{
  "changes": [
    "CONTRIBUTING.md",
    "tests/checks/repo/docs-consistency.test.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/checks/repo/docs-consistency.test.ts -t BUG-993",
    "exit": 1,
    "output": "CONTRIBUTING.md 未跟随根版本 0.4.22 的 release 说法"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/checks/repo/docs-consistency.test.ts -t BUG-993",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/repo/docs-consistency.test.ts"
  }
}
```
