# Agent Note: 终稿 HTML 只做沙盒内嵌与安全下载，不开同源执行面（BUG-789）

Status: implemented
Archived: 2026-12-30

## Problem

终稿精读台对工作区 HTML 报告有两条出口：内嵌预览用 `<iframe sandbox="" srcDoc={htmlView.text}>`
（无脚本、无同源权限），但工具栏「新窗打开」把同一段不可信 HTML 包成
`new Blob([text], { type: 'text/html' })` 并 `window.open(blobUrl)`：

- `blob:` URL 继承创建者文档的完整 Origin，新窗口里的 `<script>` 就在 DSH WebUI 同源执行；
- `window.open(url)` 未传 `noopener,noreferrer`，新窗口保留 `window.opener`，可反向操控宿主控制台。

内联 iframe 的沙盒因此被同一组件的第二个出口完全绕过——Stored XSS + Reverse Tabnabbing。

## Decision

1. **删除同源 blob 开窗出口**：终稿 HTML 不再经 `window.open` / 新标签页加载；组件内不存在
   `window.open` 调用。
2. **保留两条安全出口**：
   - 内嵌预览：`<iframe sandbox="" srcDoc={htmlView.text}>`（脚本与同源权限均被剥夺）；
   - 用户显式下载：`<a download>` + `text/html;charset=utf-8` blob，点击后立即移除 anchor 并延迟
     回收 URL。文件在应用外打开，不进入 DSH Origin。
3. **文案同步**：按钮由「新窗打开 / New window」改为「下载 HTML / Download HTML」；`client-ui.md`
   的终稿精读台合同同步为「内嵌 sandbox 渲染 + 安全下载」。

## Alternatives considered

- **只加 `noopener,noreferrer`**：能断 `window.opener`，但 blob 文档仍是同源，脚本可读写同源 API/
    存储；不解决 Stored XSS。否决。
- **CSP + sandbox 包装页**：可保留「新窗口」形态，但需要额外包装文档、正确转义 `srcdoc`，且
  `frame-src` 对 `about:srcdoc` 的浏览器差异要实测；安全收益与下载相同而攻击面更大。否决。
- **把 HTML 报告彻底移除**：lead 手写可视化成品是产品能力，内联沙盒预览已安全；没必要删。
  否决。
- **下载时用 `application/octet-stream`**：`download` 属性已强制保存；保持 `text/html` 让保存下来
  的文件可直接打开，语义更诚实。

## Consequences

- 工作区 HTML 不再有任何在 DSH Origin 执行脚本的路径；内嵌预览与下载都不执行不可信脚本。
- 用户从「新窗预览」改为「下载后本地打开」；这是有意的安全换 UX，文案与合同已同步。
- 后续若新增 HTML/SVG 预览或导出出口，必须复用「sandbox iframe 或 download」二选一，禁止
  同源 blob/document 直开。

## Verification

- `node_modules/.bin/vitest run --project spec tests/cockpit/client/v61-final-html.spec.ts`
  （新增 BUG-789 用例：点击只触发 `<a download>`、`window.open` 零调用、blob MIME 正确、
  组件源码无 `window.open`；注入旧 `window.open(blobUrl)` 后转红）。
- `pnpm test`、`pnpm typecheck`、`pnpm build`；本机未装 Chromium，`client-load.entry` 真浏览器
  证据记 NOT-RUN（不伪造绿）。

## Related

- BUG-789（`_backlog/_archived/fixed_bugs/BUG-789-research-final-blob-window-open-xss.md`）
