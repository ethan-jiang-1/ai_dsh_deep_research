---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-848：stream-fault.e2e 组合缺 0.3.0 新注入 `deepseekAuth`——adapter 永不注册，全用例 `NO_ADAPTER`，流故障契约车道自升级起恒红

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；smoke 组合补挂 `DeepSeekAuth` 并加 `deepseek-official` provider 注册前置断言；去向：none — 冒烟测试组合对齐 0.3.0；审查：agent — 12 类 `llm-mock-server` 流故障契约全绿）

## 症状
`node --import tsx/esm checks/smoke/stream-fault.e2e.ts` 恒红，首个断言即失败：
`malformed_event 必须被 streamFailureOf 判死：{"dead":false,"code":null,"message":null}`。
表面像「流失败折算失效」，实测根因在更上游：**回合根本没打到 mock LLM**——turn/end 的真实形状是
`reason.kind:'error', error:{ code:'NO_ADAPTER', message:'no adapter registered for provider "deepseek-official"' }}`。
`streamFailureOf` 对 `NO_ADAPTER` 不在闭集 → `dead:false,code:null` —— 断言红。

## 分诊与授权
- 严重级：P1 — nightly/deploy 车道恒红（8 类流故障契约在 0.3.0 基线上零覆盖）；且暴露「缺 deepseekAuth → 静默 NO_ADAPTER」这一迁移手册明示的 P1 破坏面在本仓测试组合里真实发生
- 表面 / 边界：install（真 AgentLoop + 真 llm-mock-server 冒烟） / ② 行为（e2e 真进程）
- DSH 不变量：fail-loud（车道红未见 = 升级验证清单缺项）；registrations are effects（adapter 注册被 pending 吞掉）
- 触及面：none — 测试组合漂移，不涉产品代码（产品 web 组合挂了 deepseekAuth，preset.e2e 全绿旁证）
- 授权：自授权（P1/P2 修理型修复）
- 批：cluster `0.3.0-closed-set-and-composition-rot` — 同批卡：BUG-832、BUG-833、BUG-847（失败码闭集演进 + 0.2.2 组合/工具名残留）

## 复现
复现状态：稳定 — 命令
边界：② 行为 — `node --import tsx/esm checks/smoke/stream-fault.e2e.ts`（exit 1）
最小探针：runtime/explore/2026-12-16-030-sweep/lead/probe-malformed.mts（与 smoke 同 mounting：
`mountAgentLoopTestDependencies` + `LlmDeepSeek{baseURL,retryPolicy}` + `DEEPSEEK_API_KEY` env）→
turn/end `error.code='NO_ADAPTER'`；同探针在 0.2.2 形状下（无 deepseekAuth 注入时代）可注册 adapter。

## 根因（假设 → 已证）
0.3.0 `llm-deepseek-api-key` 的注入从 `['llm']` 变为 `inject = ['llm', 'deepseekAuth']`
（vendor/dsh/packages/llm/llm-deepseek-api-key/src/index.ts:18 已证）；迁移手册 09 §2.2 同条
（「再加 deepseekAuth；没有认证服务时模型调用失败或 provider 不启动」）。smoke 组合既无
`deepseekAuth` 行也无 testkit 认证替身 → 插件 pending → `deepseek-official` adapter 永不注册 →
每次回合 `NO_ADAPTER`。`git grep MALFORMED_RESPONSE -- packages`（vendor 侧 0 命中）旁证
0.2.2 时代错误码面也已演进，但本卡的死因在 adapter 注册之前，与错误码无关。
根因证据：probe turn/end 原文（见复现）+ vendor inject 行 + radar log 两态（plain node / tsx 均红）。
DSH 不变量：fail-loud 被违反——pending 不抛错，症状被折算层误解为「流失败折算失效」。

## 牵出的失败类
- 同机制第 1 次｜处置：待类排查 — 「测试/探针组合缺 0.3.0 新注入服务」
  （deepseekAuth / sessionData / sessionProjections / uiResponsive 等 inject 增项）应横切所有
  自建组合面（checks/smoke、probes、tools/record、tests 进程内装配）扫一遍 inject 满足性。

## 修法
smoke 组合补挂 0.3.0 的认证面：按 vendor testkit 现行做法挂 deepseekAuth（或
llm-deepseek-api-key 在测试组合的官方替身），再复跑 8 类流故障。为什么不是放宽断言：
断言判据（MALFORMED_RESPONSE 判死 + 次回合恢复）本身仍正确，死因在组合。

## 修复判据
- 报告例：`node --import tsx/esm checks/smoke/stream-fault.e2e.ts` exit 0（8 类契约全 PASS）；
- 邻接变体：组合内 adapter 注册可观测（`ctx.llm` 目录含 `deepseek-official`）作为前置断言，
  防止再退化为 NO_ADAPTER 假红；负控 = 拔掉认证挂载时命令必须红。

## 修复关联
已修进树（`checks/smoke/stream-fault.e2e.ts`）；去向：none。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "checks/smoke/stream-fault.e2e.ts"
  ],
  "red": {
    "command": "node --import tsx/esm checks/smoke/stream-fault.e2e.ts",
    "exit": 1,
    "output": "AssertionError: malformed_event 必须被 streamFailureOf 判死：{\"dead\":false,\"code\":null,\"message\":null} (NO_ADAPTER)"
  },
  "green": {
    "command": "node --import tsx/esm checks/smoke/stream-fault.e2e.ts",
    "exit": 0
  },
  "guard": {
    "path": "checks/smoke/stream-fault.e2e.ts"
  }
}
```

前置断言已验证 `ctx.llm.listProviders()` 含 `deepseek-official`，12 类 SSE/HTTP 协议级故障契约全 PASS。
