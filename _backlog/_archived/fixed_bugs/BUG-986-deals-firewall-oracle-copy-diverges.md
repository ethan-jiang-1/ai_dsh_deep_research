---
status: 已修
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-986：T0 的 deals 写动词防火墙 oracle 是自抄的副本（漏 execute 与紧凑名/前缀规则）——research_execute 会通过 T0，却被真实下游防火墙拦

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/tests/unit/deals-guard-compat.spec.ts:39-52` 的 DEALS_WRITE_VERB_LIST 副本 vs sibling /Users/bowhead/ai_dsh_deals/.../guard-policy.ts:31-46,222-249 的 isWriteVerbToolName。PoC：`runtime/classics-round4/docs-consumer/firewall-divergence.mjs`。

## 症状

真实下游的 WRITE_VERB_LIST 有 execute，且 isWriteVerbToolName 还有紧凑名/前缀剥离规则；自抄副本没有。用真实函数跑：research_execute copiedTestRegex=false realFirewall=true；当前 5 个名字两边都过。

## 分诊与授权

- 严重级：P1 — 验收标准里「5 工具均通过 DEALS_WRITE_VERB_PATTERN」的 oracle 不是下游用的那个函数。将来若加一个 T0 副本允许（现在真防火墙会拦）的工具名，T0 测绿但下游挂。
- 表面 / 边界：mcp/tests / ② 行为
- DSH 不变量：fail-loud — gate 的 oracle 必须是下游同一函数（或机械同源），不能是手抄副本
- 触及面：门禁与验收合同 — `mcp/tests/unit/deals-guard-compat.spec.ts:39-52` 的复写 regex
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/docs-consumer/firewall-divergence.mjs`

```text
research_execute copiedTestRegex= false realFirewall= true
research_inquire realFirewall= false
research_status realFirewall= false
research_answer realFirewall= false
research_report realFirewall= false
research_list realFirewall= false
```

## 根因（假设 → 已证）

已证：T0 spec 里是自写的 DEALS_WRITE_VERB_LIST/PATTERN（deals-guard-compat.spec.ts:39-52），缺下游 WRITE_VERB_LIST 的 execute 与 isWriteVerbToolName 的 compact/read-prefix 规则。下游实现（sibling）里 research_execute 被真函数判 true。

## 牵出的失败类

- 同机制第 1 次（C7 假绿 / 自造 oracle）｜处置：类修 — 引真实导出（或同源生成+source hash 锁），不再手抄。

## 修法

改为 import 下游导出的 isWriteVerbToolName（或在 repo 内以共享包形式钉住源码/哈希）；用它的全 verb 表与本机正则对拍穷举；加 research_execute 负控。

## 修复判据

- 一个含下游写动词（execute）的名字被 T0 拒。
- 现有 5 个名字仍过真实函数。
- 任何清单/规则改动使两 oracle 分歧 → 测试红。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/deals-guard-compat.spec.ts` 的 BUG-986 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/tests/unit/deals-guard-compat.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/deals-guard-compat.spec.ts -t BUG-986",
    "exit": 1,
    "output": "AssertionError: deals 写动词 oracle 漏 execute — false !== true (mcp/tests/unit/deals-guard-compat.spec.ts:755, 1 failed | 15 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/deals-guard-compat.spec.ts -t BUG-986",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/deals-guard-compat.spec.ts"
  }
}
```
