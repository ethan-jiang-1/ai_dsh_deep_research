---
status: 已修
severity: P1
opened: 2026-12-25
source: gate
---

# BUG-1216：run-accept 的 --sessions 缺值时静默回退 $DSH_HOME/sessions，用错语料做验收（无 exit 2）

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 CLI 参数变异（真 CLI，Node v24.23.0）

## 症状
`run-accept <bundle> --sessions` 不带值：`opt()` 返回 fallback → 用默认 sessions root（47 份）跑完全部 gate 并出 verdict，无「需要值」错误；与未传 --sessions 的调用无法区分。同类 BUG-406 已在 node-gate/evidence-audit/silent-zone 修过。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：gate / CLI（checks/run-gates/run-accept.ts）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — run-accept 参数面
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-gates — 同源：run-gate CLI 参数解析（承 BUG-1149/406）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：gate / CLI（checks/run-gates/run-accept.ts）
```
DSH_HOME=$PWD/runtime/harness-home node checks/run-gates/run-accept.ts runtime/bughunt8/gates/tmp/drt_x --sessions
-> 跑 47 份默认语料；无「未知参数/需要值」；exit 1
```

## 根因（假设 → 已证）
`checks/run-gates/run-accept.ts:37-40` opt() 在下一个 token 是 undefined 时返回 fallback；`:45-52` 的 KNOWN_OPTS 校验只 `i+=1; continue` 不检查值存在；`:82` `opt("--sessions") ?? join(home,'sessions')`。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-406 / BUG-1149）｜处置：类修 — 走共享 CLI 值解释器，缺值即 exit 2

## 修法
对带值选项统一检查下一 token 是否存在且不以 `--` 开头（否则 usage exit 2）；`--sessions` / `--sessions=xx` 同判。

## 修复判据
`--sessions` 缺值、`--sessions --no-write` 都 exit 2；`--sessions dir` 正常；未传时默认 corpus 仍工作；其它 gated flags 不误红。

## 修复关联
none — 机械/局部修复（round8-wave2）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/run-gates/run-accept.ts",
    "tests/contracts/round8-wave2.spec.ts",
    "checks/lib/gates/run-accept-args.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave2.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 10 failed (10)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave2.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave2.spec.ts"
  }
}
```
