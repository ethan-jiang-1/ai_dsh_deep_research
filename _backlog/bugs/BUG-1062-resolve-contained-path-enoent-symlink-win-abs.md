---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1062：resolveContainedPath 在 ENOENT 吞掉 symlink 父目录与悬空 symlink 逃逸，且放行 POSIX 下的 C:/ 路径

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C6（RE-51 / RE-31）：tmpdir 创建 `sym -> /etc` 并调用 `resolveContainedPath`；动态复现。

## 症状

`resolveContainedPath(bundle, "sym/does-not-exist")` 返回 `<bundle>/sym/does-not-exist`；`resolveContainedPath(bundle, "C:/Windows/win.ini")` 在 POSIX 返回 `<bundle>/C:/Windows/win.ini`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：run-gates（checks/lib/gates/bundle-path.ts） / ② 行为
- DSH 不变量：fail-loud — 共享包含性函数在文件不存在/悬空链接/跨平台盘符下均须 fail-closed
- 触及面：门禁与验收合同
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — tmpdir 动态复现

```text
symlinkSync('/etc', join(bundle, 'sym'))
resolveContainedPath(bundle, 'sym/does-not-exist') // Actual: '.../drt_demo/sym/does-not-exist' (Expected: null)
resolveContainedPath(bundle, 'C:/Windows/win.ini') // Actual: '.../drt_demo/C:/Windows/win.ini' (Expected: null)
```

## 根因（假设 → 已证）

已证：`checks/lib/gates/bundle-path.ts:18-33` 捕获 `ENOENT` 后未向上逐级回溯真实祖先目录，也未识别 Windows 盘符绝对路径。

## 牵出的失败类

- 同机制第 3 次（与 BUG-1000 / BUG-1014 同源）｜处置：类修。

## 修法

先拒绝 `^[A-Za-z]:[\\/]`，再沿父链向上找最近存在祖先做 `realpathSync` 包含性检查（悬空 symlink 查 `lstatSync` 直接拒绝）。

## 修复判据

- `sym/does-not-exist`、悬空 `evil.md -> /etc/nope`、`C:/Windows/win.ini` 全返回 `null`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/bundle-path.ts",
    "tests/run/gates/provenance.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/provenance.spec.ts -t BUG-1062",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/provenance.spec.ts -t BUG-1062",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/provenance.spec.ts"
  }
}
```
