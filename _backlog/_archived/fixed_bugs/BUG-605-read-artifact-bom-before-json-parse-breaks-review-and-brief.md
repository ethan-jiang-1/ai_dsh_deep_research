---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-605：`readArtifact` 在 `JSON.parse` 前未剥除 UTF-8 BOM，导致带 BOM 的 `readiness.json`（含 `FAIL`）/ `claims.json` / `verdicts` / `brief` 全部报 `invalid`

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — readArtifact 与 parseBriefDocument 在 JSON.parse 前统一剥除 UTF-8 BOM，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`review-readiness.ts` 与 `guards/policy.ts` 均显式剥除 UTF-8 BOM（`\uFEFF`），因此带 BOM 的 `review/readiness.json`、`review/claims.json` 等文件可通过写守卫与门禁校验。但在客户端统一读取通道 `readArtifact()` 中，代码先直接调用 `JSON.parse(text)` 再把结果交给 `decoder`，而 V8 的 `JSON.parse("\uFEFF{...}")` 直接抛出 `SyntaxError`，导致上述 JSON 工件在驾驶舱全部退化为 `invalid`——原本 `readiness: "FAIL"`（含关键驳回计数）会被状态页/终稿页降级为“未确认”，`claims`/`verdicts`/`brief` 全部加载失败。

## 分诊与授权
- 严重级：P1 — 写守卫放行带 BOM 的关键审查裁决文件，客户端 `readArtifact` 却静默解析失败为 `invalid`，可致关键 `FAIL` 裁决与证据声明丢失
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/artifact-read.ts`（240–251 行） / pack lib 读取契约边界
- DSH 不变量：单一规范解析口径 — 写守卫与前端读路径对 BOM 容忍度不得分裂
- 触及面：none — `readArtifact` JSON 解析入口局部缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 向 `readArtifact` 传入带 `\uFEFF` 前缀的合法 `readiness.json`、`claims.json`、`verdicts-r1.json`、`brief-v1.json`。
边界：`pack lib` / `artifact-read` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --input-type=module -e '
import { readArtifact } from "./packages/deep-research-pack/src/lib/run/artifact-read.ts"
import { parseReadinessDeclaration } from "./packages/deep-research-pack/src/lib/review/review-readiness.ts"
import { parseBriefDocument } from "./packages/deep-research-pack/src/lib/run/brief-schema.ts"
import { decodeClaims, decodeVerdicts } from "./packages/deep-research-pack/src/lib/run/claims-verdicts.ts"

const bom = "\uFEFF"
const readinessJson = JSON.stringify({ version: 2, readiness: "FAIL", conditional: false, counts: { critical: 2, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } })
const claimsJson = JSON.stringify({ version: 2, finalRef: 1, claims: [{ id: "C1", text: "Claim", critical: true, topics: ["T1"], evidence: [], urls: [] }] })
const verdictsJson = JSON.stringify({ version: 1, round: 1, verdicts: [{ claim_id: "C1", verdict: "unsupported", quote: "q", reason: "r", rechecked_urls: [], source_tier_ok: false }] })
const briefJson = JSON.stringify({ schemaVersion: 1, title: "T", subtitle: "S", thesis: { headline: "H", verdict: "V", stance: "split" }, kpis: [], tensions: [], comparisons: [], decisions: [], boundaries: { verifiedCount: 1, blindspots: [] } })

const files = {
  "review/readiness.json": bom + readinessJson,
  "review/claims.json": bom + claimsJson,
  "review/verdicts-r1.json": bom + verdictsJson,
  "final/brief-v1.json": bom + briefJson,
}
const view = { read: async (name) => ({ ok: true, value: { text: files[name] } }) }

console.log("D2:", {
  directReadiness: parseReadinessDeclaration(bom + readinessJson).ok,
  readiness: (await readArtifact(view, "review/readiness.json", { decoder: (_r, t) => parseReadinessDeclaration(t) })).state,
  claims: (await readArtifact(view, "review/claims.json", { decoder: decodeClaims })).state,
  verdicts: (await readArtifact(view, "review/verdicts-r1.json", { decoder: decodeVerdicts })).state,
  brief: (await readArtifact(view, "final/brief-v1.json", { decoder: (_r, t) => parseBriefDocument(t) })).state,
})
'
```

实测输出：
```
D2: {
  directReadiness: true,
  readiness: 'invalid',
  claims: 'invalid',
  verdicts: 'invalid',
  brief: 'invalid'
}
```

## 根因（假设 → 已证）
已证：`artifact-read.ts:245` 在调用 `decoder(parsed, text)` 前直接对原始 `text` 执行 `JSON.parse(text)`，未剥除 `\uFEFF` BOM（`parseBriefDocument` 等直接解析入口同样未剥除）。

## 牵出的失败类
前后端/守卫与读取器对 UTF-8 BOM 的预处理未收敛到共享文本归一化点。

## 修法

artifact-read.ts 与 brief-schema.ts 剥除首字符 U+FEFF 再送入 JSON 解码。

## 修复判据

tests/cockpit/lib/run/artifact-read.spec.mjs BUG-605 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/artifact-read.ts",
    "packages/deep-research-pack/src/lib/run/brief-schema.ts",
    "tests/cockpit/lib/run/artifact-read.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/run/artifact-read.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-605 readArtifact & parseBriefDocument：JSON.parse 前剥除 UTF-8 BOM（\\uFEFF）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/run/artifact-read.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/artifact-read.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
