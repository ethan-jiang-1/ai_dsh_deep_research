---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-620：`rerunDeclarationOf` 只取首条 `> rerun:` 且拒绝含 `<` 的触发原因，把进行中的 `v3`+ 重跑错判为「已交付」

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — runVersionFaceOf 取末条有效 > rerun: 声明且允许触发原因包含数学 <，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `run-version.ts` 中，`rerunDeclarationOf(questionText)` 存在两处解析缺陷：
1. 仅用单次 `.exec()`（无 `/g` 迭代）匹配首个 `> rerun:` 行：当 `question.md` 中存在多轮重跑记录（如先 `> rerun: v2` 后 `> rerun: v3`）且 `v2` 已交付时，永远只抓到旧的 `v2`，于是 `2 <= 2` 成立，将进行中的 `v3` 重跑错判为 `state: 'delivered'`（`"v2 证据扩张 rerun 已交付"`）；
2. 第 147 行硬性拒绝任何包含 `<` 字符的触发原因（如 `触发：补充 P99 < 100ms 基准测试`），导致 `rerunDeclarationOf` 返回 `null`，同样把活跃重跑错报为旧版 `已交付`。

## 分诊与授权
- 严重级：P1 — v3+ 多轮重跑或触发语含 `<` 比较符时，版本投影把进行中的重跑错报为已交付
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/run-version.ts`（138–149 行） / pack lib 纯函数边界
- DSH 不变量：单一最新重跑真值 — 多行 `> rerun:` 须取最高/最新合法条目，不得因 `<` 符号误丢弃
- 触及面：none — `run-version.ts` 解析局部缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 调用 `runVersionFaceOf` 分别传入双 `> rerun:` 与含 `<` 的 `question.md`。
边界：`pack lib` / `run-version` 边界 —

```bash
./node_modules/.bin/tsx -e "
import { runVersionFaceOf } from './packages/deep-research-pack/src/lib/run/run-version.ts';
const qMulti = [
  '# Question — demo', '',
  '> rerun: v2 · evidence-expansion · 2026-12-01 · 触发：首轮补证据',
  '> rerun: v3 · evidence-expansion · 2026-12-04 · 触发：再补第二轮证据',
].join('\n');
const face1 = runVersionFaceOf({ planText: '图版本：v3', finalFileNames: ['v1.md', 'v2.md'], questionText: qMulti, delivered: true, deliveredVersion: 2, draftPresent: true });
console.log('E-R2-1 Case 1:', JSON.stringify({ state: face1.state, rerun: face1.rerun, label: face1.label }));
const qLess = ['# Question — demo', '', '> rerun: v2 · evidence-expansion · 2026-12-04 · 触发：补充 P99 < 100ms 基准测试'].join('\n');
const face2 = runVersionFaceOf({ planText: '图版本：v2', finalFileNames: ['v1.md'], questionText: qLess, delivered: true, deliveredVersion: 1, draftPresent: true });
console.log('E-R2-1 Case 2:', JSON.stringify({ state: face2.state, rerun: face2.rerun, label: face2.label }));
"
```

实测输出：
```
E-R2-1 Case 1: {"state":"delivered","rerun":{"version":2,"kind":"evidence-expansion","date":"2026-12-01"},"label":"v2 证据扩张 rerun 已交付 · 当前工作稿"}
E-R2-1 Case 2: {"state":"delivered","rerun":null,"label":"v1 已交付 · 当前工作稿"}
```

## 根因（假设 → 已证）
已证：`run-version.ts:138-149` 只取单次 `.exec()` 首个匹配而未取最高版本/末条声明（也未剥除 HTML 注释模板占位），且第 147 行直接拒绝 `rest.includes('<')`。

## 牵出的失败类
用单次 `.exec()` 解析 append-only / 多轮声明列表，且用 `<` 字符启发式代替结构化占位符剥离。

## 修法

run-version.ts 遍历全部 > rerun: 块取最后有效版本，并放宽触发原因匹配防止 < 被当作占位符过滤。

## 修复判据

tests/cockpit/lib/run/run-version.spec.mjs BUG-620 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/run-version.ts",
    "tests/cockpit/lib/run/run-version.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/run/run-version.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-620 runVersionFaceOf：多轮 > rerun: 取最高版本，且支持触发原因中的数学 <（不误当模板占位符）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/run/run-version.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/run-version.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
