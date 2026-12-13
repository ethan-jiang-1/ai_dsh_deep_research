---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-786：Goal A 令 Lead 写 library_fields_sha256: null，但 protocol-audit 在 null 时整段跳过方法库核对（BUG-276/307 回归）

> 严重级别：P1｜发现：2026-12-13｜状态：已修

## 症状

Goal A（提交 `f4fa188c`）在 `packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md:31` 与 `references/protocol-guide.md:8` 以及 `notes/implemented/feature/2026-12-13-runtime-customization-closure.md` 中规定：
> 选用工作区 `method-library.md` 条目时，Lead 写入 `method.kind: "library"`、`method.id: "<条目名>"`、`library_name: "<条目名>"`、`library_fields_sha256: null`（不手算 sha256），*"由 `protocol-audit` 按工作区条目核对"*。

然而 `checks/lib/gates/protocol-audit-core.ts:699-718` 的 `checkMethodLibrary` 在第 704 行写死早退：
```ts
if (method.library_fields_sha256 === null || method.library_fields_sha256 === undefined) return []
```
只要 `library_fields_sha256` 为 `null`（即每一场合规 Goal A `kind: "library"` 运行的必写值）：
1. 工作区根本不存在 `method-library.md` → `checkMethodLibrary` 返回 `[]`，`protocol-audit` **PASS（exit 0）**；
2. `library_name` 是模型幻觉编造的、库里根本没有的名字 → `checkMethodLibrary` 返回 `[]`，`protocol-audit` **PASS（exit 0）**；
3. `method.fields`（`source`/`verify`/`report`/`limit`）与工作区 `method-library.md` 对应条目完全不符 → `checkMethodLibrary` 返回 `[]`，`protocol-audit` **PASS（exit 0）**。

之前专门堵过的 BUG-276 与 BUG-307 防线在全部 Goal A 方法库运行上彻底 fail-open。

## 分诊与授权

- 严重级：P1 — L4 门禁 `protocol-audit` 在 Goal A `method.kind="library"` 主路径上整段空转，幻觉 `library_name` 与篡改 `method.fields` 均可绿灯过检
- 表面 / 边界：`checks/run-gates/` + `checks/lib/gates/`（`protocol-audit-core.ts`） / L4-lite / 门禁纯核与真实 CLI 入口
- DSH 不变量：fail-loud（契约明确写进 `SKILL.md`/`protocol-guide.md` 由门禁按工作区条目核对，则 `kind === 'library'` 时不得以 `sha256 === null` 为由放弃存在性与字段核对）
- 触及面：门禁与验收合同 — `protocol-audit` 对 `method.kind === 'library'` 收紧失败判定
- 授权：等人拍板（用户 2026-12-13 放行）
- 批：none

## 复现

复现状态：稳定 — 直调 `checkMethodLibrary` 与真 CLI `checks/run-gates/protocol-audit.ts` 100% 稳定复现 fail-open `PASS`。
边界：`checks/run-gates/` — `checks/lib/gates/protocol-audit-core.ts:699-718`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts | sed -n '/=== CHARTER 4/,/=== CHARTER 5/p'
```

实测输出（工作区无 `method-library.md`、`library_name: "幻觉库方法"`、`library_fields_sha256: null`）：
```text
checkMethodLibrary(undefined): []
checkMethodLibrary(null): []
checkMethodLibrary(mismatch): []
CLI protocol-audit exit: 0
CLI protocol-audit output: ...
protocol-audit: PASS（v1 / 7e697054d5bd…）— 报告未写（--write 才落盘）
```

## 根因（假设 → 已证）

`protocol-audit-core.ts:704` 的早期守卫只按 `library_fields_sha256 !== null` 判断是否启用核对，完全没看 `method.kind === 'library'` 或 `method.library_name !== null`。Goal A 为了避免 Lead 手算 sha256，决定让 Lead 统一写 `library_fields_sha256: null` 并交给 `protocol-audit` 按工作区 `method-library.md` 条目核对，却没有把 `checkMethodLibrary`（以及 `protocol-audit.ts` 在 `method.kind === 'library'` 时定位 `method-library.md` 与条目四字段比对的分支）同步接通。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts` Charter 4 实测缺库（`undefined`）、库中查无此条目（`null`）与字段彻底不一致三种失败情景在 `checkMethodLibrary` 均返回 `[]`，真实 CLI 返回 `exit 0` (`protocol-audit: PASS`)。
DSH 不变量：门禁合同的文档承诺与实际判定谓词不得脱节。

## 牵出的失败类

- 同机制第 2 次（此前为 `BUG-276` / `BUG-307` 对 `library_fields_sha256` 漏检的修复；本次因 Goal A 改让 Lead 写 `null` 而重开缺口）｜处置：类修 — 当 `method.kind === 'library'`（且不论 `library_fields_sha256` 是否为 `null`）均强制验证：`library_name` 非空、`method-library.md` 存在且含该条目、且当 `protocol.method.fields` 提供四字段时与工作区条目一致（不手算 sha256 时直接比规范化四字段或实际计算的 `libraryFieldsSha`）。

## 修法

1. 在 `checks/lib/gates/protocol-audit-core.ts` 与 `checks/run-gates/protocol-audit.ts` 中，将方法库核对触发条件从 `library_fields_sha256 !== null` 改为 `method.kind === 'library' || (method.library_name !== null && method.library_name !== undefined) || (method.library_fields_sha256 !== null && method.library_fields_sha256 !== undefined)`；
2. 即使 `library_fields_sha256 === null`，在 `method.kind === 'library'` 时也必检：`library_name` 非空、工作区 `method-library.md` 在盘、对应条目存在、以及 `libraryFieldsSha(protocol.method.fields)` 与 `libraryFieldsSha(entry.fields)` 一致（若 `protocol.method.fields` 确实要允许微调则应在 `method.adjustments` / `deviations` 显式声明而不是整格篡改）。

## 修复判据

1. 报告例：`method.kind === 'library'` 且 `library_fields_sha256: null` 时：缺 `method-library.md`、`library_name` 不在库、或 `method.fields` 与库条目不符，均在 `checkMethodLibrary` 与 `protocol-audit` CLI 稳定报红（exit 1）。
2. 邻接变体：`library_fields_sha256` 为空串或省略、以及 `method.kind === 'preset'` 却误填了非空 `library_name` 的交叉矛盾组合。
3. 负控：`method.kind === 'library'`、`library_fields_sha256: null` 且工作区 `method-library.md` 存在同名条目且四字段与 `protocol.method.fields` 一致时返回 PASS（exit 0）；`method.kind === 'preset' | 'custom'` 且 `library_name: null`、`library_fields_sha256: null` 时继续正常 PASS。

## 修复落地

```json fix-evidence
{
  "changes": [
    "checks/run-gates/protocol-audit.ts",
    "checks/lib/gates/protocol-audit-core.ts",
    "tests/run/gates/protocol-core.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/protocol-core.spec.ts",
    "exit": 1,
    "output": "AssertionError: kind=library 且 sha=null 时缺 method-library.md 必红 (0 !== 1)"
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/protocol-core.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/protocol-core.spec.ts"
  }
}
```
