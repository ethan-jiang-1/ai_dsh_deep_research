---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1090：method-library 多处漏做 Unicode NFC 归一化，macOS NFD 方法名删/设默认必报 ML_READBACK_MISMATCH（BUG-1033 未闭环）

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地（Wave 1 F1 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.02 编码矩阵（NFD `cafe\u0301` vs NFC `café`）；实测复现。

## 症状

`foldLibrary`/`upsertMethodEntry` 已转 NFC，但 `removePreservesSurvivors`、`executeSetDefault`、`executeRemoveEntry`、`parseMethodLibraryCommand` 仍保留 NFD 原串，导致回读全等核对失败并回滚合法操作。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack method-library（method-library-write.ts:255 · method-library-tool.ts:222,248 · method-library-commands.ts:154） / ② 行为
- DSH 不变量：fail-loud — 同名方法在规范等价 Unicode 编码下必须行为一致
- 触及面：pack 公共行为
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — `removePreservesSurvivors(libNfc, "", "cafe\u0301")` 实测返回 `false`。

## 根因（假设 → 已证）

已证：`BUG-1033`/`BUG-1035` 修复未覆盖工具层回读比较与命令解析入口。

## 牵出的失败类

同机制第 2 次（Unicode 归一遗漏）｜处置：类修。

## 修法

抽出单一 `normalizeMethodName()`（`trim().normalize("NFC")`）并在所有入口、回读比较、claim 匹配处强制调用。

## 修复判据

- NFD/NFC 混合执行保存、设默认、删除与 UI claim 匹配均成功且回读一致。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/method-library-write.ts",
    "packages/deep-research-pack/src/method-library-tool.ts",
    "packages/deep-research-pack/src/lib/method-library/method-library-operation.ts",
    "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t \"BUG-1090\"",
    "exit": 1,
    "output": "false !== true"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t \"BUG-1090\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  }
}
```
