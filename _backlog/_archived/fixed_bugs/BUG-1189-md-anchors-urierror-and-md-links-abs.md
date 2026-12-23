---
status: 已修
severity: P1
opened: 2026-12-23
source: gate
---

# BUG-1189：md-anchors 对 #100% 裸调 decodeURIComponent 抛 URIError 崩停 verify（md-links 放行 /etc/hosts）

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 畸形 URI/绝对路径探索（Node v24.23.0 核证）

## 症状
Markdown 链接含 `#100%` 时 `md-anchors` 抛出未捕获 `URIError` 直接崩停整个 `verify.ts`；`md-links` 对指向 `/etc/hosts` 的 Markdown 链接跳过 tracked 检查直接放行。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：repo gate / L0
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-gate-crash；批 Note：待补

## 复现
复现状态：稳定 — `verify.ts --only=md-anchors` 实测崩停
边界：repo gate / L0
在任一受跟踪 `.md` 加入如下示例跑 `md-anchors`（抛 `URIError`）或 `/etc/hosts` 链接跑 `md-links`（退出 0）：

```md
[x](README.md#100%)
[x](/etc/hosts)
```

## 根因（假设 → 已证）
`checks/verify/gates/a-docs.ts:132-133,156-157,255`：`decodeURIComponent(frag)` 无 `try/catch`；`md-links` 未拒仓外绝对路径（`rel.startsWith("..")` 亦误伤 `..drafts/`）。
根因证据：建卡后实跑 `node checks/verify/verify.ts --only=md-anchors` 在 `checks/verify/gates/a-docs.ts:255` 当场抛出 `URIError: URI malformed` 崩停整个 verify 进程。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1095）｜处置：类修 — URI 安全解码与严格仓库边界判定

## 修法
包裹 `decodeURIComponent` 并对非法转义明确 `fail()`；`md-links` 拒仓内出现 `/...` 本机绝对路径并复用严格 `isOutside` 判定。

## 修复判据
`#100%` 报门禁 fail 而非未捕获崩停；`/etc/hosts` 报 fail；合法中文编码锚点仍通过。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/verify/gates/a-docs.ts",
    "checks/lib/harness/gates-cases.ts"
  ],
  "red": {
    "command": "node checks/smoke/gates.e2e.ts --gate=md-anchors --gate=md-links",
    "exit": 1,
    "output": "URIError: URI malformed at checks/verify/gates/a-docs.ts:255"
  },
  "green": {
    "command": "node checks/smoke/gates.e2e.ts --gate=md-anchors --gate=md-links",
    "exit": 0
  },
  "guard": {
    "path": "checks/smoke/gates.e2e.ts"
  }
}
```
