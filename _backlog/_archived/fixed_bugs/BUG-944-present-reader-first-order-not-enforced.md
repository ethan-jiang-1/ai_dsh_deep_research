---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-944：present guard 不检查 reader-first 顺序——audit-first 的 files 也能过，但报错文案/技能契约都说读者版「须置首位」

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/guards/policy.ts:607-612`：`validateSingleBundlePresent` 只检查
`readerVersions.includes(versionNumber)`（集合成员），从不看 `args.files` 顺序。契约：lead preset +
`presets/lead/skills/reader-final/SKILL.md:110`「读者版第一、审计源第二」，guard 自己的消息也说「须置首位」。
PoC `node --import tsx/esm runtime/classics-round3/content-guards/poc-present-reader-order.ts`。

## 症状

```text
audit-first  : null
reader-first : null
reader missing: DENIED
VERDICT reader-first order NOT enforced (audit-first allowed)
```

`present` 传 `files: [drt_demo/final/v1.md, drt_demo/final/readable-v1.md]`（audit 先、reader 后）与正确顺序同样
通过；只有完全缺 reader 才拒。

## 分诊与授权

- 严重级：P2 — 契约/文案与行为不一致（顺序无消费者读取；`familyRank` 总是优先 reader，故影响低）。
- 表面 / 边界：pack lib（guards/policy.ts） / ② 行为
- DSH 不变量：fail-loud — 文案承诺的顺序检查要么实现、要么改文案
- 触及面：pack 公共行为 — present guard
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/content-guards/poc-present-reader-order.ts`

边界：② 行为（纯函数直调）

```text
audit-first : null
reader-first: null
reader missing: DENIED
```

## 根因（假设 → 已证）

已证：guard 只把 finalVersions/readerVersions 记成版本号数组，从不记录 reader 条目的 index；消息里的「须置首位」
没有任何对应判据。`familyRank` 始终优先 reader，所以顺序对消费面无影响（严重度上限 P2）。

## 牵出的失败类

- 同机制第 1 次（文案承诺的判据不存在）｜处置：类修 — 要么实现顺序检查（记录首个 present path index），要么
  在无顺序契约时改文案并注明顺序不参与判定。

## 修法

在 `validateSingleBundlePresent` 记录每个 bundle 的 reader 条目 index，要求 readable-vN 位于该 bundle 条目首位
（或把「须置首位」文案改成事实）。同步 reader-final SKILL 的措辞。

## 修复判据

- audit-first 的 present → DENIED（若实现顺序检查）；reader-first 仍通过。
- 若选择改文案：guard 消息与 SKILL 不再声称顺序强制（两者一致）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/pack/guards/guards-effect.spec.ts` BUG-944 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-944",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-944",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
