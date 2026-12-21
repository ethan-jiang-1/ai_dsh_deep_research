---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-927：run-version 的 RERUN_DECLARATION_RE 有 /i 但 kind 不归一化——`Polish` 原样进入大小写敏感字典，标签渲染成 `undefined`

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/lib/run/run-version.ts:108-112`（regex flags `gmi`）、`:148-150`
（`const kind = match[2] as RerunKind` 保留原大小写）、`:86-90`（`KIND_LABEL_KEYS` 只以小写 kind 为键）、
`:230-231,255`（`kindLabel(rerun.kind)` → `t(undefined)` → 插值 `String(undefined)`）。PoC
`runtime/classics-round3/events-fold/poc-rerun-kind-case.ts`。

## 症状

question.md 声明 `> rerun: v2 · Polish · 2026-12-20`（大写 P）时：

```text
rerun.kind = "Polish"
state      = rerun-in-progress
label      = "plan 版本未声明 · v1 已交付 · v2 undefined rerun"
contains literal undefined = true
control label = "plan 版本未声明 · v1 已交付 · v2 表述修订 rerun"
```

`/i` 正则有意接受大小写变体，但 kind 未归一到小写，大小写敏感字典查不到 → 用户可见标签出现字面量 `undefined`。

## 分诊与授权

- 严重级：P2 — 可见文案渲染 `undefined` 且 rerun 类型丢失（不是崩溃）。
- 表面 / 边界：pack lib（lib/run/run-version.ts） / ② 行为
- DSH 不变量：不适用（投影/标签）
- 触及面：pack 公共行为 — run-version 投影
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/events-fold/poc-rerun-kind-case.ts`

边界：② 行为（纯函数）

```text
rerun.kind = "Polish"
label = "plan 版本未声明 · v1 已交付 · v2 undefined rerun"
control label = "plan 版本未声明 · v1 已交付 · v2 表述修订 rerun"
```

## 根因（假设 → 已证）

已证：regex 的 `i` 只放宽匹配，不改变 capture group 的大小写；`match[2] as RerunKind` 是纯类型断言，运行时仍是
`"Polish"`，`KIND_LABEL_KEYS` 以 `polish` 为键 → `undefined`。

## 牵出的失败类

- 同机制第 1 次（大小写不敏感匹配 + 大小写敏感枚举查表）｜处置：类修 — 枚举捕获统一 `toLowerCase()` 归一化；
  同类 `*_RE /i` 的枚举都查一遍。

## 修法

`const kind = match[2]?.toLowerCase() as RerunKind`（或去掉 `i` flag 并显式报错）；`kindLabel` 对未知 kind 兜底。

## 修复判据

- `Polish` / `POLISH` → 归一到 `polish`，标签显示「表述修订」。
- 小写 polish 保持现状（负控）。
- 未知 kind → 不出现字面量 `undefined`。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/lib/run/run-version.spec.ts` BUG-927 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/run-version.ts",
    "tests/cockpit/lib/run/run-version.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/run/run-version.spec.ts -t BUG-927",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/run/run-version.spec.ts -t BUG-927",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/run-version.spec.ts"
  }
}
```
