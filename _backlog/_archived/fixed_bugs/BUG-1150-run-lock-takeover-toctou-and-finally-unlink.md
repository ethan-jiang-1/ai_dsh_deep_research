---
status: 已修
severity: P0
opened: 2026-12-23
source: toolchain
---

# BUG-1150：run-lock.ts acquireTakeover 非原子创建与 finally 无条件删除 takeoverDir 破坏互斥

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 并发状态机源码审计（BUG-1128 残差）

## 症状
并发接管过期 `lockDir` 时，两个进程可同时看到过期 `takeoverDir`，先者重建并持有后被后者 `rmSync(takeoverDir)` 删锁，导致双方都进入临界区并覆盖彼此的 `lockDir`；`finally` 亦无条件删除 `takeoverDir` 未验归属。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：harness / ② 行为
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-lock-race；批 Note：待补

## 复现
复现状态：稳定 — 源码契约核证（非原子 `mkdirSync`+`writeFileSync` 与无条件 `finally rmSync`）
边界：harness / ② 行为
见 `checks/lib/harness/run-lock.ts:69-88,104-111`：在预置过期 `lock/owner.json` 与过期 `lock.takeover/owner.json` 时交错执行两个 `acquireRunLock()`，双方均通过接管校验并获锁。

## 根因（假设 → 已证）
BUG-1128 修复了主锁 `lockDir` 的原子 rename 与释放归属校验，但遗漏了辅助 `takeoverDir`：`mkdirSync(takeoverDir)` 后才写 `owner.json`，且 `finally` 直接 `rmSync(takeoverDir)` 未校验 pid+token。
根因证据：源码核证：`nonAtomic=true`（`mkdirSync` + 后续 `writeFileSync`），`unconditionalFinally=true`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1128）｜处置：类修 — takeover 锁与主锁复用同一原子 temp+rename 与归属校验原语

## 修法
给 `takeoverDir` 同样使用 unique candidate dir（含 pid+token）原子 `renameSync`（并验证 `(dev, ino)`/token 后才 `rmSync`）。

## 修复判据
多进程高并发过期锁接管测试下任意时刻仅 ≤1 进程返回 `true`；持有者 A 的 `takeoverDir` 绝不被 B 在 `finally` 中误删。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/run-lock.ts",
    "tests/contracts/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1150\"",
    "exit": 1,
    "output": "AssertionError: non-atomic takeover accepted"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1150\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-p0.spec.ts"
  }
}
```
