---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1091：safeWorkspaceFilePath 在 ENOENT 时跳过悬垂父目录 symlink 且放行 Windows UNC / 盘符相对路径（BUG-1000 未闭环）

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地（Wave 1 F1 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.02 路径安全矩阵复审。

## 症状

`assertParentContained` 用 `existsSync(cursor)` 上溯，会直接穿过指向外部的悬垂父目录 symlink（`ws/dangling_dir/foo.md`）；另仅拒绝 `/` 与 `C:\`，放行 `\\server\share\x` 与 `C:foo`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack host io（src/method-library-io.ts:24-48） / ② 行为
- DSH 不变量：fail-loud — 工作区文件安全边界必须拒绝悬垂 symlink 父段与 UNC/盘符相对路径
- 触及面：pack 公共行为 / 文件安全边界
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — `safeWorkspaceFilePath(ws, "dangling_dir/foo.md", { createDir: false })` 与 `"\\\\server\\share\\x"` 均未抛错直接返回。

## 根因（假设 → 已证）

已证：`method-library-io.ts:24-48` 用跟随 symlink 的 `existsSync` 而非逐段 `lstatSync`。

## 牵出的失败类

同机制第 2 次（BUG-1000 残留）｜处置：类修。

## 修法

逐段 `lstatSync` 检查祖先目录（任一段为 symlink 即拒或物理展开后验 containment），并拒绝 UNC（`\\` / `//`）及盘符相对路径（`/^[A-Za-z]:[^\\/]/`）。

## 修复判据

- 悬垂 symlink 父目录、UNC 路径、`C:foo` 均抛错拒绝；普通新建相对路径仍放行。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/method-library-io.ts",
    "tests/pack/contract/method-library-io.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/method-library-io.spec.ts -t \"BUG-1091\"",
    "exit": 1,
    "output": "Missing expected exception"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/method-library-io.spec.ts -t \"BUG-1091\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/method-library-io.spec.ts"
  }
}
```
