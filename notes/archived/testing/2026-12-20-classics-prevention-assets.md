# Agent Note: classics 批复盘的类级预防资产——judge 负控、ParseGap 差分与装配/终态/接缝矩阵

Status: implemented
Archived: 2026-12-30

## Problem

2026-12-20 第一轮 classics 探索批（BUG-856–888）约 28 分钟找到 33 个 P0/P1（11 P0 + 22 P1），而当时既有 397 个测试文件、3,000+ 测试与 `verify` 全绿；33 张卡的来源是 contract 19 / audit 9 / toolchain 5，runtime / e2e / gate 都是 0。随后的修复提交 `161e5008` 新增 85 个 `test(...)`、59 个既有测试文件，但没有新增测试文件或通用 harness——逐 bug 守卫只防复发，不防同一结构换个文件再来。

复盘（[classics-batch-retro](../../../_backlog/_archived/research/classics-batch-retro/README.md)）把重复失败归为：同一条语义两份实现、门禁信自述、状态机只测正常出口、测试替身代替生产装配、身份/作用域 key 少一维、vendor 接缝漂移。就把其中 C1–C5 落成可复用测试资产，把 C7 落成流程规则，避免下一次仍靠临场猎杀。

## Decision

- **C1 Judge 负控语料**：新增 `tests/run/gates/prevention-negative-corpus.spec.ts`。用真实 evaluator 做四族攻击：`parseReadinessDeclaration`/`readinessOfSources`/`reviewVerdictOf` 的 PASS 与 critical/unverified 互斥；`receiptProblems`/`decodeDeliveredReceipt` 的 null sha 与越界占位符；`checkEvidenceThreshold` 的结构化偏差只允许维度正确者降 warning；`stripCitations`/`parseSessionFacts` 的中英全角引用和 `agent-preset/selected` 写绑事实。每条攻击都有正常样本负控。
- **C2 ParseGap 差分**：新增 `tests/run/gates/prevention-parsegap-parity.spec.ts`。HTML 文件名（非 ASCII/大写）在 `htmlViewNamesOf`、`artifactPolicyOf`、`readPolicyOf` 三处同判；Windows 盘符/`..` 在 `finalPathOfWithin` 与 `normalizeGuardPath` 同判；`readRawSessionFallback` 的会话目录直接用 vendor `encodeSegment` 生成。非 canonical 的发现/读取不再各写一套规则。
- **C3 生产装配 wiring**：`tests/cockpit/client/browser-plugin.spec.ts` 新增表驱动用例，从真实 slot bench 的 `slots.entries(...).inject()`（不是组件 props）逐项验证终稿/状态/HeaderPill/收件台/起题卡/活标题的 `follow`、`runSource`、`finalAvailability` 等能力。`ResearchFinalTabInjected.follow` 与 `ResearchInboxCardInjected.finalAvailability` 从 optional 收为 required；漏注入先在 `tsc` 红，再由装配表兜底。
- **C4 异步终态矩阵**：新增 `tests/cockpit/client/session-stream-store-terminal-matrix.spec.ts`。覆盖 abort while waiting、iterator.return while waiting、dispose、upstream throw while waiting、正常帧/正常结束负控；用 `node:events.getEventListeners(signal, 'abort')` 与 `activeCount()` 断言归零。已有点名 watcher 的 clean-end 上限/重试仍由 BUG-888 的 guard 守。
- **C5 vendor 接缝 parity**：新增 `tests/vendor/prevention-seam-parity.vendor.spec.ts`。同版本证书文档直接比较 vendor `parseCredentialsDocument` 与 doctor `credentialStatus`（空/顶层 ignored/version:2 崩启/合法 refs）；同份 `request/header`+`tool/call`+`TOOL_OUTCOME_UNKNOWN` 事件直接比较 vendor `foldUserQuestions` 与 pack `foldHitlPending`。
- **C7 流程**：`.agents/skills/exploratory-verification/SKILL.md` 的 E6 毕业规则增加“同轮 ≥3 条同结构性失败类/复盘已点名盲区 ⇒ 必须在 `_backlog/research/<slug>/` 留 prevention candidate（含 evidence 与 acceptance），并转 issue 或现有测试资产”；`docs/testing.md` §2.10 指向本 Note 与资产。C6（scope/identity 一维一票矩阵）留在复盘候选，不在本卡承诺。

