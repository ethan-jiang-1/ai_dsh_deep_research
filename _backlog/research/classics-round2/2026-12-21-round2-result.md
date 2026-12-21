---
topic: 2026-12-21 classics 第二轮探索结果：21 张 P1 的分布、命中面与复用方法
intent: 收口本轮探索：列出 BUG-889–909 的分布、按 charter 的命中、可复用方法与被证伪/空假设面
---

# 第二轮探索结果（BUG-889–909，21 张 P1）

## 结论

- 21 张卡，全部 P1（无 P0）；来源 contract 15 / audit 3 / toolchain 3。
- 命中面集中在上一轮 33 张修复后**剩下的同族相邻形态**：`agent-preset/selected` durable 投影只修了一半、
  Markdown 结构判据未过 mask、quick_factual 判定仍被围栏/模板占位触发、路径/文本归一化各写一份、
  v4 事件形状漂移、client 流 clean-end 只修了两个消费者、finalMissing 只补了几个投影点。
- 可复用方法（详见 charter 计划）：对「上一轮已修」的每一条，问「同一不变量还有哪些消费者没改」；
  对每条新 guard，先找它的**第二份判据**（同源缺失）与**未掩码的输入面**；用 vendor 真函数/真类型做 oracle；
  对真日志跑「形状 parity」；对异步流逐次喂 normal/clean end/error/abort。

## 按 charter 的分布（大致）

| charter | 命中卡 | 备注 |
|---|---|---|
| R2-C1 judge 负控 II | 889, 892 | runType 围栏/模板、结构判据未 mask |
| R2-C2 ParseGap II | 893–899 | path-hygiene / portableBundlePath / secret-scan / hygiene / witness cwd / EOF_NAME / finalPathOfWithin |
| R2-C3 生命周期终态 II | 900, 903, 909 | HITL 迟到答复、seeded fork、follow clean-end |
| R2-C5 vendor seam parity II | 890, 891 | header vs selected durable preset（3 个消费者） |
| R2-C6 事件折叠/投影 II | 900, 903 | 两套折叠器同错 |
| R2-C7 client UI | 906, 907 | finalMissing 只补一半、graph 5s 轮询清空 |
| R2-C9 doctor / settings / release | 904, 905, 908 | doctor 凭据解析、Windows 大小写、SemVer caret |
| R2-C10 PBT / 纯函数 | 908 | caret 边界（其余 PBT 未发现） |
| toolchain / analyze | 901, 902 | eventSummary / run-trajectory 读 v3 字段路径 |

## 空假设 / 未发现（本轮实际查过）

- `parseReadinessDeclaration` 重复键 / BOM / counts 逻辑；run-receipt sha / null 检查；auditCriticalCount 结构；
  acceptanceCheck；planGate；findings-core；provenance（gates-hunter 读后未发现可执行候选）。
- ui-toolchain 的 mask-pbt / locale-parity / locale-keys / locale-dup / defaults-pbt 探针：0 发现
  （locale-params 的 7 条为探针自身对 shorthand object 的误报，已人工核对）。
- 未验证：`watchDelivery` / `useStatusFeed` 以外的流（已含在 BUG-909 的读法清单里，未逐条执行）。

## 证据落点

- PoC：`runtime/classics-round2/{lead,gates-hunter,parsegap-hunter,lifecycle-hunter,ui-toolchain-hunter}/`
  （gitignored；每张卡的「复现」节给了可复跑命令）。
- 每张卡：`_backlog/bugs/BUG-889…909-*.md`（status 排查中，未修）。
- charter 计划：[2026-12-21-charter-plan.md](2026-12-21-charter-plan.md)。

## 修复收口（2026-12-21）

- 用户 2026-12-21 直派全面修复 → 21 张卡全部翻 `已修` 并 `git mv` 归档到 `_backlog/_archived/fixed_bugs/`。
- 20 张为真缺陷修复（含 9 组根因类修：mask、agentPreset durable 投影、ParseGap、HITL/事件、doctor 等）；
  **BUG-907 复核证伪**（5s 轮询不 dispatch plan-loading，无产品代码变更，补 hook 级反证守卫）。
- 每张卡有 `json fix-evidence`（red exit 1 / green exit 0 / guard path）；`tests/fixtures/guard-ledger/ledger.json` 新增 21 条；
  asset-ledger / test index / `_dist` 重建；`node checks/verify/verify.ts` 全绿、`pnpm test` 401 files / 3149 tests 全绿、`pnpm typecheck` 通过。
- 提交：`bc9de375`（21 张修复 + 证据）、`39c15adf`（backlog GC 27 张过期归档，恢复 verify 硬顶全绿）、`15bba51d`（BUG-909 测试类型标注）。
- 修复计划：[2026-12-21-fix-plan.md](2026-12-21-fix-plan.md)。
