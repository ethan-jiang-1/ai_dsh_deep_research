---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1028：upsertMethodEntry 用未遮罩标题重算 isDefault——含 HTML 注释的默认条目更新后静默丢默认/锁死

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C3（RE-51 / RE-31）：按 RE-31 PBT 往返思路注入行内 HTML 注释于 `〔默认偏好〕` 前；动态复现。

## 症状

`## Alpha（2026-12-22）<!-- note -->〔默认偏好〕` 在 `foldLibrary` 下 `isDefault === true`，但经 `upsertMethodEntry(..., { defaultAction: "preserve" })` 更新后输出 `isDefault === false`（走工具路径则触发 `ML_READBACK_MISMATCH` 永久无法编辑）。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/method-library/method-library-write.ts） / ② 行为
- DSH 不变量：fail-loud — 写库与折库必须共用同一遮罩视图
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `foldLibrary` + `upsertMethodEntry`

```text
const lib = '## Alpha（2026-12-22）<!-- note -->〔默认偏好〕\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
// foldLibrary(lib)[0].isDefault === true
// upsertMethodEntry(lib, ..., { defaultAction: 'preserve' }) -> after isDefault === false!
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/lib/method-library/method-library-write.ts:63` 的 `headingLinesWhere` 用遮罩行匹配，但存回的是未遮罩 `rawLines[i]`；随后 `:63` 对未遮罩行调 `parseMethodHeading`。

## 牵出的失败类

- 同机制第 1 次（masked vs raw 标题解析不对称）｜处置：类修。

## 修法

在 `headingLinesWhere` 返回遮罩后标题行 `maskedLine` 供 `parseMethodHeading` 使用，保持折/写单源。

## 修复判据

- 含 `<!-- note -->` 的默认条目经 `upsertMethodEntry(preserve)` 后 `isDefault` 保持 `true`，经 `executeUpsertEntry` 不再触发回读失败。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/method-library-write.ts",
    "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t BUG-1028",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t BUG-1028",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  }
}
```
