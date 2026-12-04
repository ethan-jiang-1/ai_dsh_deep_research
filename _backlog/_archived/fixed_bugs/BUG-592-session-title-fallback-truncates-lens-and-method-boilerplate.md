---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-592：`deriveFallbackSessionTitle` 未剥离 `/lens`、`/method` 模板前缀，截断后会话标题全成样板废话

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — cleanMessageTextForTitle 迭代剥离 /lens、/method 及 Hub 起题卡片模板样板前缀，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当用户通过 `/lens` 或 `/method` 命令（以及 Research Hub「用此透镜起草」）向输入框填入 `[Research Lens] Please prioritize the "Adversarial (adversarial)" lens for sourcing, verification, and framing: <问题>`、`【研究视角】本次研究请优先应用「对抗（adversarial）」透镜的检索、核实与框架要求：<问题>` 或 `[Research Method] ...: <问题>` 发起会话，一旦触发冷/热会话标题兜底 `deriveFallbackSessionTitle`，它直接在模板开头第 24 字截断，生成 `"[Research Lens] Please prioritize the \"…"` / `"【研究视角】本次研究请优先应用「对抗（adversarial）」透镜的检索、核…"`，完全丢失用户的真实研究问题。

## 分诊与授权
- 严重级：P2（凡是用新斜杠命令或 Hub 透镜起草的研究会话，左侧栏退化标题全长一个样，无法区分会话主题）
- 表面 / 边界：`packages/deep-research-pack/src/session-title-fallback.ts`（`deriveFallbackSessionTitle`）
- DSH 不变量：兜底会话标题应保留人类可辨识的问题关键词，剥除系统预设前置说明框（如 `[Research Lens]...:` / `【研究视角】...：` / `[Research Method]...:`）
- 触及面：`session-title-fallback.ts`
- 授权：待定（在提炼首条用户消息前先剥离已知模板前缀）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch6.mjs` + inline probe。

实测输出：
- 英文 `/lens` 提示：`"titleFromLensPrefix": "[Research Lens] Please prioritize the \"…"`
- 中文 `/lens` 提示：`"titleZhLens": "【研究视角】本次研究请优先应用「对抗（adversarial）」透镜的检索、核…"`
- 英文 `/method` 提示：`"titleEnMethod": "[Research Method] Please run this resea…"`

## 根因（假设 → 已证）
已证：`session-title-fallback.ts` 从第一条 `user/message` 直接压平取前 24 字符，未先剥除 `research-commands` 与 Hub 注入的 `[Research Lens]`/`【研究视角】`/`[Research Method]`/`【研究方法】` 前缀句。

## 牵出的失败类
客户端草稿注入了长指令模板，而服务端兜底标题提炼器却按纯自然语言首句在固定长度截断。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/session-title-fallback.ts",
    "tests/pack/contract/session-title-fallback.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/pack/contract/session-title-fallback.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-592：含 /lens /method 与模板样板的指令经截断后直接当会话标题"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/pack/contract/session-title-fallback.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/session-title-fallback.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
