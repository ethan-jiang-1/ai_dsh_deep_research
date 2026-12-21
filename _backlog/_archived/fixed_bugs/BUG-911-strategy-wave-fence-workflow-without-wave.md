---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-911：strategyOf 的 hasWave 正则不剥围栏——plan 里的示例 `## Wave 执行` + `research-wave` 把 spawn 计划派生为 workflow，并让「workflow 无 Wave 拓扑」判据放行

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `checks/lib/gates/strategy-core.ts:47` 的 `hasWave = /^##\s*Wave 执行/m.test(planText) && /research-wave|.../i.test(planText)`：
两条正则都直接扫原文，未走 `maskMarkdownLines`（同文件 `planIndex` 已剥围栏）。PoC
`runtime/classics-round3/lead/poc-strategy-wave-fence.ts` 用真实 `strategyOf` / `planIndex` / `waveCountOf` 对照。

## 症状

同一份 plan 模板（`- 策略: 通道=spawn；worker=research-worker`）只在正文加了一个围栏示例
```` ```md\n## Wave 执行\n示例：research-wave 的写法\n``` ````：

```text
clean  {"channel":"spawn","waveWorker":null,"waveCount":0,...}
fenced {"channel":"workflow","waveWorker":"research-wave","waveCount":0,...}
```

`planIndex`/`waveCountOf` 都认为没有 Wave 节点（`waveCount: 0`），但 `strategyOf` 已把 channel 改成
`workflow`、worker 改成 `research-wave`。`checks/lib/gates/protocol-audit-core.ts` 的 `checkStrategy` 用
`expected.orchestration.workers.wave === null` 判「声明 workflow 但 plan 无 Wave 拓扑」，于是把 plan 的策略行
改成 `通道=workflow；worker=research-wave` 也能通过（`expectedWorker` 也是 research-wave）。

## 分诊与授权

- 严重级：P1 — 围栏示例可让 `workflow-without-wave` 的判红失效，并让策略投影错误地声明 research-wave worker（gate fail-open）。
- 表面 / 边界：checks/lib/gates（strategy-core / protocol-audit-core） / ② 行为
- DSH 不变量：fail-loud — 结构判据不得被围栏代码示例冒充
- 触及面：门禁与验收合同 — `checks/lib/gates/strategy-core.ts`、`checks/lib/gates/protocol-audit-core.ts`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/lead/poc-strategy-wave-fence.ts`

边界：② 行为（`strategyOf` 直接调用；checkStrategy 路径由源码 47 行 + protocol-audit-core.ts 对账）

```text
clean {"channel":"spawn","waveWorker":null,"waveCount":0,"nodes":0,"topLevel":0}
fenced {"channel":"workflow","waveWorker":"research-wave","waveCount":0,"nodes":0,"topLevel":0}
```

## 根因（假设 → 已证）

已证：`strategy-core.ts:47` 的 `hasWave` 与 `channelOf` 的文本猜测都用未掩码的 `planText`；`planIndex(planText)`
走 `maskMarkdownLines` 后没有 Wave 节点。`checkStrategy`（protocol-audit-core.ts:419-431）把派生的
`workers.wave` 当「是否有真实 Wave 拓扑」的 oracle，故围栏示例同时骗过拓扑判定与 worker 对账。
（`protocol-core.ts:241-245` 的 `headerBlockOf` 也未掩码，属同一失败类的相邻面。）

## 牵出的失败类

- 同机制第 3 次（BUG-892 的 markdown 围栏类）｜处置：类修 — 结构正则统一在 `maskMarkdownLines` 的文本上跑。

## 修法

`hasWave` 改在 `maskMarkdownLines(planText).join('\n')` 上匹配；`headerBlockOf` 同步掩码。`checkStrategy` 的
workflow-without-wave 判据可改为读 `waveCountOf(planIndex(planText)) === 0` 而不是派生 worker 字符串。

## 修复判据

- 只有围栏 `## Wave 执行` + `research-wave` → `strategyOf().orchestration.channel` 仍为 spawn/team，且声明 workflow 的策略行被 checkStrategy 判红。
- 真实 `## Wave 执行` 节 → workflow / research-wave（负控）。
- 现有 strategy-core / protocol-audit 用例不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/run/gates/strategy-core.spec.ts` BUG-911 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/strategy-core.ts",
    "checks/lib/gates/protocol-core.ts",
    "tests/run/gates/strategy-core.spec.ts",
    "tests/run/gates/protocol-core.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/strategy-core.spec.ts -t BUG-911",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/strategy-core.spec.ts -t BUG-911",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/strategy-core.spec.ts"
  }
}
```
