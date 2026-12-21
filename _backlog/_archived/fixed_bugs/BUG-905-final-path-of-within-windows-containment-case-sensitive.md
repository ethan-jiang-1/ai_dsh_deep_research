---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-905：`finalPathOfWithin` 的 Windows cwd containment 大小写敏感——盘符/路径大小写不同即拒（合法交付被丢）

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；finalPathOfWithin Windows cwd containment 大小写不敏感）

## 抓法

读 `packages/deep-research-pack/src/lib/run/final-target.ts:196-207`（`normalizeAbsolute` 保留原大小写）与 `:222`（`target.startsWith(base + '/')` 大小写敏感）；对照 BUG-879 卡的「跨平台路径必须同判」；临时 node 直调（见复现）。

## 症状

```text
["C:\\ws\\drt_x\\final\\v1.md","c:\\ws"] => null
["C:\\WS\\drt_x\\final\\v1.md","C:\\ws"] => null
["C:\\ws\\drt_x\\final\\v1.md","C:\\ws"] => drt_x/final/v1.md  (control)
```

Windows 的盘符/路径段大小写不敏感：cwd 与模型给的绝对路径大小写不同（`C:\ws` vs `c:\ws`）时 containment 判 null → present/receipt 路径被拒、终稿交付被丢。

## 分诊与授权

- 严重级：P1 — Windows 合法交付路径被 containment 拒收（假红/丢交付）；同一事实两种大小写不同判。
- 表面 / 边界：pack lib（`src/lib/run/final-target.ts`） / ② 行为
- DSH 不变量：fail-loud — 跨平台路径必须同判（BUG-879 同款）
- 触及面：pack 公共行为 — 终稿路径 / 交付门
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm -e "…finalPathOfWithin…"`（原文见抓法）

边界：② 行为（纯函数直调）

## 根因（假设 → 已证）

已证：`normalizeAbsolute` 只折叠 `.`/`..` 不改大小写；`target.startsWith(`${base}/`)` 大小写敏感。BUG-879 把盘符绝对路径纳入 containment，但没有 Windows 的大小写语义。

## 牵出的失败类

- 同机制第 2 次（BUG-879 的 Windows 路径同判）｜处置：实例修 + 类修 — Windows 路径比较统一 case-fold（盘符与段）。

## 修法

对 Windows 盘符路径（`^[A-Za-z]:/`）在比较前统一 `toLowerCase()`；或 `normalizeAbsolute` 接受 `caseInsensitive` 选项。Linux 路径保持大小写敏感。

## 修复判据

`C:\ws` vs `c:\ws`、`C:\WS` vs `C:\ws` → 命中；Linux 路径大小写不同 → null（负控）；正常 `C:\ws` vs `C:\ws` 仍可。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/gates/final-target.spec.ts BUG-905 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/final-target.ts",
    "tests/run/gates/final-target.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/final-target.spec.ts -t BUG-905",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/final-target.spec.ts -t BUG-905",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/final-target.spec.ts"
  }
}
```
