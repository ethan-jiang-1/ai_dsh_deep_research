---
status: 修复落地
severity: P0
opened: 2026-12-22
source: contract
---

# BUG-1000：safeWorkspaceFilePath 在 ENOENT 时跳过 realpath containment——允许 ../ 穿越与 symlink 父目录越界创建文件

> 严重级别：P0｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C3（RE-51 / RE-31）：按 RE-31 ToFu 检查 `safeWorkspaceFilePath` 的 `ENOENT` 早退分支；tmpdir 动态复现。

## 症状

当目标文件尚不存在时，`safeWorkspaceFilePath` 跳过 `realpathSync(cwd)` 包含性校验直接返回拼出来的越界路径；配合 `writeWorkspaceFileAtomic` 可在工作区外部新建任意文件（含 `symdir/newfile.md` 穿过指向外部的父目录 symlink）。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/可用性主路径，须优先处理
- 表面 / 边界：pack host io（src/method-library-io.ts） / ② 行为
- DSH 不变量：fail-loud — 工作区文件读写不得逃逸出 `realpathSync(cwd)`
- 触及面：pack 公共行为 / 文件安全边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `safeWorkspaceFilePath`

```text
safeWorkspaceFilePath(root, '../NON_EXISTENT_ESCAPE.md', { createDir: false })
// Actual: '<parent-of-root>/NON_EXISTENT_ESCAPE.md' (escaped!)
// Expected: throw Error (resolves outside workspace)
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/method-library-io.ts:23-35`：`catch (error)` 在 `code === "ENOENT"` 时立即 `return path`，未校验 `fileName` 是否含 `..` 或 `realpathSync(dirname(path))` 是否落在 `realpathSync(cwd)` 内。

## 牵出的失败类

- 同机制第 2 次（ENOENT 早退漏父目录 realpath，见 BUG-1062 同类）｜处置：类修。

## 修法

在 `ENOENT` 分支也向上回溯到最近存在的祖先目录做 `realpathSync` 校验（并拒绝绝对 `fileName` 与 `..` 段）；`writeWorkspaceFileAtomic` 共享同一守卫。

## 修复判据

- `../NON_EXISTENT_ESCAPE.md`、绝对路径、以及 `symdir/new.md`（`symdir -> /outside`）均抛错拒绝。
- 负控：工作区内不存在的 `method-library.md` 与 `research-defaults.json` 仍返回合法路径并可原子创建。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/method-library-io.ts",
    "tests/pack/contract/method-library-io.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/method-library-io.spec.ts -t BUG-1000",
    "exit": 1,
    "output": "AssertionError: Missing expected exception on ../NON_EXISTENT_ESCAPE.md"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/method-library-io.spec.ts -t BUG-1000",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/method-library-io.spec.ts"
  }
}
```
