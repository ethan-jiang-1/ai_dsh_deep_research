---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-565：`foldEvidenceMatrix` 对 `lens` 大小写敏感而 `QualityRadar` 转小写展示，导致同透镜分裂两列并误判覆盖缺口

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — foldEvidenceMatrix 统一小写 lens 键合并同类列并同步 QualityRadar，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当 `topics.md` 中声明 `- lenses: [official]`（小写规范值），而某个 `evidence/*.md` 的 YAML frontmatter 写入 `lens: Official`（首字母大写，模型手写 YAML 常见变体）时：
1. `foldEvidenceMatrix` 直接用原始大小写拼装列集合与矩阵键，产生 `['Official', 'official']` 两个列键；
2. `cells['T1']['official']` 被记为 `0`（判定为覆写缺口），对应卡片落到 `cells['T1']['Official'] = 1`；
3. UI 层 `QualityRadar` 用 `lens.toLowerCase()` 查找翻译名，最终在矩阵表头渲染出两列名字完全相同的「官方口径 / Official」（一列显示红色 `0` 缺口、另一列显示 `1`）。

## 分诊与授权
- 严重级：P2（真实多模型写作 frontmatter 大小写轻微差异即可把已覆盖透镜错报为研究缺口并分裂重复表头）
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/evidence-matrix.ts` vs `packages/deep-research-pack/src/client/research-status/QualityRadar.tsx`
- DSH 不变量：矩阵纯折算与雷达渲染层的 lens 键规范化口径必须同源一致
- 触及面：`packages/deep-research-pack/src/lib/run/evidence-matrix.ts`
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — `r2-rtl-probe.mjs` P5 调用 `foldEvidenceMatrix` 传入 `topics.md` 为 `[official]` 与卡片 `lens: Official`。

实测输出：
```json
{
  "caseMismatchLenses": ["Official", "official"],
  "caseMismatchCellOfficial": 0
}
```

## 根因（假设 → 已证）
已证：`QualityRadar.tsx` 第 15/20 行执行 `const key = lens.toLowerCase()`，而 `evidence-matrix.ts` 第 62/147/194/228/249 行从未对 `lens` 做小写规范化（而同一文件中的 `quality` 与 `source_tier` 均在 `normalizeQuality`/`normalizeTier` 中做了大小写归一）。

## 牵出的失败类
同一结构解析器对部分枚举字段做大小写归一、遗漏 `lens` 枚举，导致下游矩阵聚合键与显示映射键分叉。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：在 `evidence-matrix.ts` 读取 `topics.md` 与证据卡 `lens` 时统一 `trim().toLowerCase()`（或对内置 lens id 统一小写化）。

## 修复判据
1. `topics.md` 为 `official`、证据卡为 `Official` 时，矩阵合并为单列 `official` 且 `cells['T1']['official'] === 1`。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/evidence-matrix.ts",
    "tests/cockpit/lib/run/evidence-matrix.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/run/evidence-matrix.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-565：lens 大小写差异（Academic vs academic）导致证据矩阵分裂两列"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/run/evidence-matrix.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/evidence-matrix.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
