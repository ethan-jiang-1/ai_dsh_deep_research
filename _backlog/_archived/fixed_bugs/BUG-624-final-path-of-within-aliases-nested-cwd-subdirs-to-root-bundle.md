---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-624：`finalPathOfWithin` 把工作区内嵌套子目录（`backups/drt_x`、`notes/sub/drt_x`）错绑为根 `drt_x` 终稿

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — finalPathOfWithin 严格限定根与单层 archive/、_abandoned/ 容器，拒绝嵌套子目录，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`final-target.ts` 对相对路径会正确拒绝嵌套目录（`finalPathOf("backups/drt_x/final/v1.md") === null`）；但对绝对路径，它仅排除单层 `(?:notes|drafts|src|tests)/drt_`，随后直接截取尾部 `drt_x/final/v1.md`。`finalPathOfWithin(raw, cwd)`（第 203 行）只校 `target` 在 `cwd` 下，未校验 `target` 是否等于 `normalizeAbsolute(cwd + '/' + relative)`，导致 `/Users/me/ws/backups/drt_x/final/v9.md` 或 `/Users/me/ws/notes/sub/drt_x/final/v1.md` 均被误认作根研究束 `drt_x/final/v9.md`，污染 `latestFinalDelivery` 与 `latestPresentedFinalVersion`。

## 分诊与授权
- 严重级：P1 — 备份或笔记子目录下的绝对路径被伪装成工作区根部研究交付，导致交付状态与版本号失真
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/final-target.ts`（163–205 行） / pack lib 路径归属边界
- DSH 不变量：单一路径真值 — 绝对路径与相对路径在 `cwd` 下必须经过同一容器层级校验
- 触及面：none — `finalPathOfWithin` 路径前缀校验缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 直接调用 `finalPathOfWithin` 与 `latestPresentedFinalVersion`。
边界：`pack lib` / `final-target` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --input-type=module -e '
import { finalPathOf, finalPathOfWithin, latestPresentedFinalVersion } from "./packages/deep-research-pack/src/lib/run/final-target.ts"
const cwd = "/Users/me/ws"
console.log("D-R2-1:", {
  relBackups: finalPathOf("backups/drt_x/final/v1.md"),
  absBackups: finalPathOfWithin("/Users/me/ws/backups/drt_x/final/v1.md", cwd),
  absNotesSub: finalPathOfWithin("/Users/me/ws/notes/sub/drt_x/final/v1.md", cwd),
  latestVer: latestPresentedFinalVersion([{ type: "deliverables/presented", data: { turn: 1, callId: "c1", files: [{ path: "/Users/me/ws/backups/drt_x/final/v9.md" }] } }], cwd),
})
'
```

实测输出：
```
D-R2-1: {
  relBackups: null,
  absBackups: 'drt_x/final/v1.md',
  absNotesSub: 'drt_x/final/v1.md',
  latestVer: 9
}
```

## 根因（假设 → 已证）
已证：`finalPathOfWithin` 第 203 行只检查 `target.startsWith(`${base}/`)` 而未先将绝对路径剥离 `base + '/'` 后再走相对路径规则（或断言 `target === normalizeAbsolute(`${base}/${relative}`)`）。

## 牵出的失败类
相对路径与绝对路径走两套容器剔除逻辑，绝对路径截尾只防第一层黑名单、漏防嵌套前缀与同根任意子目录。

## 修法

final-target.ts 在剥离 cwd 前缀后校验路径顶层仅允许 drt_* / archive/drt_* / _abandoned/drt_*，拒绝 backups/drt_* 等深层子路径。

## 修复判据

tests/run/gates/final-target.spec.mjs BUG-624 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/final-target.ts",
    "tests/run/gates/final-target.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/run/gates/final-target.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-624 finalPathOfWithin：工作区内嵌套子目录 backups/drt_x 与 notes/sub/drt_x 必须返回 null"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/run/gates/final-target.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/final-target.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
