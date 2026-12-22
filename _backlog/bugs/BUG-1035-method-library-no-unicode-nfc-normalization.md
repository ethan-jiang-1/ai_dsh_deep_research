---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1035：方法库全子系统缺失 Unicode NFC/NFD 归一化——允许 Café(NFC) 与 Cafe\u0301(NFD) 同名共存

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C3（RE-51 / RE-31）：按 RE-31 Unicode 边界矩阵检索 `.normalize(`（命中 0 处）并测试 NFC/NFD 同名 upsert；动态复现。

## 症状

macOS APFS/输入法常见的 NFD 与 NFC 重音字母在 UI 肉眼完全相同，但 `upsertMethodEntry` 判定为不同名称并创建第 2 条条目（后续编辑/删除/设默认均可能错操作）。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（library-fold.ts · method-library-write.ts） / ② 行为
- DSH 不变量：fail-loud — 视觉等价的方法名必须归入同一身份
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `upsertMethodEntry` + `foldLibrary`

```text
const lib = '## Caf\u00e9（2026-12-22）\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
upsertMethodEntry(lib, { name: 'Cafe\u0301', ... }, { defaultAction: 'preserve' })
// Actual: action='created', foldLibrary(out).length === 2  (Expected: action='updated', length === 1)
```

## 根因（假设 → 已证）

已证：`library-fold.ts:75-115` 仅剥离 `\p{Cf}` 格式字符（BUG-167），未执行 `.normalize("NFC")`。

## 牵出的失败类

- 同机制第 2 次（BUG-167 Unicode 身份归一化缺口）｜处置：类修。

## 修法

在 `stripFormatChars` 或方法名比较/存储入口统一执行 `.normalize("NFC")`。

## 修复判据

- 已有 `Café`（NFC）后 upsert/setDefault/remove `Cafe\u0301`（NFD）均命中同一条目，库长度保持 1。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/library-fold.ts",
    "packages/deep-research-pack/src/lib/method-library/method-library-write.ts",
    "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t BUG-1035",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t BUG-1035",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  }
}
```
