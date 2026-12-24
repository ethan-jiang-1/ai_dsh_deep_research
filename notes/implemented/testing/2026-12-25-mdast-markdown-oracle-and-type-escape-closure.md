# Agent Note: Markdown 结构判定改为 mdast 单一 oracle，并闭合类型逃逸与豁免元数据

Status: implemented

## Problem

审计发现手写 `markdown-mask.ts` 在 blockquote 缩进代码上漏遮：`readiness: FAIL` 后紧邻的 `>     readiness: PASS` 会被旧场回退读成 PASS。固定 seed 的 20,000 例生成差分中，旧状态机失配 3,323 例；此前同一前提已连续补过 BUG-1086、BUG-1136、BUG-1137 三次。另有 `as never` 不在类型逃逸棘轮内、552 条重定向与存量类型基线没有 owner/到期/审批、guard-ledger scope 停在第五轮而台账已到 BUG-1196。

## Decision

1. **门禁侧 Markdown 结构判定统一到 mdast**：`packages/deep-research-pack/src/lib/shared/markdown-mask.ts` 改用 `mdast-util-from-markdown` 的 AST 投影；删除手写围栏/容器/制表符状态机。代码块、块级 HTML 注释与行内注释均从 AST 位置生成遮罩；`scanMarkdownFences` / `extractFencedBlocks` 从同一 AST 派生。`mdast-util-from-markdown` 只进 pack 的 devDependencies 并随 host/client bundle 内联，不新增运行时 peer。`pack-deps` 对 built JS 改用跳过注释的词法抽取器，避免第三方 JSDoc 的 `import('mdast')` 被误判为运行时依赖。
2. **加一条真实的差分护栏**：`tests/contracts/markdown-mask-conformance.spec.ts` 增加审计 witness 与固定 seed 的生成式矩阵；旧状态机对 witness 红，mdast 重切后全绿。`citation-linkify` 在没有围栏标记时跳过 mdast，以保留 20k 未闭合括号的线性回归。
3. **类型逃逸棘轮补 `as never`**：`semantic-guardrails` 的 AST 计数把 `as never` 与 `as any` / `as unknown as` / `as { ... }` 同档；旧 `as never` 以 `checks/type-escape-baseline.json` 逐文件冻结，新文件 0 容忍。`src/index.ts` 与 `src/host/dsh-seam.ts` 的事件和 seq 边界改用显式类型与运行时类型守卫，不再用 `as never` 消音。
4. **豁免元数据单列并逐条覆盖**：`checks/waiver-metadata.json` 为 552 条重定向、40 个类型逃逸基线文件、2 个 unknown 强转基线文件逐条指向 policy；policy 含 owner、expiresAt、approvedBy、reason。`tests/checks/repo/waiver-metadata.test.ts` 要求覆盖无缺无多、到期即红，并登记进 change-scope-route 的 owner 边。
5. **台账 scope 不再靠手写轮次**：`tests/fixtures/guard-ledger/ledger.json` 的 scope 更新到 BUG-1196；guard-ledger 测试要求 scope 点名 ledger 最大 BUG 号。
6. **L4 仍不冒充实证**：Critic 40 题仓外 holdout 仍只是设计，本轮未调用真模型、未建立盲集；确定性 parser 与 keyless 安装证据不证明模型裁决质量。

## Alternatives considered

- **只在手写状态机补 blockquote 缩进代码分支**：否决。固定 seed 的生成差分仍有 3,323 例失配，且同一前提已复发三次；这是前提失效，不是缺一个样例。
- **把 mdast 加成运行时 peerDependency**：否决。会让每个宿主 profile 额外提供解析器；本包维持零 runtime dependencies，改为构建期内联。
- **继续用 `as never` 或 `as unknown as` 绕过事件/seq 类型**：否决。`as never` 正是审计发现的漏口；改用真实事件签名和 `SessionSeq` 运行时守卫。
- **逐条改 552 个 redirect JSON 对象**：否决。保留历史账本原貌，另立可枚举、可测试、可到期的 metadata registry；每条 redirect 仍必须被点名。
- **用 prompt/文档禁止旧写法**：否决。门禁可机械判定的部分一律进 AST 棘轮；剩余部分才留判断性说明。

## Consequences

- `lib/client.js` 与 host bundle 因内联 mdast 变大；无围栏快速路径避免一般文档承担解析成本。随包文本的 dev-reference 门禁要求源码注释不得写 `tests/` 路径。
- `type-escape-baseline.json` 现在包含 16 处 `as never`，基线总量上调但只允许下降；新增 `as never` 会在语义门禁中报红。
- 豁免元数据到期日统一为 2027-06-30；到期后 `waiver-metadata.test.ts` 红，迫使清理或续批。
- 旧的 Markdown 结构特例测试仍保留；未来修 CommonMark 语义应升级 parser 或 AST 投影，不新增手写容器分支。
- 真实模型 Critic 评测仍缺，不能把本轮确定性证据外推为 L4 模型质量结论。

## Verification

- `pnpm exec vitest run tests/contracts/markdown-mask-conformance.spec.ts`：witness 与生成式差分通过；`pnpm exec vitest run tests/checks/repo/semantic-guardrails.test.ts`、`tests/checks/repo/waiver-metadata.test.ts`、`tests/checks/test-infra/guard-ledger.test.ts`、`tests/checks/repo/pack-deps.test.ts` 通过。
- `pnpm typecheck` 通过；`pnpm lint` 通过；`pnpm lint:type-aware` 仅余预存 40 条（改动文件 0 条）。`DR_TEST_NICE=0 pnpm test` 全量 423 files / 3,573 tests 通过（高负载下 nice 10 会使部分计时/PBT 用例超时，显式关闭让路复跑）。
- `node checks/verify/verify.ts` 全绿；`node checks/smoke/pack.e2e.ts` 真实 tarball 通过；`node checks/smoke/preset.e2e.ts` 真挂载通过；`node checks/smoke/release.entry.ts --install-only` 干净 profile 安装通过；`node checks/smoke/mutation.e2e.ts` 40/40 mutants killed。
- 20,000 例固定 seed 差分：旧手写状态机 3,323 失配；mdast 投影 0 失配。

## Related

- [markdown-mask.ts](../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts) · [mdast 一致性测试](../../../tests/contracts/markdown-mask-conformance.spec.ts) · [类型逃逸基线](../../../checks/type-escape-baseline.json) · [豁免元数据](../../../checks/waiver-metadata.json) · [L4 评测设计](../../../_backlog/_archived/research/agentic-bug-prevention/2026-12-23-critic-eval-design.md)
