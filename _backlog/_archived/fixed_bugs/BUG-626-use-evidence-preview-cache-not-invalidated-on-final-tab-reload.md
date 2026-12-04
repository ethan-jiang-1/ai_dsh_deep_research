---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-626：`useEvidencePreview` 仅在 `sessionId` 变化时清缓存，终稿显式刷新重载后仍返回旧证据卡内容

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — ResearchFinalTab 将 loadEpoch / cacheEpoch 传入 useEvidencePreview 依赖并重载清缓存，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `ResearchFinalTab` 精读台点击或悬停引用查看右侧「证据速览」时，`useEvidencePreview` 会把已读证据卡缓存进 `cacheRef`。但 `useEvidencePreview.ts:33-37` 仅在 `sessionId` 变化时清空 `cacheRef` 与 `inflightRef`；当用户在同会话中点击工具栏刷新（或点「终稿已更新 · 重新读取」）触发 `load()` 重载时，主文、`claims`、`verdicts` 与 `brief` 均已更新，唯独证据卡预览一直命中旧缓存（持续展示修改前的 `OLD_BODY`、`质量 C` 或历史读取报错）。

## 分诊与授权
- 严重级：P1 — 证据卡更新或修复后，在终稿精读台点刷新仍展示过期证据卡内容与错误质量评级
- 表面 / 边界：`packages/deep-research-pack/src/client/research-final/useEvidencePreview.ts`（33–37 行）、`ResearchFinalTab.tsx`（118–201, 301–303 行） / JSDOM 客户端组件边界
- DSH 不变量：单一刷新代次 — 显式/后台重读研究束时，附属子面板缓存必须同步失效重读
- 触及面：none — 客户端证据预览缓存失效遗漏
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 渲染全屏精读台打开 `evidence/e1.md`，更新磁盘内容后调用 `refresh()` 再点击同一引用。
边界：`client` / `ResearchFinalTab` + `useEvidencePreview` JSDOM 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --input-type=module -e '
import { createElement } from "react"
import { zh } from "./packages/deep-research-pack/src/client/locales.ts"
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from "./tests/cockpit/client-dom-helpers.mjs"
const { ResearchFinalTab } = await import("./packages/deep-research-pack/src/client/ResearchFinalTab.tsx")
const { render, fireEvent, cleanup, act } = await loadRtl()
const tZh = makeTranslator(zh)
const run = makeMaliciousRunSource({
  tree: {
    drt_demo: {
      final: { "v1.md": "# Report\n\n## Sec 1\nClaim [来源: evidence/e1.md].\n\n## Sec 2\nEnd.\n" },
      evidence: { "e1.md": "---\nquality: C\n---\n# Old Evidence\nOLD_BODY\n" },
    },
  },
})
let boundRefresh = null
const { container } = render(createElement(ResearchFinalTab, {
  sessionId: "s1", t: tZh,
  useTabInfo: () => ({
    sidebar: { fullscreen: true },
    tab: { navigation: { address: "dsh-resource://file/session/s1/drt_demo/final/v1.md" }, visible: true, actions: { openTab: () => {}, openResource: () => {}, bindCommands: (cmds) => { boundRefresh = cmds.refresh; return () => {} } } },
  }),
  runSource: () => run.source,
}))
await flushUi(act)
fireEvent.click(container.querySelector("button[title*=\"evidence/e1.md\"]"))
await flushUi(act)
const beforeReload = container.querySelector("[data-testid=\"final-studio-inspector\"]")?.textContent
run.update({
  tree: {
    drt_demo: {
      final: { "v1.md": "# Report\n\n## Sec 1\nUpdated claim [来源: evidence/e1.md].\n\n## Sec 2\nEnd.\n" },
      evidence: { "e1.md": "---\nquality: A\n---\n# Updated Evidence\nNEW_BODY\n" },
    },
  },
})
act(() => { boundRefresh() })
await flushUi(act)
fireEvent.click(container.querySelector("button[title*=\"evidence/e1.md\"]"))
await flushUi(act)
const afterReload = container.querySelector("[data-testid=\"final-studio-inspector\"]")?.textContent
console.log("D-R2-3:", { beforeReload, afterReload })
cleanup(); process.exit(0)
'
```

实测输出：
```
D-R2-3: {
  beforeReload: '核查清单 (0)证据速览Old Evidence质量 C未分级evidence/e1.mdOLDBODY分屏固定打开',
  afterReload: '核查清单 (0)证据速览Old Evidence质量 C未分级evidence/e1.mdOLDBODY分屏固定打开'
}
```

## 根因（假设 → 已证）
已证：`useEvidencePreview.ts:33-37` 仅把 `[sessionId]` 作为缓存重置依赖，`ResearchFinalTab.tsx` 重载研究束（及切换 `bundle` 路径）时未向 `useEvidencePreview` 传递递增加载代次（`reloadEpoch`）或调用 `invalidate()`。

## 牵出的失败类
子 hook 按 `sessionId` 粒度缓存资源，忽略同一会话内重载/更新事件与 `bundle` 切换。

## 修法

useEvidencePreview.ts 与 ResearchFinalTab.tsx 绑定 cacheEpoch 与 loadEpoch 触发，刷新终稿即时失效证据预览缓存。

## 修复判据

tests/cockpit/client/final-studio-r2.spec.mjs BUG-626 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/useEvidencePreview.ts",
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "tests/cockpit/client/final-studio-r2.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/final-studio-r2.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-626 ResearchFinalTab & useEvidencePreview：终稿刷新重载后必须失效证据 previews 缓存并呈最新内容"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/final-studio-r2.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/final-studio-r2.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
