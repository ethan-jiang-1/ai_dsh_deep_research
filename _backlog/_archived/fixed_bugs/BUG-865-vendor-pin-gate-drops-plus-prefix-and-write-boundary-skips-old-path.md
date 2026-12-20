---
status: 已修
severity: P0
opened: 2026-12-20
source: toolchain
---

# BUG-865：`vendor/dsh` 只读宪章双门绕过（`d-vendor.ts` 吞 `+` + `write-boundary` 漏检重命名 `oldPath`）

> 严重级别：P0｜发现：2026-12-20｜状态：已修（2026-12-20；submodule pin 走 --cached index 且拒 +/-/U、write-boundary 覆盖 oldPath；去向：none — 机械修复；审查：通过 — agent 自审，write-boundary.test 6 passed）

## 抓法
读 `checks/verify/gates/d-vendor.ts` 的 `git submodule status` 正则与 `checks/lib/harness/write-boundary.ts` 的循环；用临时脚本调 `evaluateStagedWriteBoundary` 构造 `R100` 重命名条目，观察 `ok:true`；对照 git 语义：无 `--cached` 时 `+` 前缀表示 worktree 与 index 不同。

## 症状
- `git submodule status vendor/dsh` 无 `--cached` 时用 `+` 标记 index 与 worktree 不一致；`d-vendor.ts` 把 `+` 剥掉 → index 里 `git update-index --cacheinfo` 篡改的 gitlink 在 vendor-pin / pin-agreement / vendor-clean 全绿。
- `evaluateStagedWriteBoundary` 对归档 Note 检查 oldPath，却对 `vendor/dsh` / `.gitmodules` 只查 `item.path` → `git mv .gitmodules .gitmodules.bak` 或 `git mv vendor/dsh vendor/dsh2` 无 `ALLOW_VENDOR_PIN_BUMP` 直接放行。

## 分诊与授权
- 严重级：P0 — 最高宪章（vendor/dsh 只读、钉版一致）的机械门禁可绕过。
- 表面 / 边界：verify gate / pre-commit hook / ② 行为
- DSH 不变量：fail-loud — 写边界守卫必须覆盖 oldPath（rename/copy）
- 触及面：门禁与验收合同
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`evaluateStagedWriteBoundary`）

```js
evaluateStagedWriteBoundary({
  stagedEntries: [
    { status: 'R100', oldPath: '.gitmodules', path: '.gitmodules.bak' },
    { status: 'R100', oldPath: 'vendor/dsh', path: 'vendor/dsh2' },
  ],
})
// => { ok: true, reasons: [] }
```

## 根因（假设 → 已证）
`d-vendor.ts` 用无 `--cached` 的 `submodule status` 并把 `+` 正则剥掉；write-boundary 只在归档 Note 分支看 oldPath。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「写边界与 pin 门禁只看新路径 / 只看 worktree，不看 index 与 oldPath」。

## 修法
`d-vendor.ts` 用 `git submodule status --cached` 或比较 `git ls-files -s vendor/dsh` 的 index SHA；write-boundary 对 vendor/dsh 与 .gitmodules 同时检查 path 与 oldPath（及 copy 目标）。

## 修复判据
重命名绕过夹具被红；index 篡改被 vendor-pin 拦；负控：正常 bump 流程（显式 ALLOW）通过。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`write-boundary.test.ts` 6 passed）

```json fix-evidence
{
  "changes": ["checks/verify/gates/d-vendor.ts", "checks/lib/harness/write-boundary.ts", "tests/checks/harness/write-boundary.test.ts", "tests/fixtures/guard-ledger/ledger.json", "tests/fixtures/asset-ledger/ledger.json", "tests/checks/test-infra/asset-ledger.test.ts"],
  "red": { "command": "pnpm exec vitest run tests/checks/harness/write-boundary.test.ts -t BUG-865", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/checks/harness/write-boundary.test.ts -t BUG-865", "exit": 0 },
  "guard": { "path": "tests/checks/harness/write-boundary.test.ts" }
}
```
