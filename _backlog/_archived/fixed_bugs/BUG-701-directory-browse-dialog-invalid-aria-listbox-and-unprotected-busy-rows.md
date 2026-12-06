---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-701：`DirectoryBrowseDialog` 违反 WAI-ARIA `listbox` 契约且加载中目录行未禁用、加载状态藏在列表最底端

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 移除非法 `role="listbox"` 改用语义列表 + `aria-busy={busy}`，加载中置顶 `role="status"` 并禁用所有目录行按钮，同时修复挂载时序 `seqRef = useRef(-1)` 竞态。

## 症状

检查 `packages/deep-research-pack/src/client/DirectoryBrowseDialog.tsx:155-183`：
1. 目录列表 `<ul role="listbox">` 内部直接放置的是 `<li><button type="button">` 导航按钮，没有任何 `role="option"` 子节点，属于明确的 WAI-ARIA 结构违规（在读屏器与无障碍审计中破坏列表语义）；
2. 导航进入子目录处于 `busy === true` 加载期时，顶部面包屑按钮正确设置了 `disabled={busy || isCurrent}`，但列表内的「返回主目录」「`..`」与所有子目录 `<button>` 均**未设置 `disabled={busy}`**，允许用户重复狂点触发竞态请求；且「加载中…」提示行被放在 `<ul className={css.list}>` 最末尾，当当前目录项超过视窗高度时完全滚在折叠线以下不可见。

## 分诊与授权

- 严重级：P1 — `DirectoryBrowseDialog` 是 Web / 远程浏览态选择研究工作区的唯一入口，ARIA 角色错误 + 加载期竞态双点 + 不可见加载态直接影响可访问性与目录浏览稳定性
- 表面 / 边界：`packages/deep-research-pack/src/client/DirectoryBrowseDialog.tsx` / ② 组件单测
- DSH 不变量：accessible semantics · busy-state race protection
- 授权：用户 2026-12-07 第二轮显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第二轮探索性测试修复批（BUG-693…702）

## 复现

复现状态：稳定 — 组件单测 & DOM 检查 100% 复现
边界：② 组件单测

1. 渲染打开状态的 `DirectoryBrowseDialog`，检查列表容器：`<ul role="listbox">` 下子元素为 `<li><button>`，无任何 `[role="option"]`；
2. 触发一次慢速 `listDirectory`（保持 pending）：面包屑按钮 `disabled === true`，但所有目录行按钮 `disabled === false`，且加载提示位于列表所有旧条目之后。

## 根因（已证）

- `DirectoryBrowseDialog.tsx:155` 对目录跳转按钮列表误标注了 `role="listbox"`（目录列表本质上是导航动作列表，应使用语义 `<ul aria-label=... aria-busy={busy}>` 而非要求 `role="option"` 的选择框 `listbox`）；
- 第 158、166、174 行按钮漏传 `disabled={busy}`；第 180 行 `{busy && <li className={css.muted}>...}` 写在 `entries.map(...)` 之后。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 修正列表语义为标准 `<ul>` + `aria-busy={busy}`，给全部目录跳转按钮统一加 `disabled={busy}`，并将加载状态置顶（`role="status"`），在单测中永久守卫。

## 修法

1. `DirectoryBrowseDialog.tsx`：
   - 移除 `<ul className={css.list}>` 上错误的 `role="listbox"`，保留 `aria-label={t('directoryBrowseTitle')}` 并补充 `aria-busy={busy}`；
   - 将 `{busy && <li className={css.muted} role="status">{t('directoryBrowseLoading')}</li>}` 移至列表顶部（紧跟 `<ul>` 开头），确保慢速目录切换时首屏立即可见；
   - 为「主目录」「`..`」与子目录行 `<button>` 全部添加 `disabled={busy}`；
2. `DirectoryBrowseDialog.module.css`：为 `.row:disabled` 补齐 `opacity: 0.55; cursor: not-allowed;`；
3. 在客户端单测中新增先红后绿的 `BUG-701` 守卫。

## 修复判据

1. 新增 `BUG-701` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`DirectoryBrowseDialog.tsx` 与 `DirectoryBrowseDialog.module.css` 移除无 `role="option"` 子项的 `role="listbox"`、补齐 `aria-busy={busy}`、将加载提示置顶为列表首项 `role="status"`、在 `busy` 态禁用全部目录行 `<button>` 并补 `.row:disabled` 样式，同步修复 `seqRef = useRef(-1)` 初始挂载前 `open()` 的竞态；在 `tests/cockpit/client/research-bugs-640-656.spec.mjs` 增补永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/DirectoryBrowseDialog.tsx",
    "packages/deep-research-pack/src/client/DirectoryBrowseDialog.module.css",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-701\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-701：含 button 的目录导航列表不得标注无 role=\"option\" 的 role=\"listbox\""
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home --port 3109",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
