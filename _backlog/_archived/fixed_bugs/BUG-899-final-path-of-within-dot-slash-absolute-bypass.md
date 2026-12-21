---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-899：`finalPathOfWithin` 对 `./` 前缀的绝对路径不走 cwd containment → 跨 workspace 同 slug 终稿被别名成当前 cwd 的 bundle

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；finalPathOfWithin 先剥 ./ 前缀再判绝对）

## 抓法

读 `packages/deep-research-pack/src/lib/run/final-target.ts:214-225` 的 `finalPathOfWithin`（合同 210–212 行：「绝对路径必须 resolve 后落在 cwd（含 archive/_abandoned）内，否则 null——跨 workspace 的同 slug 不得别名成当前 cwd 的 bundle（BUG-129）」）与 180–192 行 `finalPathOf`（先剥 `./` 再按绝对路径后缀提取）；`runtime/classics-round2/parsegap-hunter/probe8.ts` 直调。

## 症状

```text
"/other/ws/drt_x/final/v1.md"        => null
".//other/ws/drt_x/final/v1.md"      => drt_x/final/v1.md   ← 应 null
"./drt_x/final/v1.md"                => drt_x/final/v1.md
".//ws/drt_x/final/v1.md"            => drt_x/final/v1.md
finalPathOf(".//other/ws/drt_x/final/v1.md") => drt_x/final/v1.md
```

`finalPathOfWithin` 第 218 行只判 `startsWith('/')` / 盘符；带 `./` 前缀的绝对路径被当相对路径交给 `finalPathOf`，后者剥掉 `./` 后走「绝对路径按后缀提取」→ 返回 `drt_x/final/v1.md`（跨 workspace 别名）。调用面：`research-projection.ts:159` 的 `normalizeFinalPath`（喂会话事件 `files[].path`）、client 的 `latestFinalDelivery*`、guard 的 `resolveFinalWithinCwd`。

## 分诊与授权

- 严重级：P1 — containment 合同被 `./` 前缀绕过（跨 workspace 同 slug 别名）；可达性依赖上游是否把路径归一成不带 `./`（vendor `fs.resolve` 通常会归一，但 `finalPathOfWithin` 的合同本身就是纯函数级 containment，且 `research-projection` 消费任意事件文本）。
- 表面 / 边界：pack lib（`src/lib/run/final-target.ts`） / ② 行为
- DSH 不变量：verify the world — containment 判据必须对路径做归一后再判
- 触及面：pack 公共行为 — 终稿页/交付状态投影
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/parsegap-hunter/probe8.ts`

边界：② 行为（`finalPathOfWithin` 纯函数）

## 根因（假设 → 已证）

已证：第 218 行的绝对路径判定用的是未剥 `./` 的 `normalizedRaw`；`finalPathOf` 会 `replace(/^(?:\.\/)+/, '')` 后把 `/other/...` 当绝对路径并只取 `FINAL_FAMILY_SUFFIX` 后缀（line 190–192）。两者叠加 → containment 没跑。

## 牵出的失败类

- 同机制第 2 次（BUG-129 的 cwd containment 修复没考虑 `./` 前缀）｜处置：实例修 + 类修 — 所有 path containment 入口先做统一归一（`normalizeAbsolute`）再判。

## 修法

`finalPathOfWithin` 先 `const probe = normalizedRaw.replace(/^(?:\.\/)+/, '')`，再判 `probe.startsWith('/') || /^[A-Za-z]:\//.test(probe)`；或统一 `normalizeAbsolute` 后判 containment（注意 `normalizeAbsolute` 会把相对路径补成绝对，需先区分）。

## 修复判据

`.//other/ws/drt_x/final/v1.md` → null；`./drt_x/final/v1.md` 仍 `drt_x/final/v1.md`（正控）；`/other/ws/...` → null（负控）；cwd 内绝对路径仍可。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/gates/final-target.spec.ts BUG-899 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/final-target.ts",
    "tests/run/gates/final-target.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/final-target.spec.ts -t BUG-899",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/final-target.spec.ts -t BUG-899",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/final-target.spec.ts"
  }
}
```
