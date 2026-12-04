---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-566：`QualityRadar` 在 `evidence/` 目录本身不可读且无 `topics.md` 时隐藏故障说明，仅显示「0 个独立域名 + 重试」

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — QualityRadar 在 evidence/ 不可读时渲染结构化错误说明并保留重试动作，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当 `drt_<slug>/evidence/` 目录列举本身失败（`matrix.state === 'unreadable'`）且尚未生成或读不到 `topics.md` 时：`QualityRadar` 只判断 `unreadableCards > 0 || invalidCards > 0` 才渲染 `warnText`，因为目录级失败时单卡计数均为空（`unreadableCards === 0 && invalidCards === 0`），组件仅展示「证据质量雷达 0 个独立域名 [重试]」，既不说明证据目录/主题文件不可读，又展示「0 个独立域名」。

## 分诊与授权
- 严重级：P2（目录 I/O 失败在雷达卡片内部无错因文案，“不可读 ≠ 0 域名”边界缺漏）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-status/QualityRadar.tsx`
- DSH 不变量：不可读态必须明确告知不可读原因，不得仅以 0 值摘要呈现
- 触及面：`packages/deep-research-pack/src/client/research-status/QualityRadar.tsx`
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — `r2-rtl-probe.mjs` P5 渲染 `QualityRadar({ matrix: foldEvidenceMatrix({ topicsState: 'absent', topicsText: null, evidenceState: 'unreadable', cards: [] }) })`。

实测输出：
```json
{
  "unreadableRadarText": "证据质量雷达0 个独立域名重试",
  "unreadableRadarHasWarnText": false
}
```

## 根因（假设 → 已证）
已证：`QualityRadar.tsx` 第 94 行仅覆盖了单张证据卡的失败计数 `matrix.unreadableCards > 0 || matrix.invalidCards > 0`，漏掉了 `matrix.state === 'unreadable'`（目录级失败）的提示分支；且 `matrix.state !== 'ok'` 时第 83–85 行仍按 `uniquePublishers === 0` 渲染「0 个独立域名」Tag。

## 牵出的失败类
组合错误状态中仅对子项（单卡）计数渲染告警，遗漏容器/目录整体失败状态的显性说明。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：当 `matrix.state === 'unreadable'` 或 `matrix.evidenceState === 'unreadable'` / `matrix.topicsState === 'unreadable'` 时渲染明确的不可读告警提示，避免无错因地只显示「0 个独立域名」。

## 修复判据
1. RTL 断言 `QualityRadar` 在 `matrix.state === 'unreadable'` 时展示可读失败原因且具备清晰错误语义，不伪装成 `0 个独立域名`。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/QualityRadar.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-status/protocol-radar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-status/protocol-radar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-566：evidence 目录不可读且无 topics.md 时 QualityRadar 未显示任何错误提示"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-status/protocol-radar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-status/protocol-radar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
