---
status: 已修
severity: P1
opened: 2026-12-20
source: contract
---

# BUG-876：`verdict-audit` 跨 run Critic 会话重放 + `stripCitations` 漏全角冒号/`[Source:]` + `parseSessionFacts` 漏 `agent-preset/selected`

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；stripCitations 中英全角、selected preset、parentSession 写绑 slug 归属；去向：none — 机械修复；审查：通过 — agent 自审，verdict-audit 两 spec 54 passed）

## 抓法
读 `checks/run-gates/verdict-audit.ts` 的会话查找与 `checks/lib/gates/verdict-audit-core.ts` 的 `stripCitations` / `parseSessionFacts`；用临时 node 脚本喂全角冒号 / `[Source:]` 字符串并调 `stripCitations`，并构造带 `agent-preset/selected` 的日志调 `parseSessionFacts`。

## 症状
- `verdict-audit` 在全局 `$DSH_HOME/sessions` 按 sessionId 查找，仅验 `nonEmptyString(facts.parentSession)`，不核对 parentSession 属于本 bundle 的 Lead 会话 → 可重放旧 run 的 Critic 会话。
- `stripCitations` 只剥 ASCII `[来源:...]`：全角 `[来源：evidence/e1.md]`、`[Source: evidence/e1.md]` 原样残留 → 合法终稿误红。
- `parseSessionFacts` 只读会话头 `agentPreset`，不读 `agent-preset/selected` → `preset: null`。

## 分诊与授权
- 严重级：P1 — 裁决可跨 run 重放；合法中英文引用被误红；身份判定失真。
- 表面 / 边界：run gates（`checks/run-gates/verdict-audit.ts` + `checks/lib/gates/verdict-audit-core.ts`） / ② 行为
- DSH 不变量：verify the world — 会话归属必须精确；解析必须全语种同判
- 触及面：门禁与验收合同
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`stripCitations` / `parseSessionFacts`）

```text
15_STRIP_FULLWIDTH: "AI grew 20% [来源：evidence/e1.md] in 2025"
15_STRIP_EN: "AI grew 20% [Source: evidence/e1.md] in 2025"
C8_15_SESS_FACTS: {"preset":null,"depth":null,"parentSession":null,"assistantTexts":[],"toolNames":["write"]}
```

## 根因（假设 → 已证）
会话归属只验非空 parentSession；`stripCitations` 的 regex 只覆盖 ASCII 一种；`parseSessionFacts` 不消费运行期 preset 事件。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「跨 run 引用靠非空父会话即可；引用剥离只写一种语言」。

## 修法
会话归属校验（parentSession 链 / 会话 cwd / slug）；`stripCitations` 统一引用语法（全角 / 英文）；`parseSessionFacts` 消费 `agent-preset/selected`。

## 修复判据
跨 run 重放红；全角 / 英文引用被正确剥离（claim 匹配）；preset 读对。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`verdict-audit.spec.ts` / `verdict-audit-fixture.spec.ts` 54 passed）

```json fix-evidence
{
  "changes": ["checks/lib/gates/verdict-audit-core.ts", "checks/run-gates/verdict-audit.ts", "tests/run/gates/verdict-audit.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/run/gates/verdict-audit.spec.ts tests/run/gates/verdict-audit-fixture.spec.ts -t BUG-876", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/run/gates/verdict-audit.spec.ts tests/run/gates/verdict-audit-fixture.spec.ts -t BUG-876", "exit": 0 },
  "guard": { "path": "tests/run/gates/verdict-audit.spec.ts" }
}
```
