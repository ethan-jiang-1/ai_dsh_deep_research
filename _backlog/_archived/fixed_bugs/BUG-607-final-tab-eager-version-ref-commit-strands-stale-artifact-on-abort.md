---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-607：`ResearchFinalTab` 在 `load()` 完成前提前写入 `versionRef.current = token`，切页中止后永久滞留旧版终稿且不亮更新提示

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — ResearchFinalTab 仅在 load 成功后提交 versionRef，避免切页中止滞留旧终稿，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当 `ResearchFinalTab` 在后台更新为新版（如 `v2`）后用户切回该页签时，可见监听检测到 `token !== versionRef.current` 并启动 `load(controller.signal)`；但代码在 `load()` 完成前就提前执行 `versionRef.current = token`。若用户在读取尚未完成时切走页签触发 `controller.abort()`，`load` 放弃更新界面（屏幕仍停在 `STALE_V1_READER`）。此后用户再次切回该页签或等待 30 秒轮询时，`fetchWatchVersion` 返回相同的 `token`，被误判为「已消费最新版本」，既不重新加载新版，也不显示「终稿已更新」横幅，终稿页被永久锁死在旧内容。

## 分诊与授权
- 严重级：P1 — 页签快速切换即可永久丢失终稿更新并无提示地一直展示过期版本
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx`（257–263, 280 行） / JSDOM 客户端组件边界
- DSH 不变量：fail-loud / 状态同步 — 版本游标只能在加载提交成功后推进，不得在异步读取开始前抢先提交
- 触及面：none — 客户端终稿页签版本游标竞态缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 渲染 `ResearchFinalTab`，在 `visible: true` 触发新版读取挂起期间切至 `visible: false` 再切回 `visible: true`。
边界：`client` / JSDOM 组件边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --input-type=module -e '
import { createElement } from "react"
import { zh } from "./packages/deep-research-pack/src/client/locales.ts"
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from "./tests/cockpit/client-dom-helpers.mjs"
const { ResearchFinalTab } = await import("./packages/deep-research-pack/src/client/ResearchFinalTab.tsx")
const { render, cleanup, act } = await loadRtl()
const tZh = makeTranslator(zh)

let releaseSlowRead = null, gateSlowRead = false
const base = makeMaliciousRunSource({
  tree: { drt_demo: { final: { "v1.md": "# Report\n\nSTALE_V1_BODY\n", "readable-v1.md": "# Reader\n\nSTALE_V1_READER\n" } } },
  versions: { "drt_demo/final/v1.md": "ver-1", "drt_demo/final/readable-v1.md": "rver-1" },
})
const source = {
  ...base.source,
  read: async (path, opts) => {
    if (gateSlowRead && path.endsWith("final/v1.md")) await new Promise((r) => { releaseSlowRead = r })
    return base.source.read(path, opts)
  },
}
let visible = true
const makeProps = () => ({
  sessionId: "s1", t: tZh,
  useTabInfo: () => ({ tab: { navigation: { address: "dsh-resource://file/session/s1/drt_demo/final.md" }, visible, actions: { openTab: () => {}, openResource: () => {}, bindCommands: () => () => {} } } }),
  runSource: () => source,
})
const v4 = render(createElement(ResearchFinalTab, makeProps()))
await flushUi(act)
const initOk = v4.container.textContent.includes("STALE_V1_READER")
visible = false; v4.rerender(createElement(ResearchFinalTab, makeProps())); await flushUi(act)
base.update({
  tree: { drt_demo: { final: { "v1.md": "# Report\n\nFRESH_V2_BODY\n", "readable-v1.md": "# Reader\n\nFRESH_V2_READER\n" } } },
  versions: { "drt_demo/final/v1.md": "ver-2", "drt_demo/final/readable-v1.md": "rver-2" },
})
gateSlowRead = true
visible = true; v4.rerender(createElement(ResearchFinalTab, makeProps())); await flushUi(act)
visible = false; v4.rerender(createElement(ResearchFinalTab, makeProps())); await flushUi(act)
gateSlowRead = false; if (releaseSlowRead) releaseSlowRead(); await flushUi(act)
visible = true; v4.rerender(createElement(ResearchFinalTab, makeProps())); await flushUi(act); await flushUi(act)
console.log("D4:", { initOk, stillStale: v4.container.textContent.includes("STALE_V1_READER"), hasFresh: v4.container.textContent.includes("FRESH_V2_READER"), staleBanner: v4.container.textContent.includes(zh.finalUpdated) })
cleanup(); process.exit(0)
'
```

实测输出：
```
D4: { initOk: true, stillStale: true, hasFresh: false, staleBanner: false }
```

## 根因（假设 → 已证）
已证：`ResearchFinalTab.tsx:261` 在调用 `void load(controller.signal)` 之前即赋 `versionRef.current = token`，导致请求被切页 `abort()` 后版本号已被提前吞掉，后续恢复可见与 30 秒轮询均跳过更新。

## 牵出的失败类
异步拉取前提前推进已读游标（eager watermark commit），遇到取消/失败时永久丢失变更信号。

## 修法

ResearchFinalTab.tsx 延后提交 loaded versionRef 至读取成功落定，切回可重新触发加载最新内容。

## 修复判据

tests/cockpit/client/final-studio-r2.spec.mjs BUG-607 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "tests/cockpit/client/final-studio-r2.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/final-studio-r2.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-607 ResearchFinalTab：切回触发新版加载期间被切走 abort，再切回必须成功拉取最新 v2 内容"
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
