---
status: 已修
severity: P1
opened: 2026-12-25
source: gate
---

# BUG-1234：walkNoteTree 静默跳过 symlink 的 Note class 目录：note-tree/format/owner/seal 门全看不见其中 Note

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 路径/symlink 邻接变异（临时 notes 树，Node v24.23.0）

## 症状
临时 notes 树 5 个正常 class 目录 + `implemented/feature -> outside`（含 `2026-01-01-hidden.md`）：`walkNoteTree` 只返回正常 note，`errors: []`，`feature` 里的 Note 彻底缺席。若 target 在 notes/ 内则报一个误导性的 unknown lifecycle dir。git ls-files '*.md' 只列 symlink 名（不以 .md 结尾）也不见；仅有的 symlink 门 test-placement 只扫 tests/。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：gate / pure（checks/lib/repo/note-tree.ts）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — note-tree / note-format / note-owner / note-seal / note-graduation-rewrite 共用的唯一树读取
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-repo-audit — 同源：notes 树 symlink 静默跳过；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：gate / pure（checks/lib/repo/note-tree.ts）
```
node --import tsx/esm runtime/bughunt8/repo-audit/probe-note-tree-symlink.mts
{"notes":[{...bug-fix...}],"errors":[]}
```

## 根因（假设 → 已证）
`checks/lib/repo/note-tree.ts:86-97`：`readdirSync(...,{withFileTypes:true})` 后 `if (!entry.isDirectory()) { if (name.endsWith(".md")) errors.push(...); continue }`；symlink 目录 isDirectory()===false 且不以 .md 结尾 → 静默 continue，class 循环（100-113）根本不跑。walkNoteTree 无任何 symlink 拒收；lifecycle 级 symlink 反而被 existsSync/readdir 跟随，不一致。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — walker 必须显式拒收 entry.isSymbolicLink()（目录或文件）并报错，而不是当普通文件跳过

## 修法
在每个 readdir 循环最前 `if (entry.isSymbolicLink()) { errors.push(...); continue }`；lifecycle/class 层级均同。

## 修复判据
class 目录 symlink（含工程内上下级）产生 error、门红；真正未知 lifecycle dir 仍报既有错误；正常 notes 树不变。

## 修复关联
none — 机械/局部修复（round8-wave6）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/repo/note-tree.ts",
    "tests/contracts/round8-wave6.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave6.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 9 failed (9)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave6.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave6.spec.ts"
  }
}
```
