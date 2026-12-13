---
status: 已修
severity: P0
opened: 2026-12-13
---

# BUG-789：`ResearchFinalTab` 的「新窗口打开 HTML」以同源 `blob:` + 无 `noopener` 的 `window.open` 渲染未消毒报告 HTML，形成 Stored XSS 与 Reverse Tabnabbing

> 严重级别：P0｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-final-html-download-not-window](../../../notes/implemented/bug-fix/2026-12-13-final-html-download-not-window.md)）

## 症状
在研究终稿面板（`ResearchFinalTab`）打开工作区产出的 HTML 终稿（如 `report.html` / `deck.html`）时，内联预览区使用 `<iframe sandbox="" srcDoc={htmlView.text} />` 禁用脚本与同源权限；但点击「在新窗口打开」调用 `openHtmlNewWindow` 后，会把原始 `htmlView.text` 包装为 `new Blob([htmlView.text], { type: 'text/html' })`，经 `URL.createObjectURL(...)` 生成 `blob:<DSH-WebUI-origin>/...` URL，并直接单参调用 `window.open(url)`（无 `'noopener,noreferrer'`、无 CSP、无 sandbox）。

一旦工作区 HTML 报告携带 `<script>`（无论是模型直接生成，还是抓取外部网页内容被拼入报告），新标签页即在 DSH WebUI **同一 Origin** 下执行任意 JavaScript，并通过 `window.opener` 反向操控或劫持 DSH 主控制台。

## 分诊与授权
- 严重级：P0 — 同源 Stored XSS + Reverse Tabnabbing，可越权调用 DSH WebUI 同源 API、读取会话状态或借助 `window.opener` 劫持宿主控制台
- 表面 / 边界：client（`research-final`） / 源码 AST 验证与浏览器窗口边界（Web UI 新窗口打开路径）
- DSH 不变量：host/client 安全边界（工作区模型产物为非可信 HTML，不能在宿主 Origin 执行主动脚本）
- 触及面：client（`ResearchFinalTab.tsx` 终稿打开交互与 CSP/下载隔离契约）
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W6 — 单卡（不可信 HTML 出口）；批 Note：[2026-12-13-final-html-download-not-window](../../../notes/implemented/bug-fix/2026-12-13-final-html-download-not-window.md)

## 复现
复现状态：稳定 — AST 与源码实证（`packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx` L542–L547 与 L634–L640）
边界：client / 源码 AST 校验（`node --import tsx/esm`）

```sh
node --import tsx/esm -e "
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const p = 'packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx';
const sf = ts.createSourceFile(p, readFileSync(p, 'utf8'), ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
let fn = '', openArgs = -1, sandboxIframe = false;
const walk = (n) => {
  if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'openHtmlNewWindow') {
    fn = n.getText(sf);
    n.forEachChild(function sub(c) {
      if (ts.isCallExpression(c) && c.expression.getText(sf) === 'window.open') openArgs = c.arguments.length;
      c.forEachChild(sub);
    });
  }
  if ((ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && n.tagName.getText(sf) === 'iframe') {
    if (n.getText(sf).includes('sandbox=\"\"') && n.getText(sf).includes('srcDoc={htmlView.text}')) sandboxIframe = true;
  }
  n.forEachChild(walk);
};
walk(sf);
console.log({ sandboxIframe, openArgs, fn });
"
```

