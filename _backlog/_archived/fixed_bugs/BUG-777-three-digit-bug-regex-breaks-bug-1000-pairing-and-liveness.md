---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-777：staged-change-pairing 与 backlog-liveness 硬编码三位 BUG-\d{3} 致 BUG-1000+ 失配跳过与截断碰撞

> 严重级别：P1｜发现：2026-12-13｜状态：已修 — 全仓 BUG 编号/卡路径正则统一收口为 `BUG-\d{3,5}` 正本，去向：none — 机械修复，审查：agent（P1 门禁合同） — 2026-12-13

## 症状

最近落地的 backlog 归档代谢系统（`backlog-archive-ledger.ts`）已将冷归档编号正则扩写为 `\d{3,5}` / `\d{1,5}` 以容纳四位数 BUG 号，目前活跃编号已达 `BUG-773`+。但两个同源门禁核仍硬编码三位正则 `BUG-\d{3}`：
1. `checks/lib/repo/staged-change-pairing.ts` 第 151、162、172 行用 `/^_backlog\/(?:bugs|_archived\/fixed_bugs)\/BUG-\d{3}-.+\.md$/` 过滤暂存卡，导致任意 `BUG-1000` 及以上编号的修复卡（无论是活跃 `修复落地` 还是归档 `已修`）完全被门禁跳过（无 `fix-evidence`、无代码变动也能假绿通过）；
2. `checks/lib/repo/staged-change-pairing.ts` 第 127 行用 `/BUG-\d{3}/` 无词边界截断，把 `BUG-1000-example.md` 错误匹配为 `BUG-100`，允许无任何改动、仅靠旧测试名字里带 `BUG-100` 的守卫挂靠放行（甚至报错也指向错的 `BUG-100`）；
3. `checks/lib/repo/backlog-liveness.ts` 第 409 行用 `/^BUG-\d{3}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/` 校验活跃缺陷卡文件名，当计数走到 `BUG-1000` 时会把合规卡一律误判报错 `filename must preserve BUG-<NNN>-<slug>.md`。

## 分诊与授权

- 严重级：P1 — 仓库治水与提交安全核心门禁（`staged-change-pairing` + `backlog-liveness`）存在可预见的四位数边界失灵与静默 fail-open
- 表面 / 边界：`checks/lib/repo/` / ① 纯门禁函数 & L0 `verify`
- DSH 不变量：fail-loud（编号格式正本与冷账本扩位一致，不产生两位/三位截断碰撞）
- 触及面：门禁与验收合同 — 调整 `BUG-\d{3,5}` 校验规则
- 授权：等人拍板（用户 2026-12-13 放行；触及门禁与验收合同，按推荐方案 A 统一扩位至 `BUG-\d{3,5}`）
- 批：none — Wave 1 单独收口（与 BUG-778 同批仓库门禁与冷账本加固提交）

## 复现

复现状态：稳定 — 直调 `stagedChangePairingProblems` 与 `backlogLivenessProblems` 100% 稳定复现。
边界：`checks/lib/repo/` — `checks/lib/repo/staged-change-pairing.ts` 与 `checks/lib/repo/backlog-liveness.ts`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-backlog.ts
```

实测输出：
```text
stagedChangePairingProblems(R100 invalid BUG-1000): []
/BUG-\d{3}/.exec("_backlog/bugs/BUG-1000-example.md"): BUG-100
stagedChangePairingProblems(M active 修复落地 BUG-1000): []
backlogLivenessProblems(BUG-1000): [..., "_backlog/bugs/BUG-1000-example.md filename must preserve BUG-<NNN>-<slug>.md", ...]
```

## 根因（假设 → 已证）

近期提交扩展冷账本支持 `\d{3,5}` 时（`backlog-archive-ledger.ts`），未横切更新同一 `_backlog/bugs/BUG-*` 编号契约的另外两处正则：
- `checks/lib/repo/staged-change-pairing.ts:127,151,162,172` 仍写 `BUG-\d{3}`（无词边界且限死 3 位）；
- `checks/lib/repo/backlog-liveness.ts:409` 仍写 `/^BUG-\d{3}-.../`。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-backlog.ts` Charter 14A 输出显示 `BUG-1000` 空修复卡归档返回 `[]`，`exec` 截断为 `BUG-100`，`backlogLivenessProblems` 拒收 `BUG-1000-example.md`。
DSH 不变量：多处各自硬编码同一标识格式而非共享同一校验正本，引发口径分裂。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 统一检查全仓 `checks/` 与 `tools/clean/backlog-gc.ts` 里所有 `BUG-\d{3}` 正则，收敛为同一支持 `\d{3,5}`（带前导非数字/末尾非数字边界）的单一规则。

## 修法

1. 在 `checks/lib/repo/` 收敛 `BUG_ID_RE = /\bBUG-\d{3,5}\b/` 与 `BUG_FILE_RE`（`BUG-\d{3,5}-[a-z0-9]+(?:-[a-z0-9]+)*\.md`），由 `backlog-liveness.ts`、`staged-change-pairing.ts` 与 `backlog-archive-ledger.ts` 共用；
2. 补齐 `BUG-1000` 无 `fix-evidence` / 仅挂 `BUG-100` 旧测试时的防绕过单测，以及 `BUG-1000-example.md` 活跃卡绿测。

## 修复判据

1. 报告例：无 `fix-evidence` 的 `BUG-1000-example.md` 翻 `已修`/`修复落地` 被 `stagedChangePairingProblems` 拦截报错；`BUG-1000` 守卫只提及 `BUG-100` 时也被拒；`backlogLivenessProblems` 接受 `BUG-1000-example.md`。
2. 邻接变体：`BUG-999`、`BUG-1000`、`BUG-12345` 与 `BUG-12`（两位仍应被拒）均符合预期边界。
3. 负控：`BUG-1000` 携带完整 `fix-evidence` 且同暂存改动及含 `\bBUG-1000\b` 标题的守卫文件时放行。

## 修复关联

- 去向：none — 机械性正则表达式单源收口（同波归档）。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": [
    "checks/lib/repo/backlog-archive-ledger.ts",
    "checks/lib/repo/staged-change-pairing.ts",
    "checks/lib/repo/backlog-liveness.ts",
    "checks/verify/gates/f-repo.ts",
    "checks/lib/repo/escape-ledger.ts",
    "tests/checks/repo/staged-change-pairing.test.ts",
    "tests/checks/repo/backlog-liveness.test.ts",
    "tests/checks/test-infra/guard-ledger.test.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/checks/repo/staged-change-pairing.test.ts tests/checks/repo/backlog-liveness.test.ts",
    "exit": 1,
    "output": "FAIL BUG-777: stagedChangePairingProblems emptyArchived & backlogLivenessProblems BUG-1000-example.md"
  },
  "green": {
    "command": "pnpm exec vitest run tests/checks/repo/staged-change-pairing.test.ts tests/checks/repo/backlog-liveness.test.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/repo/staged-change-pairing.test.ts"
  }
}
```
