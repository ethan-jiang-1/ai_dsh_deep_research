---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-732：缺口卡被计入证据卡总数并抬高「一手占比」

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：研究状态 › QualityRadar / foldEvidenceMatrix

## 症状

乒乓 run 的 `中国体系 × 学术与方法` 绿灯命中 1，但下钻只有“缺口卡：T1 学术面…本卡不承载任何结论”；同一卡 `source_tier: primary / quality: D` 把一手占比抬到 63%（真实 primary 9/16≈56%）。

## 复现

打开乒乓状态 → 信源质量与议题覆盖 → 点该格 → 下钻；对照 evidence 目录中 1 张缺口卡。证据 st-radar-cell/st-interact-drawer。

## 根因（已证）

`foldEvidenceMatrix` 未排除 gap 卡（无 gap 谓词），按普通证据计入 tiers/cells。

## 修法

缺口卡从计数/矩阵中排除（保留显式缺口提示）；单元测试覆盖。

## 修复判据

含缺口卡的 run 证据总数与一手占比只计真实证据；缺口仍可见为「缺口」。

## 证据

runtime/exploratory/shots/st-radar-cell.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/evidence-matrix.ts",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "tests/cockpit/lib/run/evidence-matrix.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/run/evidence-matrix.spec.ts --test-name-pattern \"BUG-732\"",
    "exit": 1,
    "output": "缺口卡被计入 validCards/byTier/cells"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/evidence-matrix.spec.ts"
  }
}
```
