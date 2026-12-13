---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-778：isPrunedArchivePath 只核 BUG 编号区间而忽略 slug，伪造或拼错的冷归档指针均通过 L0 verify

> 严重级别：P1｜发现：2026-12-13｜状态：已修 — 采用方案 A：ledger.json epochs 增记 fixed_bug_hashes（8 位 sha256），isPrunedArchivePath 精确校验并 fail-closed，去向：none — 机械与账本单调扩展，审查：agent（P1 门禁合同） — 2026-12-13

## 症状

在 `checks/lib/repo/backlog-archive-ledger.ts` 的归档代谢校验体系中：
- `settled_issues` 会校验文件名 stem 是否精确存在于 `ledger.epochs[].settled_issues`（拼错一个字母即红）；
- `research` 会校验目录 slug 是否精确存在于 `ledger.epochs[].research`（拼错即红）；
- 但针对 `_backlog/_archived/fixed_bugs/BUG-<NNN>-<slug>.md` 的 `isPrunedArchivePath`（第 184-193 行）仅匹配文件名开头数字 `BUG-<N>` 是否落入任意 `ep.fixed_bugs` 闭区间，完全忽略后面的 `<slug>`！

因此，活文档、Note 或索引中写错或完全伪造冷归档路径（例如 `` `_backlog/_archived/fixed_bugs/BUG-001-totally-fabricated-slug-does-not-exist.md` ``），`coldBacklogPointerProblems` 与 L0 `verify`（`backlog-liveness` 门禁）都会将其当成合法冷归档指针静默放行，从而埋下不可追踪的死指针。

## 分诊与授权

- 严重级：P1 — L0 `verify` 归档指针防断裂守卫对全部已出树缺陷卡的 slug 失真 fail-open，伪造或错拼冷路径无法被门禁发现
- 表面 / 边界：`checks/lib/repo/` / ① 纯门禁函数 & L0 `verify`
- DSH 不变量：fail-loud（引用路径与事实源精确一致，不能按编号区间模糊放行伪造路径）
- 触及面：门禁与验收合同 — 若给 `ledger.json` 补文件名清单或校验索引属于冷账本/门禁合同扩展
- 授权：等人拍板（用户 2026-12-13 放行，采用推荐方案 A：`fixed_bug_hashes` 哈希精确校验，浅克隆零 git 依赖）
- 批：none — Wave 1 单独收口

## 复现

复现状态：稳定 — 直调 `isPrunedArchivePath` 与 `coldBacklogPointerProblems` 100% 稳定复现。
边界：`checks/lib/repo/` — `checks/lib/repo/backlog-archive-ledger.ts:178-193` 与 `coldBacklogPointerProblems`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-backlog.ts
```

实测输出：
```text
isPrunedArchivePath(fakeCold): true
coldBacklogPointerProblems(fakeDoc): []
```

## 根因（假设 → 已证）

`backlog-archive-ledger.ts:184-193` 中 `isPrunedArchivePath` 只从 `FIXED_BUG_FILE_RE` 取数字部分 `bugNum`，判定 `ep.fixed_bugs` 范围包含 `bugNum` 即返回 `true`；由于冷账本瘦身设计只存区间 `[start, end]` 未存每张已出树 BUG 卡的完整 slug（而 `settled_issues` 与 `research` 保留了全名数组），导致对 `fixed_bugs/` 冷指针既不做全名核对，也未与 git 历史或其它索引互验。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-backlog.ts` Charter 14B 实测将完全虚构的 `_backlog/_archived/fixed_bugs/BUG-001-totally-fabricated-slug-does-not-exist.md` 传入仓库真实 `ledger.json`，返回 `isPrunedArchivePath = true` 与 `coldBacklogPointerProblems = []`。
DSH 不变量：门禁不得以不充分的前缀条件静默放行失效引用。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 检查 `backlog-archive-ledger.ts` 对三类冷指针（`fixed_bugs` / `settled_issues` / `research`）与反引号扫描路径规则，明确 `fixed_bugs` 的最小可机检文件名真相源（例如紧凑 slug 映射、`git log` 出树核验或仅在账本记录完整文件名），或明确禁止使用伪装全路径（只认 `BUG-<NNN>` 编号并要求路径若写成文件名则必须核对真实 slug）。

## 修法

可选两路（二选一，均不破坏既有归档）：
1. 在 `ledger.json` 按最小可读清单记录被裁剪 `fixed_bugs` 文件名 stem（或 slug 哈希），使 `isPrunedArchivePath` 与 `settled_issues` / `research` 一样做精确文件名匹配；
2. 或对未随包跟踪的冷指针要求在 `git log --diff-filter=D`（可缓存）或禁止在活文档中写带 slug 的已出树 `_backlog/_archived/fixed_bugs/BUG-*-*.md`（统一写纯编号 `BUG-NNN`）。

## 修复判据

1. 报告例：文档引用 `_backlog/_archived/fixed_bugs/BUG-001-totally-fabricated-slug-does-not-exist.md` 时 `coldBacklogPointerProblems` 报红（不放行）。
2. 邻接变体：已出树编号但改错一个 slug 单词、大小写错误或扩展名缺失的冷指针均被拒。
3. 负控：指向历史上真实出树过的完整路径或合法仍在盘卡的指针保持通过。

## 修复关联

- 去向：none — 已按推荐方案 A 落地 `fixed_bug_hashes` 校验并回填既有 699 条出树卡指纹，全仓 401 处历史指针实核零误报。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": [
    "checks/lib/repo/backlog-archive-ledger.ts",
    "checks/lib/repo/backlog-gc-core.ts",
    "checks/lib/repo/staged-change-pairing.ts",
    "checks/lib/harness/gates-cases.ts",
    "_backlog/_archived/ledger.json",
    "tests/checks/repo/backlog-archive-ledger.test.ts",
    "tests/checks/repo/staged-change-pairing.test.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/checks/repo/backlog-archive-ledger.test.ts",
    "exit": 1,
    "output": "FAIL BUG-778: AssertionError: Expected values to be strictly equal: true !== false (BUG-001-totally-fabricated-slug-does-not-exist.md)"
  },
  "green": {
    "command": "pnpm exec vitest run tests/checks/repo/backlog-archive-ledger.test.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/repo/backlog-archive-ledger.test.ts"
  }
}
```
