---
status: 已修
severity: P1
opened: 2026-12-25
source: runtime
---

# BUG-1231：rebuild-guard 在 sessions 组目录不可读时 fail-open：在飞回合被隐藏，自愈重建放行（会截断在写日志尾）

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 故障注入（chmod 000 组目录 + 真 inFlightBlockersOf，Node v24.23.0）

## 症状
可读组目录下：一个 `turn/start` 未收口的会话返回 1 个 active-turn blocker；把组目录 chmod 000 后 `inFlightBlockersOf` 返回 `[]`，`rebuildDecision` → `{allowed:true}`。run-driver 随后会停通道，截断正在写的日志尾部（BUG-007 形态）。模块注释说「日志读不出 + 刚写过 → 保守视为阻碍」。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：channel / ② 行为（checks/lib/channel/rebuild-guard.ts）
- DSH 不变量：fail-loud
- 触及面：none — 自愈重建前置安全门
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-tools-channel — 同源：读不清 → 保守阻挡（承 BUG-007）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：channel / ② 行为（checks/lib/channel/rebuild-guard.ts）
```
node --import tsx/esm runtime/bughunt8/tools-channel/repro-rebuild-guard.ts
before chmod: 1 active-turn blocker
after chmod: 0 [] allowed=true
```

## 根因（假设 → 已证）
`checks/lib/channel/rebuild-guard.ts:57,62`: `readdirSync` 的 catch 直接 `return blockers` / `continue`；:90-97 rebuildDecision 随后 allowed:true。:69 statSync catch 也 skip 单条日志。文件头 :12-14 明确读失败不许折成「没有回合」。

## 牵出的失败类
- 同机制第 1 次（自愈在飞守卫）｜处置：类修 — 读失败返回“未知/阻挡”，不能等同空列表

## 修法
readdir/stat 失败时返回 blocked 未知（rebuildDecision 不放行）并带可读原因；只有成功读到的空列表才是“无在飞”。

## 修复判据
组目录不可读时 inFlightBlockersOf 不为空或 rebuildDecision 拒绝（带原因）；可读且无活跃回合仍允许；真实活跃回合仍阻挡。

## 修复关联
none — 机械/局部修复（round8-wave3）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/channel/rebuild-guard.ts",
    "tests/contracts/round8-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave3.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 7 failed (7)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave3.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave3.spec.ts"
  }
}
```
