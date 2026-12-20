---
status: 已修
severity: P1
opened: 2026-12-20
source: contract
---

# BUG-879：Windows 路径三联崩毁（`~\` 绕过、`resolvePhysicalAbsolute` 失效、`finalPathOfWithin` 拒全 Windows 路径）

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；先转 / 再 expand ~、盘符根物理解析、finalPathOfWithin 盘符绝对路径；去向：none — 机械修复；审查：通过 — agent 自审，路径三 spec 69 passed）

## 抓法
读 `guards/policy.ts` 的 `expandGuardHome` / `guardAbsoluteRaw` / `resolvePhysicalAbsolute`、`final-target.ts` 的 `finalPathOfWithin` 与 vendor `fs-local/src/fsio.ts` 的 `expandHomePrefix`；临时 node 脚本直接调函数。

## 症状
- `guardAbsoluteRaw` 在转 `/` 前调 `expandGuardHome` → Windows `~\ws\method-library.md` 未展开（fs-local 会展开）→ 写护栏绕过。
- `resolvePhysicalAbsolute` 硬编码 `current='/'` → `lstatSync('/C:/...')` ENOENT → 全 symlink 解析失效。
- `finalPathOfWithin` 只认 `/` 开头 → Windows 绝对路径在 validatePresentGuard 与 research-projection 全面失效。

## 分诊与授权
- 严重级：P1 — Windows 上护栏、symlink 解析与交付判定全失效。
- 表面 / 边界：pack lib（`guards/policy.ts`、`lib/run/final-target.ts`） / ② 行为
- DSH 不变量：fail-loud — 跨平台路径必须同判
- 触及面：pack 公共行为 — 路径判定
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`normalizeGuardPath` / `finalPathOfWithin`）

```text
C4_WIN_FINAL_PATH: null
C4_WIN_TILDE_BACKSLASH: ~/ws/method-library.md
```

## 根因（假设 → 已证）
先 expand 再转 `/` 的顺序错；`resolvePhysicalAbsolute` 用 POSIX 根；`finalPathOfWithin` 用 `/` 前缀判绝对路径。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「路径函数只按 POSIX 写，Windows 分隔符 / 盘符未覆盖」。

## 修法
用 `path.win32` / 平台感知的规范化；先转 `/` 再 expand；Windows 盘符根处理；统一平台路径函数。

## 修复判据
Windows 夹具三例正确（guard 拦截 / symlink 解析 / final path 接受）。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`guards-effect.spec.ts` / `final-target.spec.ts` / `path-parity.vendor.spec.ts` 69 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/guards/policy.ts", "packages/deep-research-pack/src/lib/run/final-target.ts", "tests/pack/guards/guards-effect.spec.ts", "tests/run/gates/final-target.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts tests/run/gates/final-target.spec.ts -t BUG-879", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts tests/run/gates/final-target.spec.ts -t BUG-879", "exit": 0 },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
