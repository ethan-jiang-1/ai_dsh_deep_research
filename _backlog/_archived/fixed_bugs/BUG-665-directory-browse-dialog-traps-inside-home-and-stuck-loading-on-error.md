---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-665：`DirectoryBrowseDialog` 缺失面包屑与上级目录导航导致 `$HOME` 外目录完全不可达，且首载失败永远卡在「正在读取…」

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在无 native 文件选择器（如 remote `browse` Web 宿主）点击「选择项目目录」或「添加研究目录…」打开包内 `DirectoryBrowseDialog` 时：
1. 尽管文件头注宣称「面包屑上溯」，对话框实际**既无面包屑也无 `..` 上一级目录与路径输入**：一旦进入两层子目录只能退回 `$HOME` 根目录，且**任何位于 `$HOME` 之外的目录**（如 `/data/research`、`/opt/...`、`/mnt/...`、`/Volumes/...` 或 Windows 其他盘符）完全无法导航到达；
2. 若首次 `listDirectory(undefined)` 失败，`listing` 为 `null` 且 `busy` 置回 `false`，顶部路径栏仍永久显示「正在读取…」（`directoryBrowseLoading`），与下方错误提示矛盾且没有「重试」按钮。

## 分诊与授权
- 严重级：P1 — `browse` 模式下用户无法选择 `$HOME` 外的任意研究工作区，也无法逐级向上导航，首载报错时停留在假 loading 态无重试入口。
- 表面 / 边界：client（`DirectoryBrowseDialog.tsx` + `directory-browse.ts` × `vendor/dsh` `directory-picker`）/ ② 行为（UI 交互与类型裁剪）
- DSH 不变量：fail-loud（错误态不得继续显示「正在读取…」；不可丢失宿主已返回的 `crumbs`）
- 触及面：none — 局部弹窗交互补齐
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码必现（`DirectoryBrowseDialog.tsx:95-129` + `directory-browse.ts:21-27` vs `vendor/dsh/packages/host/directory-picker/src/types.ts:21`）
边界：② 行为（`DirectoryBrowseDialog` 组件交互）
1. 在 `browse` 能力宿主触发 `chooseWorkspace()` 打开 `DirectoryBrowseDialog`；
2. 观察路径栏与列表：宿主 `DirectoryListing` 返回了 `crumbs: DirectoryEntry[]`，但 `DirectoryListingLike` 未读取 `crumbs`，界面仅渲染「主目录」行（`listing.home !== listing.path`）和直属子目录 `entries`；
3. 试图进入 `/tmp/ws` 或 `/data/ws`（`$HOME` 之外）：无上级导航、无面包屑、无路径跳转，无法离开 `$HOME` 子树；
4. 模拟 `listDirectory(undefined)` reject：`listing === null` 导致第 97 行一直渲染 `t('directoryBrowseLoading')`（`正在读取…`）且「选择此目录」禁用、无重试按钮。

## 根因（假设 → 已证）
1. `vendor/dsh/packages/host/directory-picker/src/types.ts:21` 已提供 `crumbs: DirectoryEntry[]` 祖先链，但 `directory-browse.ts:21-27` 的 `DirectoryListingLike` 丢弃了 `crumbs` 字段，`DirectoryBrowseDialog.tsx:108-128` 仅实现了一键回 `listing.home` 按钮；
2. `DirectoryBrowseDialog.tsx:97` 无条件用 `listing?.path ?? t('directoryBrowseLoading')` 展示当前路径，未区分 `busy` 与 `error !== null && listing === null`。

根因证据：`DirectoryBrowseDialog.tsx:23-131` + `directory-browse.ts:21-27` + `vendor/dsh/packages/host/directory-picker/src/types.ts:21`。
DSH 不变量：fail-loud（初始加载失败却仍展示 loading 文案）。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（按 `vendor` `DirectoryListing` 真契约渲染 `crumbs` 面包屑及重试/错误态拆分；`BUG-644` 单测未渲染 `DirectoryBrowseDialog.tsx`）

## 修法
1. 在 `DirectoryListingLike` 中补全 `readonly crumbs?: readonly DirectoryEntryLike[]`（来自宿主 `DirectoryListing`），在 `DirectoryBrowseDialog.tsx` 顶部路径栏渲染可点击的面包屑导航（允许上溯至 `/` 根目录并直达 `$HOME` 之外路径）；
2. 当 `listing === null && error !== null && !busy` 时，路径栏不显示 `directoryBrowseLoading`（改为 `directoryBrowseUnavailable` / 空占位），并在错误区提供「重试」按钮调用 `load(undefined)`。

## 修复判据
1. 传入含 `/` → `Users` → `dev` 的 `crumbs` 时，弹窗展示可点击面包屑，用户可逐级返回父目录并离开 `$HOME` 到达 `/data/...` 等任意可读路径；
2. 首次 `listDirectory(undefined)` 失败时不再显示「正在读取…」，点击「重试」可重新请求并恢复目录列表；
3. 负控：未修复前渲染 `DirectoryBrowseDialog` 既无父目录按钮、首载失败也显示「正在读取…」。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/directory-browse.ts",
    "packages/deep-research-pack/src/client/DirectoryBrowseDialog.tsx",
    "packages/deep-research-pack/src/client/DirectoryBrowseDialog.module.css",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-665\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "弹窗无 crumbs 面包屑脱离主目录，首载失败卡在加载文案无不可用态与重试按钮"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-665\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
