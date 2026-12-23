---
status: 已修
severity: P0
opened: 2026-12-23
source: gate
---

# BUG-1146：vendor-links 门禁正则未兼容 pnpm v9 单引号键名导致 registry 泄漏校验 100% 死代码

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51 Gate 05 变异探针（向真实 lockfile 副本注入泄漏条目，Node v24.23.0 实测）

## 症状
当前仓 `pnpm-lock.yaml`（pnpm v9）对所有 `@deepseek-ai/*` 键使用单引号（如 `  '@deepseek-ai/libreoffice-kit-darwin-arm64@0.2.4':`），而 `vendor-links` 正则要求无引号起始，注入 `  '@deepseek-ai/cordis@9.9.9':` 后门禁仍放行。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：repo gate / L0
- DSH 不变量：verify the world
- 触及面：门禁与验收合同 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-gate-false-green；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 读真实 `pnpm-lock.yaml` 实测
边界：repo gate / L0
在真实 `pnpm-lock.yaml` 副本末尾追加 `\n  '@deepseek-ai/cordis@9.9.9':\n    resolution: {integrity: sha512-x}\n`，用 `checks/verify/gates/d-vendor.ts:471` 正则 `/^  \/?@deepseek-ai\/cordis@\d/m` 测试返回 `false`。

## 根因（假设 → 已证）
`checks/verify/gates/d-vendor.ts:470-474` 正则未允许可选引号 `['"]?`。
根因证据：Node v24.23.0 动态复现：`{"hasQuotedScoped":true,"matched":false}`。
DSH 不变量：违反 verify the world。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 门禁 YAML/lockfile 匹配兼容引号变体并配反证 CASE

## 修法
将正则改为 `/^  ['"]?\/?@deepseek-ai\/${name}@\d/m`（并核查同文件其它 lockfile 正则），在 `gates-cases.ts` 补带单引号的负控 case。

## 修复判据
单引号/双引号/无引号三种 `@deepseek-ai/{cordis,cosmokit,schemastery}@9.9.9` 注入均触发红灯；真实健康 lockfile 保持绿灯。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/verify/gates/d-vendor.ts",
    "tests/contracts/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1146\"",
    "exit": 1,
    "output": "AssertionError: quoted pnpm v9 key missed"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1146\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-p0.spec.ts"
  }
}
```
