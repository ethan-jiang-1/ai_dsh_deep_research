---
status: 已修
severity: P0
opened: 2026-12-23
source: toolchain
---

# BUG-1145：mcp/bootstrap.ts 未校验 tarball/symlink 并将 evil.patch.yml 符号链接写入 patches[]

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 供应链与 symlink 探索（Node v24.23.0 临时目录实测）

## 症状
当 `packSource` 目录下 `presets/evil.patch.yml` 是指向外部文件的 symlink 时，`ensureSdkProfile` 原样复制到 profile 的 `node_modules/dsh-deep-research-pack/presets/` 并加入 `patches[]`；`tar -xzf` 解压也未预检条目且 `collectStampFiles` 对顶层 symlink 目录仅哈希链接名绕过内容戳。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：mcp / L2
- DSH 不变量：fail-loud
- 触及面：入口链 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F4-mcp-supply-chain；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 临时目录直调 `ensureSdkProfile`
边界：mcp / L2
构造含 `package.json`、`core.patch.yml` 与 `presets/evil.patch.yml -> <ext>/evil.patch.yml` 的 `pack` 目录，调用 `ensureSdkProfile({ dshHome, packSource: pack })`；返回 `patches` 含 `.../presets/evil.patch.yml`。

## 根因（假设 → 已证）
`mcp/src/bootstrap.ts:100-105,217-240,336-345` 与 `mcp/src/doctor.ts:220-231`：`tar -xzf` 未先 `tar -tzf`/检查链接与 `..`；`cpSync(..., { dereference: false })` 复制 symlink；`listPatchFiles` 不拒 symlink；`lstatSync(abs).isDirectory()` 对目录 symlink 返回 `false`。
根因证据：Node v24.23.0 动态复现：`{"copied":true,"patches":[...,".../presets/evil.patch.yml",...]}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1127）｜处置：类修 — 解压预检 + 全树拒 symlink

## 修法
解压前枚举校验 archive 条目（禁绝对路径、`..`、symlink、hardlink、特殊设备），物化后扫描全树拒 symlink，`listPatchFiles` 校验真普通文件且在 `packDest` 内，内容戳对顶层 symlink 报错拒绝。

## 修复判据
含 symlink `.patch.yml`、`lib -> ext` 或恶意 tar 条目的 pack 均被拒绝且不落盘；合法打包正常安装。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/bootstrap.ts",
    "mcp/src/doctor.ts",
    "mcp/tests/unit/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-p0.spec.ts -t \"BUG-1145\"",
    "exit": 1,
    "output": "AssertionError: symlink patch file accepted"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-p0.spec.ts -t \"BUG-1145\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/round7-p0.spec.ts"
  }
}
```