## Alternatives considered

- 不为 33 张卡各造独立 harness / 新 E2E：逐 bug 回归已存在，新增应为共享语料与真实入口差分的类级资产。
- 不把复盘原则再抄进根 `AGENTS.md`：常驻上下文成本每轮都付、且更像 no-op；机械可判的进测试，判断性的进已有技能/合同。
- 不新增纯文档/元数据 L0 门禁，不改 release/tag 语义，不新增慢 E2E。
- 不移动 `vendor/dsh` 或复制 vendor parser：直接 import vendor 的纯函数当 oracle。

## Consequences

- 新文件都是 keyless、毫秒级（浏览器 wiring 表挂在现有 browser-plugin bench，未新开进程）。新增默认面测试 13 个（四个新 spec + browser-plugin 一条）。
- 以后改 HTML 文件发现/读取、Windows 路径、vendor 会话目录编码、slot 注入能力、receipt/readiness/阈值偏差/引用事实，都会从这些共享表红，而不是只在各自 bug 的旧标题下红。
- `follow`/`finalAvailability` 的编译期必填使真实 `apply.ts` 这类按导出接口标注的生产调用不能静默省略；`stubAs<Partial>` 形式的测试组件构造仍可省略，由真实 slot `inject()` 装配表兜底。运行时仍兜底。
- 发版 tag 未动；提交后 `verify` 的 release-version tag 门禁仍只接受升版后的新 HEAD（非本 Note 的文件问题）。

## Verification

- 目标测试：`pnpm exec vitest run tests/run/gates/prevention-negative-corpus.spec.ts tests/run/gates/prevention-parsegap-parity.spec.ts tests/cockpit/client/session-stream-store-terminal-matrix.spec.ts tests/vendor/prevention-seam-parity.vendor.spec.ts tests/cockpit/client/browser-plugin.spec.ts -t prevention` → 5 files, 13 tests passed（browser-plugin 的另 9 条跳过是 `-t` 筛选）。
- `pnpm typecheck:noemit` → 通过（含 required follow/finalAvailability 后的 `apply.ts`）。
- `pnpm test` → **401 files / 3,125 tests passed**（新增 4 文件 + 1 条 browser-plugin 表，共 13 条）；`node checks/verify/verify.ts` → **全绿**（0.4.21 重新导出，`asset-ledger` 401 assets）。
- 旧代码 red 证据：C1–C5 的攻击均来自 2026-12-20 已归档 bug 卡的 `fix-evidence.red`；本轮的新语料只是把这些输入提升为共享资产，未新造“旧代码本就不怕”的假红。

## Related

- [classics 探索批复盘题名页](../../../_backlog/_archived/research/classics-batch-retro/README.md) 与 [复盘正文](../../../_backlog/_archived/research/classics-batch-retro/2026-12-20-classics-batch-retro.md)
- [预防资产 Issue](../../../_backlog/_archived/settled_issues/2026-12-20-prevention-assets-from-classics-batch.md)
- [测试合同](../../../docs/testing.md#quality-prevention-assets)（§2.10）
- [探索性验证技能](../../../.agents/skills/exploratory-verification/SKILL.md)
- 关联 bug 卡：`BUG-862`、`BUG-864`、`BUG-872`、`BUG-875`、`BUG-876`、`BUG-879`、`BUG-882`、`BUG-883`、`BUG-884`、`BUG-885`、`BUG-886`、`BUG-887`、`BUG-888`