实测输出：
- `sandboxIframe: true`（L634–L640 内联 `<iframe sandbox="" srcDoc={htmlView.text} />` 明示将 `htmlView.text` 视为不可信 HTML）；
- `openArgs: 1`，`openHtmlNewWindow` 实现为：
  - `const url = URL.createObjectURL(new Blob([htmlView.text], { type: 'text/html' }))`
  - `window.open(url)`
  - 既未传 `'noopener,noreferrer'`，也未注入限制脚本的 `<meta http-equiv="Content-Security-Policy" ...>` / sandbox 隔离或转为下载。

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx` 内联预览通过 `<iframe sandbox="" srcDoc={htmlView.text} />` 剥夺了 `allow-scripts` 与 `allow-same-origin`，但旁路「新窗口打开」按钮直接创建同源 `text/html` `Blob` URL 并调用单参 `window.open(url)`。按 HTML 规范，同源文档经 `URL.createObjectURL` 派生出的 `blob:` URL 继承创建者文档的完整 Origin，`window.open(url)` 又继承 `window.opener` 引用且没有任何 sandbox/CSP 约束，导致内联 iframe 沙盒被新窗口入口彻底绕过。

根因证据：`packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx` L542–L547 与 L634–L640 AST 检查结果一致。
DSH 不变量：不可信模型/外部工作区 HTML 不得在宿主 Origin 上下文执行脚本或拿到 `window.opener`。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（审计客户端全部 `Blob` / `createObjectURL` / `window.open` / `dangerouslySetInnerHTML` / HTML 渲染出口）
- 需同步核查 `ResearchFinalTab` 与其他视图对工作区文件（HTML / SVG / Markdown 内嵌原生 HTML）的预览与新窗口打开策略是否使用一致的 CSP/sandbox/下载降级边界。

## 修法
1. 在客户端消除同源未沙盒 `text/html` `blob:` 文档新窗口执行入口：若需保留浏览器预览，应在下载保存（`download` 属性 / `application/octet-stream`）与「包裹在强沙盒外框页面或带严格 `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; script-src 'none';">` 的静态文档 + `'noopener,noreferrer'`」间择一；绝不能将未限制的 `text/html` Blob 暴露在同源上下文且带 `window.opener` 打开；
2. 对 `ResearchFinalTab.tsx` 补客户端单测与真浏览器 Playwright 回归，验证 `<script>window.__xss=1; window.opener...</script>` 在点击「新窗口打开」时既不能执行脚本，也无法访问宿主 `window.opener` 与同源状态。

## 修复判据
- 报告例（`<script>` 与 `onload`/`onerror` 载荷位于 `htmlView.text`）在「新窗口打开」触发时无法执行任意同源 JS，且新窗口中 `window.opener` 为 `null` 或窗口以安全下载/无脚本视图打开；
- 邻接变体：`text/html`、`image/svg+xml` 等可激活脚本 MIME 类型若经同组件或同层打开，均不可在 DSH Origin 执行脚本；
- 负控/互补态：合法静态 CSS 排版 HTML 报告（如无外链脚本的 `deck-html` 渲染结果）仍可正常内联预览或下载/安全查看。

## 修复关联
修复已进树（W6 批）：删除 `window.open(blob:)` 同源出口，内嵌预览保留 `<iframe sandbox="">`，用户显式导出改为 `<a download>`；`window.opener` 不再存在。去向：implemented — 批 Note [2026-12-13-final-html-download-not-window](../../../notes/implemented/bug-fix/2026-12-13-final-html-download-not-window.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx", "packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx", "packages/deep-research-pack/src/client/locales/zh-cockpit.ts", "packages/deep-research-pack/src/client/locales/en-cockpit.ts", "tests/cockpit/client/v61-final-html.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/client/v61-final-html.spec.ts -t 'BUG-789'（注入旧 window.open(blobUrl)）", "exit": 1, "output": "window.open 零调用断言失败 / download 断言失败" },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/client/v61-final-html.spec.ts -t 'BUG-789'", "exit": 0 },
  "guard": { "path": "tests/cockpit/client/v61-final-html.spec.ts" }
}
```

真浏览器 `client-load.entry` 本机未跑（Chromium 未安装，按 NOT-RUN 记录，不伪造绿）；同边界证据 = jsdom 点击只触发 `<a download>`、`window.open` 零调用、组件源码无 `window.open` + 内嵌 iframe 仍 `sandbox=""`。邻接变体：SVG/其他可激活脚本 MIME 若后续新增预览出口，同样不得走同源 blob 文档。
