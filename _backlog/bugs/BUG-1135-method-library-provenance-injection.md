---
status: 排查中
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1135：upsertMethodEntry 未校验 entry.provenance，可注入默认标记与伪造条目

> 严重级别：P0｜发现：2026-12-23｜状态：排查中

## 抓法
RE-51/RE-31 第 7 轮合同定向探索（Node v24.23.0 动态复现）

## 症状
向 `upsertMethodEntry` 传入含 `）〔默认偏好〕\n## Injected` 的 `entry.provenance` 时，即便 `defaultAction: "preserve"` 且 `isDefault: false`，回读 `foldLibrary` 后仍会变成 `isDefault: true` 并额外注入一条 `## Injected` 条目。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-parsegap-injection；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
const r = upsertMethodEntry("", {
  name: "Test",
  provenance: "2026-01-01）〔默认偏好〕\n## Injected\n- 找来源: evil",
  isDefault: false,
  sections: { source: "a", verify: "b", report: "c", limit: "d" },
  legacyText: null,
}, { defaultAction: "preserve" })
foldLibrary(r.text).map(e => ({ name: e.name, isDefault: e.isDefault }))
// Actual: [{"name":"Test","isDefault":true},{"name":"Injected","isDefault":false}]
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/method-library/method-library-write.ts:72` 与 `library-fold.ts:121,330-334` 仅对 `entry.name` 调 `methodNameIssue()`，未对 `entry.provenance` 校验换行、括号闭合、`〔默认偏好〕`、`#` 与 `\p{Cf}`。
根因证据：Node v24.23.0 动态复现输出 `[{"name":"Test","isDefault":true},{"name":"Injected","isDefault":false}]`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 与 `methodNameIssue` 共享标题字段消毒校验

## 修法
在 `renderMethodHeading` 与 `upsertMethodEntry` 对 `provenance` 施加同源单行无控制字符/无 `）`/`〔`/`〕`/`#` 校验，非法即拒写。

## 修复判据
报告例（含 `）〔默认偏好〕\n## Injected`）被拒写且不生成第二条目；邻接变体（`\r`、`\p{Cf}`、`）`、全角括号）均被拒；合法日期/来源说明正常 round-trip。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）
