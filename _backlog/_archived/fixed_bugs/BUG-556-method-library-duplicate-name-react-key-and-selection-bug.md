---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-556：`MethodLibraryView` 对重名条目以 `entry.name` 作 React `key` 与选中判据，导致报错及两行同时高亮且第二条无法查看

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — 我的库条目经 mineEntryKeys 生成防撞唯一键并用引用/实例键驱动选中（内置列表严格保留 BUG-069 canonical 契约），去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
`foldLibrary` 刻意保留 `method-library.md` 里的重名条目（允许两段 `## 重名打法` 共存于库文件并提示冲突），但 `MethodLibraryView` 左侧列表以 `entry.name` 作为 React `key` 和 `selectedName === entry.name` 选中键，导致存在两条同名条目时：
1. 控制台抛出 React `Encountered two children with the same key` 运行时警告；
2. 两条目录行同时呈现 `aria-current="true"` 选中高亮（`selectedRowsBefore: 2`）；
3. 点击第二条重名条目时，仍旧只能看到第一条的内容，且两行继续同时高亮，无法独立查看或区分第二条详情。

## 分诊与授权
- 严重级：P2（官方已预期的重名冲突场景下，UI React key 冲突且无法查看第二条重名条目的具体内容）
- 表面 / 边界：`packages/deep-research-pack/src/client/MethodLibraryView.tsx`、`useLibraryData.ts`、`model.ts`
- DSH 不变量：无运行时 React key 报错 / 列表选择单一性与详情对应一致
- 触及面：`packages/deep-research-pack/src/client/MethodLibraryView.tsx`、`packages/deep-research-pack/src/client/method-library/useLibraryData.ts`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — RTL 渲染含两条同名 `## 重名打法` 条目的 `MethodLibraryView`（`explore-rtl-probe-4.mjs`）
边界：keyless，传入含两个 `## 重名打法` 节的 `method-library.md` 文本

实测输出（`explore-rtl-probe-4.mjs`）：
```json
{
  "rowCount": 2,
  "selectedRowsBefore": 2,
  "selectedRowsAfterClickSecond": 2,
  "reactKeyErrors": [
    "Warning: Encountered two children with the same key, `重名打法`..."
  ]
}
```

## 根因（假设 → 已证）
已证：`MethodLibraryView` / `useLibraryData` 只记录 `selectedName: string | null` 而不记录条目在库中的稳定索引/序号（例如 `${entry.name}#${index}`），且渲染 `LibraryRow` 直接用 `key={entry.name}` 与 `selected={selected?.name === entry.name}`。

## 牵出的失败类
- 同机制第 1 次｜处置：核对 Hub `RunsView` 是否也会在同 slug 现身跨桶（root vs archive vs _abandoned）时出现同名 `key` 碰撞（`RunsView` 用 `rootPath` 较好，可复核确认）

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：渲染与局部选中引入位置唯一标识（`key={`${entry.name}:${idx}`}` + `selectedKey`），写操作仍按规则禁止歧义同名写并保留冲突提示条，但允许逐条只读审阅各自正文。

## 修复判据
1. 含重名条目的 `method-library.md` 渲染无 React duplicate `key` 警告。
2. 同一时间只有当前点击那一行带有 `aria-current="true"`，点击第 2 条重名条目可正确切换到第 2 条正文。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/model.ts",
    "packages/deep-research-pack/src/client/method-library/useLibraryData.ts",
    "packages/deep-research-pack/src/client/MethodLibraryView.tsx",
    "tests/cockpit/client/method-library/method-library-model.spec.mjs",
    "tests/cockpit/client/method-library/method-library-views.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/method-library/method-library-model.spec.mjs tests/cockpit/client/method-library/method-library-views.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-556：model.ts 必须导出 mineEntryKeys / 我的库同名条目不得报 React key 警告或点选第二条失效"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/method-library/method-library-model.spec.mjs tests/cockpit/client/method-library/method-library-views.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/method-library/method-library-views.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
