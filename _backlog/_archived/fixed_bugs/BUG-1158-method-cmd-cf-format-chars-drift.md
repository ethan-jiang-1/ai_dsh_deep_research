---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1158：parseMethodLibraryCommand 仅做 NFC 未剥离 \p{Cf} 致合法操作 claim 被静默丢弃

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51 双端契约差分探索（BUG-1090 残差，Node v24.23.0 动态复现）

## 症状
命令名称含零宽字符 `\u200b`（如 `"策略\u200b"`）时，`parseMethodLibraryCommand` 保留了长度 3，而 `foldLibrary`/`entryName` 已剥离 `\p{Cf}` 为 `"策略"`（长度 2），比对失配致 claim 静默丢弃。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-unicode-norm；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
const cmd = parseMethodLibraryCommand("【方法库操作】" + JSON.stringify({ operationId: "1234567890123456", action: "save", name: "策略\u200b", payloadHash: "a".repeat(64) }))
// Actual: cmd.name === "策略\u200b" (len 3)
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/method-library/method-library-operation.ts:46` 仅调 `.trim().normalize("NFC")`，未复用 `library-fold.ts` 的 `normalizeMethodName`（含 `.replace(/\p{Cf}/gu, "")`）。
根因证据：Node v24.23.0 动态复现：`{"name":"策略\u200b","len":3}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1090）｜处置：类修 — 全链路复用 `normalizeMethodName`

## 修法
将 `:46` 替换为调用 `library-fold.ts` 唯一正本 `normalizeMethodName`。

## 修复判据
含 `\u200b`/`\ufeff`/`\u200e` 与 NFD 组合音标的命令名与 `foldLibrary` 严格同判。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/method-library-operation.ts",
    "tests/contracts/round7-wave1.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1158\"",
    "exit": 1,
    "output": "AssertionError: format char mismatch"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1158\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave1.spec.ts"
  }
}
```
