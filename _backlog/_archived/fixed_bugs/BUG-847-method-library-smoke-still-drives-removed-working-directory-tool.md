---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-847：method-library-tool.e2e 仍在驱动 0.3.0 已删除的 `working_directory` 工具——发布门禁自升级起恒红，R1 cwd 绕过回归在 0.3.0 基线上从未运行

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；mock 删去已移除的 `working_directory` 调用，driver 改为 Host `ctx.workingDirectory.set()` 并加 `assertAllCalledToolsAreInHeader` + smoke 头部禁止 `working_directory` 断言；去向：none — 测试夹具与 smoke 对齐 0.3.0；审查：agent — `method-library-tool.e2e.ts` 真 Loader 15 项检查全绿）

## 症状
0.2.2→0.3.0 升级（2df2bd9f）后，`node checks/smoke/method-library-tool.e2e.ts` 恒红：
`Error: method-library-tool-loader-smoke: Lead working_directory cd drt_demo failed`（driver.ts:200 断言）。
该 smoke 在 checks/smoke/registry.json 登记 tier=nightly、job=deploy（CI 车道）。升级 Note
（notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md）的验证清单未包含本 smoke，
红未见、未处置——自升级提交起**守卫回归车道静默死亡**。

更重的后果：紧随 cd 步骤的三条断言正是 R1 守卫的核心回归——
`write-parent-ml`（cd 进 bundle 后 `../method-library.md` 裸写必须被 `[guard:method-library-tool-only]` 拦截）
与 `write-local-ml`（bundle 内写必须放行）。0.3.0 基线上这些**从未被执行**：即使有人改坏了
guards 的 cwd 还原逻辑（BUG-776 类），本车道也不再报警。

## 分诊与授权
- 严重级：P1 — 发布/nightly 车道恒红（违反「未跑 ≠ 通过」的可见性）；且守卫回归覆盖静默缺失，属迁移遗漏
- 表面 / 边界：install（真 Loader + mock LLM 冒烟夹具） / ② 行为（e2e 真进程）
- DSH 不变量：fail-loud（门禁红了没人看见 = 反面）；registrations are effects（夹具引用已删除的注册面）
- 触及面：none — 测试夹具与 vendor API 漂移，不涉产品代码
- 授权：自授权（P1/P2 修理型修复）
- 批：none

## 复现
复现状态：稳定 — 命令
边界：② 行为 — `node checks/smoke/method-library-tool.e2e.ts`（exit 1）
证据：runtime/explore/2026-12-16-030-sweep/lead/radar-method-library.log；
变异源 = tests/fixtures/method-library-tool/method-library-mock-llm.ts:52
`if (step === 'cd-drt') return { name: 'working_directory', args: { cd: 'drt_demo' } }`。

## 根因（假设 → 已证）
DSH 0.3.0 删除了模型工具 `working_directory`（迁移手册 09 §4.2：旧调用在 0.3.0 是 `unknown tool`；
`grep -r working_directory vendor/dsh/packages/tool-fs/src` 0 命中已证）。夹具 mock LLM 仍按 0.2.2
形状发送该工具调用 → agent-loop 返回 unknown-tool 错误 → `tool/result` isError → 断言红。
升级迁移改了 preset/投影/client 大面，但漏了本夹具的工具名面（升级 Note 验证清单缺此 smoke）。
根因证据：radar log（红因 = cd 步骤断言）+ mock-llm.ts:52 + vendor tool-fs 无该工具名。
DSH 不变量：fail-loud 被违反——车道红了但从未有人看见（升级验证面缺口）。

## 牵出的失败类
- 同机制第 1 次｜处置：待类排查 — 「0.2.2 工具名/形状仍留在仓内驱动面」
  （mock 夹具、探针、脚本、persona 文本）应横切扫一遍：`working_directory`、`propose_action`、
  `office_*`、`create_worktree` 等 0.3.0 已删/改名工具在全仓驱动面的残留。

## 修法
夹具迁移到 0.3.0 的目录变更机制（以 vendor 升级指南为准：cwd 上下文由
`dsh-working-directory-context` 提供、目录变更语义按 `workspace-root/change`；若 0.3.0 无模型可用的
cd 工具，则 cd-drt 步骤断言需改为构造 `workspace-root/change` 事件或经 sessionData 的等价机制）。
同时把本 smoke 补进升级验证清单口径（防再犯）。为什么不是删断言：R1 的 cwd 绕过回归是
BUG-776 的正本守卫，删了等于丢守卫。

## 修复判据
- 报告例：`node checks/smoke/method-library-tool.e2e.ts` exit 0，且 cd-drt 步骤走的是 0.3.0 真实机制（非 mock 特权）；
- 邻接变体：`write-parent-ml` 拦截断言与 `write-local-ml` 放行断言在同一命令内真实执行（红改验证：
  临时破坏 guards cwd 还原时该命令必须变红）；
- 负控：mock-llm 不再出现任何 0.3.0 已删工具名（可由 grep 守卫或夹具内断言）。

## 修复关联
已修进树（`checks/smoke/method-library-tool.e2e.ts` + `tests/fixtures/method-library-tool/driver.ts` + `method-library-mock-llm.ts`）；去向：none。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "checks/smoke/method-library-tool.e2e.ts",
    "tests/fixtures/method-library-tool/driver.ts",
    "tests/fixtures/method-library-tool/method-library-mock-llm.ts"
  ],
  "red": {
    "command": "node checks/smoke/method-library-tool.e2e.ts",
    "exit": 1,
    "output": "Error: method-library-tool-loader-smoke: Lead working_directory cd drt_demo failed"
  },
  "green": {
    "command": "node checks/smoke/method-library-tool.e2e.ts",
    "exit": 0
  },
  "guard": {
    "path": "checks/smoke/method-library-tool.e2e.ts"
  }
}
```

绿证包含 15 项 R1 `cd` 守卫检查（`write-parent-ml` 拦截与 `write-local-ml` 放行），且 smoke 与 driver 同步守卫 mock/请求头不得出现已删工具名 `working_directory`。
