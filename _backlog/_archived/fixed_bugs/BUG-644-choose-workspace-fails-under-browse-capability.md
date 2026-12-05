---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-644：`chooseWorkspace` 硬调原生 `uiWorkspace.pickDirectory()`，在 `browse` 模式下全部「添加/选择目录」入口报错失效

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 DSH `browse` 模式宿主（如非环回 `--host`、`allowsRemoteAuthorities`、SSH 远端或无系统文件框的无头 Linux）中：
1. 点击左侧栏「添加研究目录…」（`ResearchSidebarBrowser`）、按快捷键 `workspace.add`（`Meta+Alt+O`）、或点击空白首屏 `StartCard` 的「选择项目目录」按钮，均弹出报错提示：`directory picker failed: directoryPicker.pick needs the native capability; the composed picker serves "browse"`；
2. 同一会话中点击 Hero 原生 `WorkspacePicker` 却能正常打开「选择工作区目录」浏览器对话框。

## 分诊与授权
- 严重级：P1 — `browse` 模式下所有由插件接管的添加/切换研究目录与快捷键入口彻底不可用
- 表面 / 边界：`packages/deep-research-pack/src/client/workspace-boot.ts`（57–63 行）、`ResearchSidebarBrowser.tsx`（311 行）、`research-sidebar-wiring.ts`（200–206 行）、`StartCard.tsx`（352 行） / 真实 Chromium + `vendor/dsh` `browse` 能力边界
- DSH 不变量：表面替换对等性（接管 `sidebar.workspaces` 后应支持原生 `WorkspacePickFlow` / `browse` 与 `native` 双模式）
- 触及面：none — 客户端目录选择器接入缺失 `browse` 路径
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium + DSH Web 会话中点击「添加研究目录…」或按 `Meta+Alt+o`。
边界：`client` / `workspace-boot` 真浏览器边界 —
命令：`node --import tsx/esm runtime/smoke-workspace/exp-s4/probe.mjs`

实测输出：
```text
Sidebar notice alert after clicking 添加研究目录: "directory picker failed: directoryPicker.pick needs the native capability; the composed picker serves \"browse\""
Sidebar notice alert after Meta+Alt+O: "directory picker failed: directoryPicker.pick needs the native capability; the composed picker serves \"browse\""
Hero WorkspacePicker browse dialog opened?: true "选择工作区目录\n主目录\n..."
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/workspace-boot.ts:57-63` 的 `chooseWorkspace` 无条件调用 `await uiWorkspace.pickDirectory()`；而 `vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts:391-395` 及 `vendor/dsh/packages/api/workspace-controller/src/directory-picker.ts:54-57,106-118` 规定 `pickDirectory()` 强制要求 `'native'` 能力（`requireCapability('native', 'pick')`），在 `browse` 能力下直接拒绝。DSH 原生 `ui-workspace` 在 `browse` 模式下通过 `sidebar.workspaces.directoryFlow`（`WorkspacePickFlow`）提供目录浏览弹窗，而 `ResearchSidebarBrowser`（`priority: -1`）覆写了 `sidebar.workspaces` 且未挂载或调用 `directoryFlow` 机制。

## 牵出的失败类
- 同机制第 1 次｜处置：统一 `chooseWorkspace` 与 `browse` 目录流兼容（或复用 `ui-workspace` 的 `browse`/弹窗目录流能力）。

## 修法

`chooseWorkspace` 改为 native 优先：`pickDirectory()` 仅在「能力不可用」失败时退回包内目录浏览弹窗（`listDirectory` 原语 + `shell.overlay`），用户选定后照常登记 Workspace 并开 Lead 会话；其它失败原样上抛。


## 修复判据

- `browse` 宿主：侧栏「添加研究目录…」、`workspace.add` 快捷键与 `StartCard`「选择项目目录」都能打开目录浏览并成功登记工作区。
- 负控：权限/网络类失败必须原样上抛，**不得**静默改走浏览；native 可用时不打开浏览弹窗。
- 守卫 = `tests/cockpit/client/research-bugs-640-656.spec.mjs`（能力判定 + 请求存储 + boot 三分支）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/workspace-boot.ts",
    "packages/deep-research-pack/src/client/directory-browse.ts",
    "packages/deep-research-pack/src/client/directory-browse-wiring.ts",
    "packages/deep-research-pack/src/client/DirectoryBrowseDialog.tsx",
    "packages/deep-research-pack/src/client/DirectoryBrowseDialog.module.css",
    "packages/deep-research-pack/src/client/dsh-seam.ts",
    "packages/deep-research-pack/src/client/keys.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-644\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "directory picker failed: directoryPicker.pick needs the native capability; the composed picker serves \"browse\""
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-644\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
