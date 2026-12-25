---
status: 已修
severity: P1
opened: 2026-12-25
source: audit
---

# BUG-1223：evidence_list 输出的 evidenceId 回读不到：api.md.md 被削成 api.md，带空格文件名被 trim 后找错文件

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-51 双投影（list 派生的 id vs reader 归一化）× RE-31 URI 往返（MCP 工具/资源实调，Node v24.23.0）

## 症状
evidence/ 下有合法卡 `api.md.md`、` report space.md` 时 evidence_list 输出 ids `[" report space","api.md","e1"]`；读 `api.md` → `ARTIFACT_NOT_FOUND: Evidence card not found: api.md`；读 `" report space"` → 同样找不到（归一化 trim 后成 `report space.md`）；resources/read 两者都 `-32602 Resource not found`。普通 e1 正常。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：mcp / ② 行为（artifacts.ts tool + resource）
- DSH 不变量：fail-loud
- 触及面：none — MCP evidence 投影/读取
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-mcp — 同源：evidenceId→filename 双向投影（承接 BUG-1068）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：mcp / ② 行为（artifacts.ts tool + resource）
```
node --import tsx/esm runtime/bughunt8/mcp/probe-evidence-id.ts
evidence_list ids: [" report space","api.md","e1"]
api.md -> ARTIFACT_NOT_FOUND ; resources -> Resource not found
```

## 根因（假设 → 已证）
`mcp/src/artifacts.ts:1184-1213` 的 itemEvidenceId 只 `replace(/\.md$/i,"")` 一次（`api.md.md`→`api.md`）；:57-74 normalizeEvidenceFilename 仅在 id 不以 .md 结尾时加 .md 且 trim id → `api.md` 解析到 api.md（不存在）而非 api.md.md；`:1226-1236` 读取路径同样。` report space` 的 trim 使 id 不可逆。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1068）｜处置：类修 — 列出与读取共用同一 id 编解码（不要分别“尽量归一化”）

## 修法
列表输出 id 应来自同一个 filename↔id 编解码函数（如 id 就是 filename 或可逆编码），reader 不再 trim/suffix 猜测；含空格/双后缀/大写 ext 等 canonical 名可往返。

## 修复判据
evidence_list 每个 id（含 api.md.md、前导/尾随空格、E1.MD）都能通过 tool 和 resource 读回同一卡；无 id 时返回 ARTIFACT_NOT_FOUND 的旧行为对不存在 id 保留。

## 修复关联
none — 机械/局部修复（round8-wave4）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "mcp/src/artifacts.ts",
    "mcp/src/service.ts",
    "mcp/tests/unit/round8-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round8-wave4.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 8 failed (8)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round8-wave4.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/round8-wave4.spec.ts"
  }
}
```
