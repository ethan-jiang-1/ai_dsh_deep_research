---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1171：isRepoScaffoldPath 豁免 docs/content/templates/drt_*/... 与 bundle 根 docs/* 绕过写守卫

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 路径组合探索（Node v24.23.0 动态复现）

## 症状
路径 `/ws/docs/content/templates/drt_demo/final/v1.md` 以及 `workspaceRoot === /ws/drt_demo` 时的 `/ws/drt_demo/docs/x.md` 均使 `isCriticRestrictedTarget` 返回 `false`，绕过写护栏。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：host plugin / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F3-guard-bypass；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：host plugin / ② 行为
```ts
isCriticRestrictedTarget("/ws/docs/content/templates/drt_demo/final/v1.md", "/ws", "/ws") // false
isCriticRestrictedTarget("/ws/drt_demo/docs/x.md", "/ws/drt_demo", "/ws/drt_demo") // false
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/guards/policy.ts:289-293`：line 289 排除 `REPO_SCAFFOLD_REL_RE` 后 line 290 `TEMPLATE_DIR_RE` 无条件返回 `true`；且未防 `workspaceRoot` 本身位于 `drt_<slug>` 目录。
根因证据：Node v24.23.0 动态复现：`{"a":false,"b":false}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次｜处置：类修 — bundle 检测优先于模板/脚手架豁免

## 修法
先检查绝对路径是否位于任一 `drt_<slug>/` 之下（含 `workspaceRoot` 自身为 `drt_<slug>` 情况），再判仓库脚手架豁免；限制 `TEMPLATE_DIR_RE` 锚定真实随包模板根。

## 修复判据
上述两路径均返回 `true`（受守卫限制）；真实仓库 `packages/deep-research-pack/content/templates/` 正常判定。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

合同对账：原卡第 2 条示例 workspaceRoot === "/ws/drt_demo" 与既有 BUG-859/BUG-999（~/drt_projects 命名工作区根不得误判为 bundle）直接冲突；本修法保护工作区内 drt_demo/docs/* 并保留 drt_projects 工作区根正控。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/contracts/round7-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1171\"",
    "exit": 1,
    "output": "AssertionError: expected false to be true"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1171\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave3.spec.ts"
  }
}
```
