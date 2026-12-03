---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-525：侧栏搜索清空丢焦点、错误提示条不可关闭、品牌按钮与「新研究」重复同名 aria-label

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — 品牌按钮拆分独立 sidebarBrandHomeAria、noticeBar 加可点击关闭钮、SidebarSearchBox 清空后焦点回落 inputRef，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

在新左侧栏（`ResearchSidebarShell` + `ResearchSidebarBrowser` + `SidebarRowMenu`）的常规交互走查中，实机端到端复现三处交互与无障碍细节缺陷：

1. **点击侧栏内联搜索框的「清空搜索」`×` 按钮后，输入框丢失焦点**：点击 `button[aria-label="清空搜索"]` 后搜索词清空，但焦点未回到 `research-sidebar-search-input`（实机实测 `focusAfterClear: false`），用户想换一个关键词重搜时必须再多点一次输入框。
2. **侧栏 `noticeBar` 报错条没有关闭按钮**：当归档/置顶/重命名/选目录任一操作失败触发 `setNotice(...)` 后，红色 `role="alert"` 条永久挂在左侧栏顶部，没有任何关闭按钮或自动清理入口，除非用户去触发下一次异步操作（且即便关闭重命名弹窗也不会清掉它）。
3. **侧栏左上角品牌按钮与下方主按钮共享完全相同的 `aria-label="新研究"`**：实机检测 `document.querySelectorAll('button[aria-label="新研究"]')` 命中两个按钮（`.brand` 与 `[data-testid="research-sidebar-new"]`），导致屏幕阅读器朗读重复歧义，也让按角色+可访问名定位的自动化测试命中歧义。

## 分诊与授权

- 严重级：P2 — 均为高频可见的基础交互/无障碍粗糙点，单独不阻断主流程但影响日常使用顺滑度与可测性。
- 表面 / 边界：`packages/deep-research-pack/src/client/SidebarRowMenu.tsx`、`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx`、`packages/deep-research-pack/src/client/ResearchSidebarShell.tsx` / client + 浏览器
- DSH 不变量：fail-loud — 持久错误条无法手动关闭；可访问名冲突
- 触及面：pack 公共行为 — 侧栏搜索、告警条与品牌入口无障碍属性
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 在实机通道 `http://127.0.0.1:3083` 真浏览器复现
边界：client + 浏览器

1. 打开侧栏搜索框，输入 `华为`，点击右侧 `button[aria-label="清空搜索"]`：
   - 观测：输入框值为空，但 `document.activeElement === input` 为 `false`。
2. 审查 [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx)（L309）：`{notice !== null && <div className={css.noticeBar} role="alert">{notice}</div>}`，无任何关闭按钮。
3. 在页面控制台查询 `document.querySelectorAll('button[aria-label="新研究"]').length`：
   - 观测：返回 `2`（分别为 `.brand` 按钮与 `[data-testid="research-sidebar-new"]` 主按钮）。

## 根因（假设 → 已证）

已证：
1. [SidebarRowMenu.tsx](../../../packages/deep-research-pack/src/client/SidebarRowMenu.tsx)（L306）的 `searchClear` 按钮 `onClick={onClear}` 未在清空后调用 `inputRef.current?.focus()`。
2. [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx)（L309）渲染 `noticeBar` 时未提供 dismiss 按钮（`onClick={() => setNotice(null)}`）。
3. [ResearchSidebarShell.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarShell.tsx)（L238, L254）把同一份 `newResearchLabel` 同时赋给了品牌 Logo 按钮和「新研究」主按钮的 `aria-label`。

## 牵出的失败类

- 同机制第 1 次｜处置：实例修（同批补齐聚焦回传、错误条关闭钮与差异化可访问名）

## 修法

待定（本轮不改代码）。① 清空搜索后立即 `inputRef.current?.focus()`；② 为 `noticeBar` 增加带双语 `aria-label` 的关闭按钮；③ 品牌按钮使用独立可访问名（如「Orca 深度研究 — 返回新研究」或对齐上游 `ui-sidebar` 语义）避免与主钮重名。

## 修复判据

1. 点击「清空搜索」后，搜索框内容清空且 `document.activeElement` 立即回到搜索输入框。
2. `noticeBar` 出现时包含可点击关闭按钮，点击后错误条立即移除。
3. `button[aria-label="新研究"]` 在整页唯一命中主「新研究」按钮。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/SidebarRowMenu.tsx",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.module.css",
    "packages/deep-research-pack/src/client/ResearchSidebarShell.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-525：button[aria-label=\"新研究\"] 命中两个按钮、noticeBar 无关闭钮且清空搜索丢焦点"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-sidebar-cockpit-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md)
- 批总卡：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
