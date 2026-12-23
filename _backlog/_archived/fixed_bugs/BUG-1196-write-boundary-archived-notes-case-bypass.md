---
status: 已修
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1196：write-boundary ARCHIVED_NOTE_RE 区分大小写，macOS 上可用 Notes/Archived/ 绕过冻结守卫

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 大小写变异探索（Node v24.23.0 动态复现）

## 症状
在 macOS 默认大小写不敏感 APFS 上暂存 `Notes/Archived/process/2026-01-01-foo.md` 会修改受保护的归档笔记，但 `evaluateStagedWriteBoundary` 返回 `{ ok: true, reasons: [] }`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：harness / L0
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F3-guard-bypass；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：harness / L0
```ts
evaluateStagedWriteBoundary({ stagedEntries: [{ status: "M", path: "Notes/Archived/process/2026-01-01-foo.md" }] })
// Actual: { ok: true, reasons: [] }
```

## 根因（假设 → 已证）
`checks/lib/harness/write-boundary.ts:22,144-152` 的 `ARCHIVED_NOTE_RE` 缺少 `/i` 标志（同文件 `:116-127` 已对 `vendor/dsh` 做了大小写无关处理）。
根因证据：Node v24.23.0 动态复现：`{"ok":true,"reasons":[]}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1120）｜处置：类修 — 所有冻结目录守卫正则统一忽略大小写

## 修法
给 `ARCHIVED_NOTE_RE`（及同文件类似目录边界正则）加上 `/i` 标志。

## 修复判据
`Notes/Archived/process/2026-01-01-foo.md` 与 `notes/archived/...` 均被 pre-commit 守卫拦截。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/write-boundary.ts",
    "tests/contracts/round7-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1196\"",
    "exit": 1,
    "output": "AssertionError: uppercase archived path bypassed"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1196\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave4.spec.ts"
  }
}
```
