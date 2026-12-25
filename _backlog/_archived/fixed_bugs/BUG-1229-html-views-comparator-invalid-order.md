---
status: 已修
severity: P1
opened: 2026-12-25
source: audit
---

# BUG-1229：htmlViewNamesOf 比较器对同版本 HTML 视图不是反对称：排序结果/“最新”选择随目录列举顺序漂移，签名违反顺序无关

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 属性测试（24 排列穷举 + 同版本双视图，Node v24.23.0）

## 症状
`byNewest(report-v1.html, dashboard-v1.html)` 与反向都返回 -1（非反对称），`finalViewSetSignatureOf` 对同文件集不同列举顺序给出 `h:dashboard-v1.html,report-v1.html|v:1|b:-` vs `h:report-v1.html,dashboard-v1.html|v:1|b:-`；`htmlViewNameForVersion` 选的 iframe 也随之变。`[a-v1,b-v1,c-v2,d-v1]` 的 24 排列得 6 种不同排序。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：client / pure（client/research-final/html-views.ts）
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — final 页签视图选择与 30s watcher 签名
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-client-ui — 同源：无效比较器（承接 BUG-1161）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：client / pure（client/research-final/html-views.ts）
```
node --import tsx/esm runtime/bughunt8/client-ui/html-sort-repro.ts
sorted a: [dashboard-v1.html, report-v1.html] ; sorted b: 反序
signature order-independent? false ; picked html a vs b differs
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/client/research-final/html-views.ts:23-29` 的比较器：`va !== null && vb !== null && va === vb` 后落到 `if (va !== null) return -1`，因此 (a,b) 与 (b,a) 都 -1；注释 :18 说“同版本按名兜底”，:37 说签名“顺序无关”。现有测试只喂互不相同的版本。

## 牵出的失败类
- 同机制第 2 次（承 BUG-1161 的比较器）｜处置：类修 — 版本同则按 name 词典序 tie-break；所有下游 assume 全序

## 修法
补 equal-version tie-break（如 name localeCompare）；在排列/性质测试里断言 antisymmetric、transitive、signature 顺序无关。

## 修复判据
同版本多 HTML 的任意列举顺序选同一文件、签名同一、排序确定；不同版本仍新在前；单文件/空集负控不变；无无谓 re-render/auto-reload。

## 修复关联
none — 机械/局部修复（round8-wave5）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/html-views.ts",
    "tests/cockpit/client/round8-wave5.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/round8-wave5.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 2 failed (2)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/round8-wave5.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/round8-wave5.spec.ts"
  }
}
```
