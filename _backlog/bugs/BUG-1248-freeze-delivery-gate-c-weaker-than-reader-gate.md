---
status: 排查中
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1248：bundle_freeze_delivery 的「门 C」只跑 validateReadableDocument：可成功冻结 readerGate 必 RED 的读者版（坏链接 / brief evidenceRef 缺失）

> 严重级别：P1｜发现：2026-12-27｜状态：排查中


## 抓法
contract 判据核 + 真实 ToolRuntime 复现（子代理 `audit-research-tools` 用 executeModelToolFixture，本卡引用其输出；尚未在本会话复跑）。
源码对照 `checks/lib/gates/node-gate-reader-gate.ts:158-199`。

## 症状
标准 bundle 的 `final/readable.md` 六节齐全、canonical 指针正确，但把读者版里的 canonical 链接目标从 `v1.md` 改成 `missing.md`（或 brief.json 的 evidenceRef 指向不存在的证据文件）→ `bundle_freeze_delivery` 返回成功
并写出 `final/readable-v1.md`；随后 `readerGate(bundle).status === 'RED'`（链接不可解析 / brief 引用证据不在盘）。
工具自称「按与 present 同口径前置验盘（含门 C）」，实际只调用纯文本的 validateReadableDocument。
readerGate 还查 critical-relapse（175）与 brief evidenceRef（187），全部漏掉。

## 分诊与授权
- 严重级：P1 — 成功返回的冻结门与真门 C 判据不一致 → 写入的交付副本会被下游门 RED（假绿）。
- 表面 / 边界：pack host research-tools / ② 行为（真实 ToolRuntime + readerGate）
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — Lead 窄工具（bundle_freeze_delivery）
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

## 复现
复现状态：稳定（子代理已用 ToolRuntime 复现：把 readable 的 canonical 链接目标改成不存在的 missing.md / brief.evidenceRef 不存在，freeze 成功、readerGate RED）。
最小输入：`final/readable.md` 的 canonical 链接目标 `v1.md` → `missing.md`；其余全合法。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/research-tools.ts:513-520` 只调 `validateReadableDocument(normalizedReadable, …)`；
未调 `readerGate`（`checks/lib/gates/node-gate-reader-gate.ts`）或它的链接/证据引用/复发检查。
根因证据：子代理 ToolRuntime 实测 + 源码对照。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 一个「门 C」只能有一个判据实现；工具调真正的 readerGate。
- 横切：其它调用 `validateReadableDocument` 就自称过门 C 的入口。

## 修法
freeze 在写入前用 `readerGate(bundle)`（可对临时候选目录）判定并拒绝 FAIL；或把 readerGate 的
链接解析/brief ref/relapse 判据抽进 validateReadableDocument 的同一纯核。**不要**只加一条链接 regex。

## 修复判据
坏链接、brief evidenceRef 缺失、critical-relapse → freeze 拒；
全合法 → 成功且 readerGate PASS；
负控（成功冻结后的副本）恰能被 readerGate 判 PASS。
