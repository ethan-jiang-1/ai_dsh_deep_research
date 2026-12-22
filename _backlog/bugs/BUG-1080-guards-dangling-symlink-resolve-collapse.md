---
status: 修复落地
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1080：resolvePhysicalAbsolute 对悬垂相对 symlink 调 path.resolve 词法折叠绕过 method-library/defaults 守卫

> 严重级别：P0｜发现：2026-12-23｜状态：修复落地（Wave 0 P0 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.02 ParseGap / symlink-dotdot 对抗测试（复测 BUG-792 同类）；tmpdir 实测复现。

## 症状

悬垂相对 symlink 目标含 `symlink/..`（如 `ws/sub/sneak -> ../out_link/../ws_parent/ws/method-library.md`）时，`resolvePhysicalAbsolute` 先 `path.resolve` 词法抵消 `out_link/..`，导致 `isWorkspaceMethodLibraryTarget` 与 `isWorkspaceDefaultsTarget` 返回 `false`，实际写入直接创建受保护文件。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/隔离/可用性主路径，须优先处理
- 表面 / 边界：pack guards（src/guards/policy.ts:211-214） / ② 行为
- DSH 不变量：fail-loud — 写守卫必须在解引用前保留全部 `..` 段，绝不词法提前折叠
- 触及面：pack 公共行为 / 文件安全边界
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — 创建 `ws/out_link -> outside` 与 `ws/sub/sneak -> ../out_link/../ws_parent/ws/method-library.md` 后，`isWorkspaceMethodLibraryTarget("sub/sneak", ws)` 返回 `false`，写入 `ws/sub/sneak` 直接生成 `ws/method-library.md`。

## 根因（假设 → 已证）

已证：`guards/policy.ts:211-214` 的 `target = isAbsolute(link) || /^[A-Za-z]:[\\/]/.test(link) ? link : resolve(dirname(candidate), link)` 用 `path.resolve()` 提前折叠了 `symlink/..`。

## 牵出的失败类

同机制第 2 次（BUG-792 复发变体）｜处置：类修。

## 修法

改为直接字符串拼接 `${dirname(candidate)}/${link}`，交由 `resolvePhysicalAbsolute` 逐段物理展开（并同步校验 `lexicalBase`）。

## 修复判据

- 上述悬垂相对 symlink 对 `method-library.md` 与 `research-defaults.json` 均被守卫拒绝。
- 负控：工作区内普通相对路径与非受控子文件仍放行。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t \"BUG-1080\"",
    "exit": 1,
    "output": "false !== true"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t \"BUG-1080\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
