---
status: 已修
severity: P1
opened: 2026-12-23
source: audit
---

# BUG-1163：CitationHoverLayer closeImmediate 与缓存命中未递增 reqIdRef 致旧文档响应覆盖新卡

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 异步竞态源码审计（BUG-1107 残差）

## 症状
在 `docA` 发起未缓存 `loadPreview("evidence/a.md")`（`reqId=1`）未返回时切到 `docB` 并悬浮已缓存的同名 `evidence/a.md`，`docA` 晚到响应仍通过 `activeRelRef === relPath && reqIdRef === reqId` 守卫覆盖 `docB` 的悬浮卡。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：client / ② 行为
- DSH 不变量：model-visible ⟺ logged
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F2-client-race；批 Note：待补

## 复现
复现状态：未动态跑 React hook — 源码机制确定
边界：client / ② 行为
`docA` 悬浮未缓存 `evidence/a.md`（挂起 promise，reqId=1）→ 切 `docB`（`closeImmediate` 未自增 `reqIdRef`）→ 悬浮已缓存 `evidence/a.md`（未自增 `reqIdRef`）→ resolve `docA` promise → 显示 `docA` 内容。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx:103-108,131-142` 中 `closeImmediate` 与缓存命中提前返回分支均未执行 `reqIdRef.current += 1`。
根因证据：源码行核对：`CitationHoverLayer.tsx:103-108,131-142`。
DSH 不变量：违反 model-visible ⟺ logged。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1107）｜处置：实例修 — 取消与缓存命中均递增 `reqIdRef`

## 修法
在 `closeImmediate()` 与缓存命中分支首行执行 `reqIdRef.current += 1`。

## 修复判据
上述 `docA` 挂起 → 切 `docB` 命中缓存 → `docA` 晚到场景下卡片保持 `docB` 内容不被覆盖。

## 修复关联
BUG-1107 残差（已归档）（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx",
    "tests/contracts/round7-wave2.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave2.spec.ts -t \"BUG-1163\"",
    "exit": 1,
    "output": "AssertionError: stale response overwrote preview"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave2.spec.ts -t \"BUG-1163\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave2.spec.ts"
  }
}
```
