---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-851：team-preflight.e2e 模块顶层 TDZ（`isUnknownArray` 先用后初始化）——真模型组队验证车道自 2026-12-08 起死

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；`isUnknownArray` 改为提升函数声明，全 `checks/smoke/` 补 AST 顶层 TDZ 守卫 + `cli-exit.e2e` 沙盒加载用例；去向：none — 冒烟脚本与守卫；审查：agent — 红→绿及全 14 入口加载扫描通过）

## 症状
`node checks/smoke/team-preflight.e2e.ts` 在模块加载期即崩：
`ReferenceError: Cannot access 'isUnknownArray' before initialization`
（team-preflight.e2e.ts:89 `bundlesOfManifest` 引用在其 `const` 初始化之前；顶层 :53 调用触发）。
车道（真模型档：0.3.0 具名 subagent `agent_preset=…` 组队 ×2 / list_agents / send_message 回报）
在迁移验收前后均未真正运行——升级 Note 的「真模型档未在本轮跑」清单含本车道，实际是**跑不起来**。

## 分诊与授权
- 严重级：P1 — 真模型组队合同（0.3.0 具名 subagent 组合画像）零验证覆盖；TDZ 引入早于迁移（ccc7e3f3 2026-12-08 ts-03 重构），本次雷达发现
- 表面 / 边界：install（真进程冒烟） / ② 行为
- DSH 不变量：fail-loud（车道死了 8 天无人看见——升级验证清单口径缺「入口能加载」前置）
- 触及面：none — 冒烟脚本自身缺陷
- 授权：自授权（P1/P2 修理型修复）
- 批：cluster `sweep-infra-rot` — 同批卡：BUG-850、BUG-847、BUG-848

## 复现
复现状态：稳定 — 命令
边界：② 行为 — `source tools/env.sh && DEEPSEEK_API_KEY=… node checks/smoke/team-preflight.e2e.ts`（exit 1，模块加载期）
证据：runtime/explore/2026-12-16-030-sweep/lead/radar-team.log；
引入点：`git log -S isUnknownArray -- checks/smoke/team-preflight.e2e.ts` → ccc7e3f3（2026-12-08）。

## 根因（假设 → 已证）
ts-03 零克隆重构把 helper 迁移/去重时形成 TDZ：`bundlesOfManifest`（:89 使用 `isUnknownArray`）
在源码顺序上先于 `isUnknownArray` 的 `const` 初始化，而顶层代码（:53）即刻调用 → 模块加载死。
与 0.3.0 迁移无关（时间线已证），属迁移窗口外但被本次全车道扫照出的存量腐烂。
根因证据：radar-team.log 栈（:53 → :89）+ git -S 定位。
DSH 不变量：fail-loud 的反面实例——入口加载从未被车道自身验证。

## 牵出的失败类
- 同机制第 1 次｜处置：待类排查 — 「冒烟/入口脚本缺『自身可加载』冒检」。
  所有 dev-only/真模型档入口（不在常规 CI 车）应有一条零成本 `node --import tsx/esm -e 'import("<entry>")'`
  型加载冒检或 CI 触发，防 TDZ/坏 import 静默断道。

## 修法
调整声明顺序（`isUnknownArray` 提前）或改为函数提升；修后真模型档按既有路由补跑一次组队验证。

## 修复判据
- 报告例：`node --import tsx/esm checks/smoke/team-preflight.e2e.ts --help 类 dry 形态`（或直接真跑）exit ≠ ReferenceError；
  最小判据 = 模块可加载（import 冒检 exit 0）；
- 邻接变体：对 checks/smoke 全量入口跑 import 冒检零 TDZ/解析错（一次性脚本即可）；
- 负控：故意再次先引用后初始化时冒检必须红。

## 修复关联
已修进树（`checks/smoke/team-preflight.e2e.ts` + `checks/smoke/cli-exit.e2e.ts` + `tests/checks/repo/smoke-entry-load.test.ts`）；去向：none。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "checks/smoke/team-preflight.e2e.ts",
    "checks/smoke/cli-exit.e2e.ts",
    "tests/checks/repo/smoke-entry-load.test.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/checks/repo/smoke-entry-load.test.ts",
    "exit": 1,
    "output": "ReferenceError: Cannot access 'isUnknownArray' before initialization at bundlesOfManifest (checks/smoke/team-preflight.e2e.ts:89:3)"
  },
  "green": {
    "command": "pnpm exec vitest run tests/checks/repo/smoke-entry-load.test.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/repo/smoke-entry-load.test.ts"
  }
}
```

邻接全扫：checks/smoke 全 14 个入口零加载期 TDZ 崩溃，`node checks/smoke/cli-exit.e2e.ts` 沙盒实跑 `team-preflight.e2e.ts` 越过模块顶层并以 exit 2 收场。
