---
status: 已修
severity: P1
opened: 2026-12-20
source: contract
---

# BUG-880：Method Library 删条目静默篡改相邻条目且 `verify` 假绿 + `\p{Cf}` 畸形默认标题永久锁死默认操作

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；边界用 parseMethodHeading 同源、Cf 默认标记清除、remove verify 存活条目不变量；去向：none — 机械修复；审查：通过 — agent 自审，method-library 三 spec 36 passed）

## 抓法
读 `method-library-write.ts` 的 `removeMethodEntry` / `upsertMethodEntry` 用 `/^##\s/m` 切边界 vs `library-fold.ts` 的 `parseMethodHeading`；用临时 node 脚本构造 `## （补充说明）` 夹层与 `〔默\u200b认偏好〕` 标题，调 `removeMethodEntry` / `clearDefaultMethodEntry`。

## 症状
- `removeMethodEntry` 切在 `## （补充说明）`（`parseMethodHeading` 返回 null）→ 删 Beta 时把 Beta 尾部字段嫁接到 Alpha；verify 不检查存活条目 → 绿灯。
- `parseMethodHeading` 先剥 `\p{Cf}` 认 `〔默\u200b认偏好〕` 为 `isDefault:true`，但 `stripDefaultMarkerFromHeading` 在未剥原串字面替换失败 → `clearDefaultMethodEntry` 抛「清除默认后仍残留默认标记」→ 永久锁死设 / 清默认。

## 分诊与授权
- 严重级：P1 — 删一条方法会静默污染另一条方法内容（且 verify 假绿）；畸形标题永久锁死默认操作。
- 表面 / 边界：pack lib（`lib/method-library`） / ② 行为
- DSH 不变量：fail-loud — 写入回读必须能发现内容被改
- 触及面：pack 公共行为 — 方法库读写
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`removeMethodEntry` / `clearDefaultMethodEntry`）

```text
D2a_AFTER_DEL_BETA_ALPHA_SECTIONS: [{"name":"Alpha","verify":"peer-reviewed only","report":"full report","limit":"no preprints"}]
D2b_CF_CLEAR_DEFAULT_ERR: 清除默认后仍残留默认标记，拒绝写入
```

## 根因（假设 → 已证）
边界切分与 `parseMethodHeading` 同源缺失（`/^##\s/m` 不等价于 heading codec）；Cf 剥除在两处不一致。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「写路径边界正则与读 parser 非同源；Cf 剥除只做在一处」。

## 修法
边界切分与 `parseMethodHeading` 同源；verify 核对存活条目的字段未被改动；Cf 剥除在两者一致。

## 修复判据
删 Beta 后 Alpha 字段不变；Cf 标题可清默认；负控：正常删 / 改。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；method-library write/tool 三 spec 36 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/lib/method-library/library-fold.ts", "packages/deep-research-pack/src/lib/method-library/method-library-write.ts", "packages/deep-research-pack/src/method-library-tool.ts", "tests/cockpit/lib/method-library/method-library-write.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t BUG-880", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t BUG-880", "exit": 0 },
  "guard": { "path": "tests/cockpit/lib/method-library/method-library-write.spec.ts" }
}
```
