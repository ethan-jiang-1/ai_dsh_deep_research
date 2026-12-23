---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1176：doctor-core evaluateDumpConfig 不认双引号包名且空白 --workspace 遮蔽 env/settings

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 ParseGap 探索（BUG-1096 残差，Node v24.23.0 动态复现）

## 症状
dump-config 输出双引号包名 `name: "dsh-deep-research-pack/guards"` 时误报缺失；传入 `--workspace "   "` 时静默屏蔽了有效的 `envWorkspace` 与 `settingsWorkspace`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：doctor / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-parsegap-yaml；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：doctor / ② 行为
```ts
evaluateDumpConfig({ status: 0, stdout: '  name: "dsh-deep-research-pack/guards"\n', expectedRows: ["dsh-deep-research-pack/guards"] }) // fail
doctorWorkspaceVerdict({ workspaceArg: "   ", envWorkspace: "/tmp", settingsWorkspace: "/tmp", osHome: "/Users/alice", dshHome: "/Users/alice/.dsh", packRoot: "/opt/pack" }) // workspace: null
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/doctor/doctor-core.ts:123-125` 仅允许可选单引号 `'?`；`:172-176` 对空白 `workspaceArg` trim 成 `""` 后 `??` 停止回退。
根因证据：Node v24.23.0 动态复现：`r1.level="fail"`、`r2.workspace=null`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1096）｜处置：实例修 — 同源支持双引号与空白回退

## 修法
匹配正则兼容单/双引号包裹（成对引用）；将空白 `workspaceArg` 归一为 `undefined` 或直接报错提示参数无效。

## 修复判据
单引号/双引号/无引号均通过；空白 `--workspace` 不再静默吞掉 env/settings（或明确报错）。

## 修复关联
BUG-1096 残差（已归档）（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/doctor/doctor-core.ts",
    "tests/contracts/round7-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1176\"",
    "exit": 1,
    "output": "AssertionError: double-quoted pack row missed"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1176\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave3.spec.ts"
  }
}
```
