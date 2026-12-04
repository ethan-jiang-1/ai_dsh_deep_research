---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-627：`deriveBusinessBrief` 在 HITL2 审批待决时隐藏 `conflict` 与 `unconfirmed` 审查告警（`unknownLine: null`）

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — deriveBusinessBrief 在 HITL2 待拍板遇 review conflict/unconfirmed 时于 unknownLine 告警，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 HITL2 交付审阅等待用户决策时（`hitl.kind === 'pending' && hitl.target === 'hitl2'`），`brief-fold.ts:107, 118` 仅把 `inputs.review.kind === 'fail'` 映射出阻塞提醒行 `unknownLine`。当对抗审查结果为 `conflict`（如 `review/readiness.json` 为 `FAIL` 而 `review.md` 声称 `PASS`）或 `unconfirmed`（如 `review/readiness.json` 缺失/损坏不可读）时，`deriveBusinessBrief` 返回 `unknownLine: null`，在 HITL2 商业简报上完全隐匿审查冲突与未确认风险，诱导用户在无警告状态下放行交付。

## 分诊与授权
- 严重级：P1 — 审查门控出现冲突或未确认时，HITL2 最终审批简报却静默隐藏警告行
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/brief-fold.ts`（107, 118 行） / pack lib 简报折算边界
- DSH 不变量：fail-loud — 审查 `conflict` / `unconfirmed` 与 `fail` 同属未通过可信审查，在 HITL2 审批门前不得静默
- 触及面：none — `brief-fold.ts` 条件遗漏
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 直接用 `review.kind = 'fail' / 'conflict' / 'unconfirmed'` 调用 `deriveBusinessBrief`。
边界：`pack lib` / `brief-fold` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --input-type=module -e '
import { deriveBusinessBrief } from "./packages/deep-research-pack/src/lib/run/brief-fold.ts"
const mk = (reviewKind) => deriveBusinessBrief({
  kind: "bound", hitl: { kind: "pending", target: "hitl2", questions: 0 },
  question: { kind: "ok", line: "Q" }, review: { kind: reviewKind },
  currentStage: "Review", findingsPresent: true, delivered: false, versions: 1, lastDecisionKind: null, openItems: [],
})
console.log("D-R2-4:", { fail: mk("fail").unknownLine, conflict: mk("conflict").unknownLine, unconfirmed: mk("unconfirmed").unknownLine })
'
```

实测输出：
```
D-R2-4: { fail: '审查未决项已按上限升级到本次审阅——由你裁决', conflict: null, unconfirmed: null }
```

## 根因（假设 → 已证）
已证：`brief-fold.ts:107` 写成 `const reviewIsFail = inputs.review.kind === 'fail'`，漏掉 `conflict` 与 `unconfirmed` 两种非 `pass` 终态。

## 牵出的失败类
在布尔判断中只枚举 `'fail'` 而遗漏同源三态/四态里的 `'conflict'` 与 `'unconfirmed'`（与历史 `BUG-581` 同类漏判）。

## 修法

brief-fold.ts 不再仅对 fail 输出风险提示，conflict 与 unconfirmed 一并写入 unknownLine 且不亮 PASS。

## 修复判据

tests/cockpit/lib/run/brief-fold.spec.mjs BUG-627 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/brief-fold.ts",
    "tests/cockpit/lib/run/brief-fold.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/run/brief-fold.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-627 deriveBusinessBrief：HITL2 待拍板遇 review conflict/unconfirmed 时 unknownLine 必须显式告警"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/run/brief-fold.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/brief-fold.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
