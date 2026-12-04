---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-606：`artifactPolicyOf` 与 `CitationHoverLayer` 对证据卡扩展名大小写敏感，导致 `.MD`/`.Md` 证据卡点击打开与悬停预览报 `invalid`

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — artifactPolicyOf 与 CitationHoverLayer 证据卡正则支持大小写混合 .MD/.Md，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`citation-linkify.ts`、`evidence-card.ts`、`artifact-content.ts` 与 `guards/policy.ts` 均支持混合大小写扩展名（如 `evidence/SEC-10K.MD`）的证据卡文件：报告中的 `[来源: evidence/SEC-10K.MD]` 会正常生成可点链接，`isEvidenceAddress` 返回 `true`。但点击进入 `ResearchEvidenceTab`（或在精读台预览）时，`artifactPolicyOf('evidence/SEC-10K.MD')` 因使用大小写敏感正则 `/^evidence\/[^/]+\.md$/` 返回 `null`，导致 `readArtifact` 直接短路为 `invalid`（显示「证据卡格式不合法——无法解析该文件」）；同时 `CitationHoverLayer` 悬停正则也大小写敏感，无法匹配标题预览。

## 分诊与授权
- 严重级：P1 — 已成链且通过守卫的 `.MD`/`.Md` 证据卡在驾驶舱内全部无法打开与预览
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/artifact-read.ts`（第 112 行）、`packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx`（第 22 行） / pack lib 与 JSDOM 组件边界
- DSH 不变量：单一路径正则契约 — 链接生成、地址识别与读取策略必须使用同一大小写不敏感匹配
- 触及面：none — `artifactPolicyOf` 与悬停正则大小写遗漏
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 链接化并打开 `evidence/SEC-10K.MD`。
边界：`pack lib` + `ResearchEvidenceTab` JSDOM 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --input-type=module -e '
import { createElement } from "react"
import { zh } from "./packages/deep-research-pack/src/client/locales.ts"
import { linkifyEvidenceCitations } from "./packages/deep-research-pack/src/lib/run/citation-linkify.ts"
import { isEvidenceAddress } from "./packages/deep-research-pack/src/lib/run/evidence-card.ts"
import { artifactPolicyOf } from "./packages/deep-research-pack/src/lib/run/artifact-read.ts"
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from "./tests/cockpit/client-dom-helpers.mjs"
const { ResearchEvidenceTab } = await import("./packages/deep-research-pack/src/client/ResearchEvidenceTab.tsx")
const { render, cleanup, act } = await loadRtl()
const tZh = makeTranslator(zh)

const linkified = linkifyEvidenceCitations("See [来源: evidence/SEC-10K.MD].")
const addr = "dsh-resource://file/session/s1/drt_demo/evidence/SEC-10K.MD"
console.log("D3 pre:", { linkified, isAddr: isEvidenceAddress(addr), policy: artifactPolicyOf("evidence/SEC-10K.MD") })

const run = makeMaliciousRunSource({
  tree: { drt_demo: { evidence: { "SEC-10K.MD": "---\nsource_url: https://sec.gov/10k\nretrieved_at: 2026-12-01\nquality: A\nfound_by: scout\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: sec.gov\n---\n# SEC 10-K\nValid body.\n" } } },
})
const { container } = render(createElement(ResearchEvidenceTab, {
  sessionId: "s1", t: tZh,
  useTabInfo: () => ({ tab: { navigation: { address: addr }, visible: true, actions: { openTab: () => {} } } }),
  runSource: () => run.source,
}))
await flushUi(act)
console.log("D3 dom:", { state: container.querySelector("[data-evidence-state]")?.getAttribute("data-evidence-state"), text: container.textContent })
cleanup(); process.exit(0)
'
```

实测输出：
```
D3 pre: {
  linkified: 'See [来源: evidence/SEC-10K.MD](evidence/SEC-10K.MD).',
  isAddr: true,
  policy: null
}
D3 dom: { state: 'invalid', text: '证据卡格式不合法——无法解析该文件。重试' }
```

## 根因（假设 → 已证）
已证：`artifact-read.ts:112`（`/^evidence\/[^/]+\.md$/`）与 `CitationHoverLayer.tsx:22`（`/(?:^|\/)(evidence\/[^/\s]+\.md)$/`）遗漏 `/i` 标志，与 `evidence-card.ts:32` / `citation-linkify.ts:13` 的大小写不敏感契约不一致。

## 牵出的失败类
同一资源路径正则在多处手写副本而未共享，修复一处后其他调用点仍残存大小写分裂。

## 修法

artifact-read.ts 与 CitationHoverLayer.tsx 将证据卡匹配正则改为 /i 大小写不敏感。

## 修复判据

tests/cockpit/client/final-evidence.spec.mjs 与 artifact-read.spec.mjs BUG-606 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/artifact-read.ts",
    "packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx",
    "tests/cockpit/client/final-evidence.spec.mjs",
    "tests/cockpit/lib/run/artifact-read.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/final-evidence.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-606 ResearchEvidenceTab & CitationHoverLayer：大小写混合扩展名 evidence/SEC-10K.MD 正常打开与悬停预览"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/final-evidence.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/final-evidence.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
