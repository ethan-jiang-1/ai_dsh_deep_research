---
status: 已修
severity: P0
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-608：`package.json` 遗漏 `@deepseek-ai/dsh-client-ui-slots` 导致 `pack.e2e` 三连红且发布态客户端注入缺依赖

> 严重级别：P0｜发现：2026-12-05｜状态：已修 — package.json 声明 @deepseek-ai/dsh-client-ui-slots 的 peerDependencies 与 dsh.client.inject，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`packages/deep-research-pack/src/client/research-sidebar-wiring.ts` 运行时引入了 `@deepseek-ai/dsh-client-ui-slots`（`resolveSlotLabel`），构建产物 `lib/client.js` 第 11 行直接发出 `require("@deepseek-ai/dsh-client-ui-slots")`。但 `packages/deep-research-pack/package.json` 的 `peerDependencies`、`peerDependenciesMeta` 与 `dsh.client.inject` 均遗漏了 `@deepseek-ai/dsh-client-ui-slots`。执行发布打包契约烟测 `node checks/smoke/pack.e2e.mjs` 直接失败（3 项 FAIL，exit 1）。

## 分诊与授权
- 严重级：P0 — 阻断发布打包门禁（`pack.e2e.mjs` 实跑红灯），且打包安装态宿主按 `dsh.client.inject` 注入共享依赖时会漏注 `@deepseek-ai/dsh-client-ui-slots`
- 表面 / 边界：`packages/deep-research-pack/package.json`（68–135 行）、`packages/deep-research-pack/src/client/research-sidebar-wiring.ts`（第 14 行） / 发布与打包边界（`pack.e2e`）
- DSH 不变量：发布物依赖闭包与 `dsh.client.inject` 自足对齐
- 触及面：入口链 / pack 公共行为 — `package.json` 发布契约与 `dsh.client.inject`
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 直接运行仓库自带 `pack.e2e.mjs`。
边界：`install` / `pack.e2e` 边界 —

```bash
node checks/smoke/pack.e2e.mjs
```

实测输出（exit 1）：
```
FAIL  发布物依赖闭包 = peers（正向/反向/范围） — 发布物 require/import「@deepseek-ai/dsh-client-ui-slots」不在 peerDependencies（包名 @deepseek-ai/dsh-client-ui-slots）
PASS  client 运行时 require @deepseek-ai/dsh-client-ui-primitives 已在 dsh.client.inject
PASS  client inject @deepseek-ai/dsh-client-ui-primitives 已在 peerDependencies
FAIL  client 运行时 require @deepseek-ai/dsh-client-ui-slots 已在 dsh.client.inject
FAIL  client inject @deepseek-ai/dsh-client-ui-slots 已在 peerDependencies
...
pack.e2e: 3 项失败
```

## 根因（假设 → 已证）
已证：commit `ec8e8462` / 侧栏装配引入 `@deepseek-ai/dsh-client-ui-slots`（`research-sidebar-wiring.ts:14`）时，未同步更新 `packages/deep-research-pack/package.json` 的 `peerDependencies`、`peerDependenciesMeta` 与 `dsh.client.inject`；而 `pnpm verify` 中的 `pack-manifest` 仅检查结构字段、未跑 `packDepsIssues` 对发布闭包与 `client.inject` 的全量核对。

## 牵出的失败类
新增宿主 UI 插槽包依赖未同步登记 `package.json` 三件套（`peerDependencies` / `peerDependenciesMeta` / `dsh.client.inject`），且 L0 `pnpm verify` 漏拦此缺口直到 L1/发布烟测 `pack.e2e` 才暴露。

## 修法

packages/deep-research-pack/package.json 补齐 @deepseek-ai/dsh-client-ui-slots 依赖与 inject 声明并同步重生成 package-catalog 与 _dist 产物。

## 修复判据

node checks/smoke/pack.e2e.mjs 97 条检查 ALL PASS，pnpm docs:check 与 pnpm verify 通过。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/package.json",
    "docs/reference/package-catalog.generated.md",
    "checks/smoke/pack.e2e.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "node checks/smoke/pack.e2e.mjs",
    "exit": 1,
    "output": "FAIL client inject @deepseek-ai/dsh-client-ui-slots / FAIL 发布物依赖闭包 = peers"
  },
  "green": {
    "command": "node checks/smoke/pack.e2e.mjs",
    "exit": 0
  },
  "guard": {
    "path": "checks/smoke/pack.e2e.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
