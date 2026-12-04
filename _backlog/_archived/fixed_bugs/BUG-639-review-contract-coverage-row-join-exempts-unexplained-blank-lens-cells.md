---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-639：`review-contract` `coverageIssues` 对整行做 `gap|n/a|不适用` 匹配，任一列含该词即放行其余未解释空/`—` lens 格

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — review-contract coverageIssues 仅用当前单元格自身文本判定 gap/n/a 豁免，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `checks/lib/gates/review-contract.mjs:152-156` 检查 `review.md` 覆盖表每个 lens 列是否覆盖或显式解释缺口时，代码遇到空白或 `—` 开头的格会执行 `!/gap|n\/a|不适用/i.test(row.join(' '))`，测试的是**整行所有列拼接**而非当前 lens 格（或专设的备注列）。因此：
1. 若第 0 列议题标题刚好含 `gap`（如 `T1 (gap analysis)`），所有未填或 `—` 的 lens 列全部假绿通过；
2. 若同行的另一 lens 列写了 `gap: no docs`，其余未填/截断的空白列也全部逃过 `coverageIssues()` 检查返回 `[]`。

## 分诊与授权
- 严重级：P1 — 对抗审查覆盖表门禁可被标题词或邻列 `gap`/`n/a` 轻易绕过，放行未覆盖且未说明缺口的 lens
- 表面 / 边界：`checks/lib/gates/review-contract.mjs`（152–156 行） / 门禁评估边界
- DSH 不变量：verify the world — 逐列契约校验必须绑定到具体列或明确注解，不得跨整行做宽泛子串豁免
- 触及面：门禁与验收合同 — `checks/lib/gates/review-contract.mjs`
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 构造 `topics.md`（`lenses: [official, quant]`）与三份 `review.md` 调用 `coverageIssues`。
边界：`run-gates` / `review-contract` 边界 —

```bash
node -e '
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { coverageIssues } from "./checks/lib/gates/review-contract.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rev-contract-"));
try {
  fs.writeFileSync(path.join(dir, "topics.md"), "# Topics\n## T1：能力覆盖\n- scope_role: primary\n- lenses: [official, quant]\n- must_answer:\n  - Q1\n  - Q2\n", "utf8");
  fs.mkdirSync(path.join(dir, "evidence"));
  fs.writeFileSync(path.join(dir, "evidence", "ev-1.md"), "---\nlens: official\nquality: A\nsupports: [T1]\n---\nbody\n", "utf8");
  fs.writeFileSync(path.join(dir, "review.md"), "# Review\n## 覆盖表\n| topic | official | quant |\n|---|---|---|\n| T1 | 1 卡 | — |\n", "utf8");
  const caseA = coverageIssues(dir);
  fs.writeFileSync(path.join(dir, "review.md"), "# Review\n## 覆盖表\n| topic | official | quant |\n|---|---|---|\n| T1 (gap analysis) | 1 卡 | — |\n", "utf8");
  const caseB = coverageIssues(dir);
  fs.writeFileSync(path.join(dir, "review.md"), "# Review\n## 覆盖表\n| topic | official | quant |\n|---|---|---|\n| T1 | gap: no docs | |\n", "utf8");
  const caseC = coverageIssues(dir);
  console.log("F_R2_4:", { caseA, caseB, caseC });
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
'
```

实测输出：
```
F_R2_4: { caseA: [ 'T1 的 lens 格为空/— 但没有 gap/n-a 解释' ], caseB: [], caseC: [] }
```

## 根因（假设 → 已证）
已证：`review-contract.mjs:155` 对 `row.join(' ')` 做 `/gap|n\/a|不适用/i` 正则判断，导致首列主题名或其他列文字直接豁免当前空白/破折号格。

## 牵出的失败类
逐格校验门禁退化成整行字符串 `join(' ')` 正则，使不相干列的文本屏蔽本列缺口。

## 修法

checks/lib/gates/review-contract.mjs 将 !/gap|n\/a|不适用/i.test(row.join(" ")) 收紧为 test(cell)，邻列含 gap 不再豁免空/— 格。

## 修复判据

tests/run/gates/review-contract.spec.mjs 10/10 PASS。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/review-contract.mjs",
    "tests/run/gates/review-contract.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/run/gates/review-contract.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-639 coverageIssues：仅当前单元格本身的 gap/n-a 说明有效，议题名或邻列含 gap 不得豁免空/—格"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/run/gates/review-contract.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/review-contract.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
