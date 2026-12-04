---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-591：`parseEvidenceMeta` 漏解析 YAML 多行缩进列表 `supports`，证据卡在质量矩阵中丢失 Topic 归属

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — parseEvidenceMeta 支持 YAML 多行缩进列表 supports: 后挂多个 - item，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
证据卡 frontmatter 若采用标准 YAML 多行列表格式声明所属主题（如：
```yaml
supports:
  - T1
  - T2
```
），`parseEvidenceMeta` 解析出的 `supports` 为空数组 `[]`，导致该证据卡在「研究状态 → 研究覆盖与质量雷达」中无法匹配到任何 `T1`/`T2` 主题行，矩阵误报对应主题缺证据。

## 分诊与授权
- 严重级：P2（LLM 或手写证据卡常见标准 YAML block list 写法直接丢失 `supports` 关联，使质量雷达低估覆盖率）
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/evidence-matrix.ts`（`parseEvidenceMeta`）
- DSH 不变量：YAML frontmatter 解析需同时兼容行内 `[T1, T2]` 与缩进多行 `- T1` 两种合法列表语法
- 触及面：`packages/deep-research-pack/src/lib/run/evidence-matrix.ts`
- 授权：待定（兼容多行 `- item` 续行列表）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch6.mjs` `L4_miscPureSeams` `quotedMeta`。

实测输出（输入标准 YAML 块级 `supports:\n  - T1\n  - T2`）：
```json
{
  "supports": [],
  "lens": "official"
}
```

## 根因（假设 → 已证）
已证：`parseEvidenceMeta` 的逐行 frontmatter 解析仅看冒号同行右值，没有向后收集后续缩进 `- item` 列表行。

## 牵出的失败类
手写行内单行 YAML 解析器不支持规范中的块级缩进列表语法。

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
    "output": "not ok - BUG-591：YAML 多行缩进 supports 列表未被 parseEvidenceMeta 解析成数组"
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
