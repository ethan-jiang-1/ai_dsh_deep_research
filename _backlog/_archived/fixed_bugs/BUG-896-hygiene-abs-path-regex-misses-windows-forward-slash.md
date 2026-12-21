---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-896：`hygieneOf` 的 `ABS_PATH_RE` 不认 Windows 正斜杠绝对路径 `C:/Users/…`（guard 自己归一出的形态）

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；ABS_PATH_RE 认 Windows 正斜杠绝对路径）

## 抓法

读 `checks/lib/gates/schema-scan-core.ts:176` 的 `ABS_PATH_RE`（Windows 分支只有 `[A-Za-z]:\\`，无 `/` 形态）与同文件 184–186 行「D28 新 run 的 bundle 卫生…绝对路径 → 核心违约」；`runtime/classics-round2/parsegap-hunter/probe5.ts` 造 `run.md` + 含不同绝对路径形态的 question.md 调 `hygieneOf`。

## 症状

`hygieneOf` 对 `C:/Users/alice/x.txt` 返回 `[]`（不报）；而 Unix `/Users/...`、Windows 反斜杠 `C:\Users\...`、`~/...` 都会报「含绝对路径（D28 新 run 禁）」。`C:/Users/...` 正是 `guards/policy.ts` 的 `normalizeGuardPath` 自己归一出来的形态，也会出现在 Windows 生成的研究件里。

## 分诊与授权

- 严重级：P1 — D28 卫生门的绝对路径面漏判（Windows 正斜杠形态），bundle 会带出本机路径。
- 表面 / 边界：checks lib（`schema-scan-core.ts`） / ② 行为
- DSH 不变量：fail-loud — 同一事实的两种 Windows 路径写法必须同判
- 触及面：门禁与验收合同 — hygieneOf
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/parsegap-hunter/probe5.ts`

边界：② 行为（临时 bundle + `hygieneOf`）

```text
unix => [ 'question.md 含绝对路径（D28 新 run 禁）' ]
win-backslash => [ 'question.md 含绝对路径（D28 新 run 禁）' ]
win-forward => []
win-json => [ ... ]
tilde => [ ... ]
```

## 根因（假设 → 已证）

已证：`ABS_PATH_RE` 的 Windows 分支只有 `[A-Za-z]:\\`；`C:/Users/...`（正斜杠）不匹配。BUG-879 修过 guard 侧的 Windows 路径归一（`replaceAll('\\','/')`），但 `hygieneOf` 的文本判据没有同步两种斜杠形态。

## 牵出的失败类

- 同机制第 2 次（BUG-879 / BUG-868 同族：路径文本面只认一种斜杠）｜处置：类修 — 所有路径文本判据统一「反斜杠→正斜杠归一后再判」。

## 修法

`ABS_PATH_RE` 的 Windows 分支改 `[A-Za-z]:[\\/]`（并覆盖 `file:///C:/…`）；或在 `hygieneOf` 扫描前对文本做反斜杠归一。补 Windows 正斜杠负控。

## 修复判据

`C:/Users/alice/x.txt` 必报绝对路径；`C:\Users\...` 与 `/Users/...` 仍报（正控）；普通相对路径 `drt_x/final/v1.md` 不误报。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/gates/schema-scan.spec.ts BUG-896 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/schema-scan-core.ts",
    "tests/run/gates/schema-scan.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/schema-scan.spec.ts -t BUG-896",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/schema-scan.spec.ts -t BUG-896",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/schema-scan.spec.ts"
  }
}
```
