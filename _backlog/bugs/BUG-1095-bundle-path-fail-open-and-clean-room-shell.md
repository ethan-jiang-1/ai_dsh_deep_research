---
status: 修复落地
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1095：bundle-path realpath 失败 fail-open、..foo 误判越界、clean-room wrapper 未转义 bash 变量

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地（Wave 1 F1 已落地，待 Wave 5 统一归档）

## 抓法

RE-51 Ch.05 安全边界与工具链审计。

## 症状

`resolveContainedPath` 在 `realpathSync(root)` 抛错时直接返回 `candidate`（跳过 containment 校验）；`bundle-path.ts` 与 `clean-room-policy.ts` 用 `rel.startsWith("..")` 误杀合法 `..drafts/`（后者还漏 `isAbsolute(rel)`）；`clean-room.ts:37-40` 将 `${root}`/`${bin}` 未转义拼进 bash 双引号。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：checks harness/gates（bundle-path.ts:18-21,36-38,52 · clean-room-policy.ts:15 · clean-room.ts:37-40） / ② 行为
- DSH 不变量：fail-loud — containment 不可验证时必须拒绝，shell 参数必须安全传递
- 触及面：门禁与干净室工具链
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：错误分支直接 return 原始候选路径；前缀判据缺 `rel === ".." || rel.startsWith(".." + sep)`；bash 命令字符串拼接未转义。

## 牵出的失败类

同机制第 2 次｜处置：类修。

## 修法

`realpathSync(root)` 失败改 return `null`/throw；前缀判据改严格段边界并补 `isAbsolute(rel)`；`clean-room.ts` 用位置参数/环境变量传值避免双引号插值。

## 修复判据

- `baseDir` 不可读/缺失时拒收候选；`..drafts/report.md` 正常判定为 root 内；含 `$`/`"`/`\`` 的 `root` 不发生命令注入。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/bundle-path.ts",
    "checks/lib/harness/clean-room-policy.ts",
    "checks/lib/harness/clean-room.ts",
    "tests/run/gates/provenance.spec.ts",
    "tests/checks/harness/clean-room-policy.test.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/checks/harness/clean-room-policy.test.ts -t \"BUG-1095\"",
    "exit": 1,
    "output": "nonexistent root returned path"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/checks/harness/clean-room-policy.test.ts tests/run/gates/provenance.spec.ts -t \"BUG-1095\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/harness/clean-room-policy.test.ts"
  }
}
```
