---
status: 已修
severity: P2
opened: 2026-12-21
source: audit
---

# BUG-933：setDefaultMethodEntry 只数 well-formed 同名标题——1 合法 + 1 畸形同名时接受设默认，产出 2 条同名条目（upsert 对同文本拒绝）

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/lib/method-library/method-library-write.ts:99-108`：`matches =
matchingHeadingLines(text, target)` 只取 well-formed 同名标题，`matches.length === 0` 时才用 `foldedHeadingLines`
查畸形同名；`:107` 的 `matches.length > 1` 检查对「1 合法 + 1 畸形」放行。`:147-165` 的 `setDefaultText` 也只数
well-formed 的 targetCount。对照 `upsertMethodEntry` `:55-60` 用 `target.length + folded.length > 1` 拒绝。PoC
`runtime/classics-round3/method-lib/poc-fenced-method-question.ts`（C3b 段）。

## 症状

```text
C3b setDefault on malformed duplicate: ACCEPTED; entries named Alpha = 2; defaults = ["Alpha"]
C3b upsert on same text: rejected: Error: 库里有重名方法「Alpha」，拒绝写入
```

同文本 `setDefaultMethodEntry(text,'Alpha')` 成功，折叠出 2 条 Alpha（1 条 isDefault），而 `upsertMethodEntry` 对
同文本抛「库里有重名方法」。经 `lead_method_library_set_default` 可达（无 UI expected 预检）。

## 分诊与授权

- 严重级：P2 — 写路径的重复名守卫不对称：可把默认设到重名库上（产出歧义条目）。
- 表面 / 边界：pack lib（lib/method-library/method-library-write.ts） / ② 行为
- DSH 不变量：不适用（写边界一致性问题）
- 触及面：pack 公共行为 — `setDefaultMethodEntry`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/method-lib/poc-fenced-method-question.ts`

边界：② 行为（纯函数）

```text
C3b setDefault on malformed duplicate: ACCEPTED; entries named Alpha = 2; defaults = ["Alpha"]
```

## 根因（假设 → 已证）

已证：`setDefaultMethodEntry` 的重复判定只算 well-formed，畸形同名只在「完全没有合法匹配」的分支被检查；与
`upsertMethodEntry` 的 `target.length + folded.length > 1` 判据不一致。

## 牵出的失败类

- 同机制第 1 次（同名标题唯一性两份判据）｜处置：类修 — 两处共用同一个 `namedHeadingLines` 唯一性判据。

## 修法

`setDefaultMethodEntry` 用 `matches.length + folded.length > 1` 即拒；或 `foldedHeadingLines(...).length > 0` 直接拒；
`setDefaultText` 的 targetCount/defaultCount 复核维持。

## 修复判据

- 1 合法 + 1 畸形同名 → `setDefaultMethodEntry` 抛重名错误（与 upsert 一致）。
- 唯一合法条目 → 正常设默认（负控）。
- 无匹配 → 仍报未找到。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/lib/method-library/method-library-write.spec.ts` BUG-933 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/method-library-write.ts",
    "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t BUG-933",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t BUG-933",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  }
}
```
