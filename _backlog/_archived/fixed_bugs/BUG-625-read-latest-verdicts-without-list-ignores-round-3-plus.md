---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-625：`readLatestVerdicts` 在缺少 `view.list` 时硬编码只读 `r1`/`r2`，忽略 `verdicts-r3.json`+ 致高轮次 CRITICAL 驳回丢失

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — readLatestVerdicts 无 view.list 时按 r1,r2,r3... 连续探测并以高轮次覆盖低轮次结论，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`ClaimsVerdictsView` 接口声明 `list?` 为可选（`claims-verdicts.ts:174`），无 `list` 时 `readLatestVerdicts`（238–248 行）提供只读探测回退路径。但该回退硬编码只查 `[1, 'review/verdicts-r1.json']` 与 `[2, 'review/verdicts-r2.json']`——当多轮对抗审查进入第 3 轮及以上（`review/verdicts-r3.json`）并把某项 CRITICAL 结论改判为 `unsupported` 时，无 `list` 路径直接停在 `round: 2`，把 `C1` 继续显示为绿灯 `supported`。

## 分诊与授权
- 严重级：P1 — 第 3+ 轮对抗审查新增的 `unsupported` 关键驳回被静默忽略，前端把已驳回结论展成通过
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/claims-verdicts.ts`（238–248 行） / pack lib 裁决读取边界
- DSH 不变量：fail-loud — 裁决回退探测不得静默截断于第 2 轮而隐匿后续轮次的反对裁决
- 触及面：none — `readLatestVerdicts` 回退探测列表硬编码缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 使用无 `list()` 的 `ClaimsVerdictsView` 读取包含 `verdicts-r1..r3.json` 的运行束。
边界：`pack lib` / `claims-verdicts` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --input-type=module -e '
import { joinClaimsVerdicts, readClaimsAndVerdicts } from "./packages/deep-research-pack/src/lib/run/claims-verdicts.ts"
const claims = { version: 2, finalRef: 1, claims: [{ id: "C1", text: "Key metric", critical: true, topics: ["T1"], evidence: [], urls: [] }] }
const r1 = { version: 1, round: 1, verdicts: [{ claim_id: "C1", verdict: "supported", quote: "q1", reason: "ok", rechecked_urls: [], source_tier_ok: true }] }
const r2 = { version: 1, round: 2, verdicts: [{ claim_id: "C1", verdict: "supported", quote: "q2", reason: "ok", rechecked_urls: [], source_tier_ok: true }] }
const r3 = { version: 1, round: 3, verdicts: [{ claim_id: "C1", verdict: "unsupported", quote: "q3", reason: "falsified in r3", rechecked_urls: [], source_tier_ok: false }] }
const files = {
  "review/claims.json": JSON.stringify(claims),
  "review/verdicts-r1.json": JSON.stringify(r1),
  "review/verdicts-r2.json": JSON.stringify(r2),
  "review/verdicts-r3.json": JSON.stringify(r3),
}
const noListView = { read: async (name) => files[name] ? { ok: true, value: { text: files[name] } } : { ok: false, reason: "missing" } }
const res = await readClaimsAndVerdicts(noListView)
const summary = joinClaimsVerdicts(res.claims, res.verdicts)
console.log("D-R2-2:", { round: res.verdicts.value?.round, c1Status: summary.rows[0]?.status })
'
```

实测输出：
```
D-R2-2: { round: 2, c1Status: 'supported' }
```

## 根因（假设 → 已证）
已证：`claims-verdicts.ts:238-248` 无 `view.list` 时只顺序尝试 `verdicts-r1.json` 与 `verdicts-r2.json`，未按轮次递增探测 `verdicts-r3.json`、`verdicts-r4.json`… 直至连续缺失。

## 牵出的失败类
把多轮文件探测硬编码成有限两位元组 `[r1, r2]`，在第 3 轮静默截断。

## 修法

claims-verdicts.ts 移除固定 2 轮上限并在归并时按轮次升序/高轮覆盖前轮判决。

## 修复判据

tests/cockpit/lib/run/claims-verdicts.spec.mjs BUG-625 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/claims-verdicts.ts",
    "tests/cockpit/lib/run/claims-verdicts.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/run/claims-verdicts.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-625 readLatestVerdicts：无 view.list 时仍连续探测 r3+ 并以高轮次驳回覆盖前轮结论"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/run/claims-verdicts.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/claims-verdicts.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
