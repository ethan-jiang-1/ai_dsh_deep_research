---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-928：research-references 拒绝大写 `.MD` 证据卡——`@drt_x/evidence/Evidence.MD` 永远解析不出，但 discovery/read policy 都接受它

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/lib/events/research-references.ts:29`（`EVIDENCE_TOKEN_RE` 以 `\.md$` 收尾）
与 `:32`（`INLINE_REF_RE` 同样只认 `.md`）；对照 `isEvidenceCardName`（`artifact-content.ts:61` 用 `/i`）、
`run-context.ts:121`（BUG-898 已把 EOF read policy 改为 `/i`）、`useStatusFeed.ts:328`（列表按
`isEvidenceCardName` 发现）。PoC `runtime/classics-round3/events-fold/poc-evidence-ref-md-case.ts`。

## 症状

```text
isEvidenceCardName(Evidence.MD) = true
formatted mention = @drt_demo/evidence/Evidence.MD
parseResearchRefToken(mention) = null
findNextResearchRef(mention)   = undefined
lowercase control = evidence
```

卡片被列表发现、可读，`formatEvidenceMention` 也会生成 `@…/Evidence.MD`，但解析器返回 null → composer 的 `@`
引用永远解析不出来。

## 分诊与授权

- 严重级：P2 — 大小写变体证据卡的 @ 引用失效（发现/读取都接受，只有引用解析拒绝）。
- 表面 / 边界：pack lib（lib/events/research-references.ts） / ② 行为
- DSH 不变量：不适用（同源缺失：三处 `.md` 判定）
- 触及面：pack 公共行为 — 研究引用解析
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/events-fold/poc-evidence-ref-md-case.ts`

边界：② 行为（纯函数）

```text
isEvidenceCardName(Evidence.MD) = true
parseResearchRefToken(mention) = null
findNextResearchRef(mention)   = undefined
```

## 根因（假设 → 已证）

已证：`EVIDENCE_TOKEN_RE` / `INLINE_REF_RE` 的 `\.md` 没有 `/i`；`parseResearchRefToken` 拿到 `ev[3]` 后还调用
`isEvidenceCardName`（接受大写），但根本走不到。BUG-898 修了 EOF 读面，没修引用解析这一份。

## 牵出的失败类

- 同机制第 2 次（BUG-898 的 `.md` 大小写类）｜处置：类修 — `.md` 判定统一走 `hasMdExtension`/`isEvidenceCardName`，
  引用正则加 `i` 或改为不写死扩展名。

## 修法

`EVIDENCE_TOKEN_RE` 与 `INLINE_REF_RE` 的 `.md` 后缀改 `i`（或先由 `isEvidenceCardName` 判定）；顺带核对
`formatEvidenceMention` 的往返（format→parse 应恒等）。

## 修复判据

- `@drt_demo/evidence/Evidence.MD` → parse 出 evidence target；`findNextResearchRef` 命中。
- 小写 `.md` 保持现状（负控）。
- 非证据卡文件名仍拒绝。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/lib/events/research-references.spec.ts` BUG-928 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-references.ts",
    "tests/cockpit/lib/events/research-references.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/events/research-references.spec.ts -t BUG-928",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/events/research-references.spec.ts -t BUG-928",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/events/research-references.spec.ts"
  }
}
```
