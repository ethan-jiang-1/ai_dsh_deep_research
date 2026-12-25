---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1227：sanitizeHostPaths 只认 ASCII 边界：中文标点/汉字紧邻的宿主绝对路径原样泄漏到 research_status

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 边界字符变异（sanitizeHostPaths + tool 实调，Node v24.23.0）

## 症状
`sanitizeHostPaths("无法读取：/Users/alice/secret/file.txt")` 不变；`错误（/Users/…）`、`失败在/Users/…中` 也不变。MCP 工具实证：runner 失败消息 `无法读取：/Users/alice/secret/research-notes.md` 会让 `research_status` 的 error.message 原样带出宿主路径。ASCII 标点/引号/换行正常被脱敏；`C:/Users/...` 只剩 `C:<path>` 盘符。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：mcp / ② 行为（service.sanitizeHostPaths）
- DSH 不变量：fail-loud
- 触及面：none — MCP 公开错误文本
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-mcp — 同源：错误文本宿主路径脱敏（承接 BUG-985 / 1076）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：mcp / ② 行为（service.sanitizeHostPaths）
```
node --import tsx/esm runtime/bughunt8/mcp/probe-sanitize-paths.ts
node --import tsx/esm runtime/bughunt8/mcp/probe-sanitize-reachable.ts
```

## 根因（假设 → 已证）
`mcp/src/service.ts:85-99` 的 PUBLIC_HOST_PATH_RE 边界类只含 ASCII `(^|[\s"'\`=:([{,])`；:886 使用，tools.ts:101-110 也调用。中文冒号/括号/紧邻汉字不是匹配边界。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-985 / 1076）｜处置：类修 — 路径识别改为“绝对不能是路径组成部分”的 Unicode 边界或直接列举 host 前缀比对

## 修法
以 host 前缀（/Users、/home、windows drive 等）与“非路径字符”的通用 Unicode 边界判断；或把本进程已知的绝对根（repoRoot/DSH_HOME/HOME）全部做精确替换后再做通用兜底。

## 修复判据
中文冒号/括号/紧邻汉字与 ASCII 边界的 host 路径全部变 <path>；URL/相对路径/普通文本不误伤；C:/ 盘符也整个替换。

## 修复关联
none — 机械/局部修复（round8-wave4）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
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
