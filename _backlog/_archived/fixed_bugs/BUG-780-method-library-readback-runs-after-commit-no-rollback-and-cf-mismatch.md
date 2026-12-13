---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-780：method-library-tool 在解锁落盘后才做回读核对且未剥 provenance 格式字符，报 ML_READBACK_MISMATCH 却已写坏磁盘（含 UTC 日期）

> 严重级别：P1｜发现：2026-12-13｜状态：已修

## 症状

1. 在 `packages/deep-research-pack/src/method-library-tool.ts` 的 `executeUpsertEntry`（第 142-170 行）、`executeSetDefault`（第 192-205 行）与 `executeRemoveEntry`（第 220-231 行）中，写后回读核对全部放在 `mutateMethodLibrary(...)` **外部**执行——此时文件已写入 `method-library.md` 且文件锁已释放；一旦回读核对失败抛出 `[ML_READBACK_MISMATCH]`，工具向模型报告失败（`isError: true`），**实际磁盘已经持久保留写入/修改结果，零回滚**。
2. `buildLeadEntry`（第 274-281 行）对 `provenance` 只做了 `flattenSectionValue` 与去括号，没有剥除 Unicode 格式字符 `\p{Cf}`（如从网页或聊天复制带来的零宽空格 `\u200B`），而 `foldLibrary` 中的 `parseMethodHeading` 会按规范剥除 `\p{Cf}`。因此调用 `lead_method_library_save({ provenance: "2026-12-13\u200B，源自 对话", ... })` 时 `saved.provenance !== parsed.provenance` 必炸 `[ML_READBACK_MISMATCH]`，同时把条目写进了 `method-library.md`！
3. 同处第 274 行使用 `new Date().toISOString().slice(0, 10)` 取默认日期，在东八区 `00:00–07:59` 会生成前一天 UTC 日期（与 DSH `time-context` 本地日历口径不一致）。

## 分诊与授权

- 严重级：P1 — 写工具返回失败报错却已在磁盘留下未回滚写入（分裂真相，且通过 `provenance` 含常见的零宽字符就能稳定触发假失败真落盘）
- 表面 / 边界：`host plugin`（`src/method-library-tool.ts`） / ② 行为（`ToolRuntime` + `method-library-tool` + 磁盘持久化）
- DSH 不变量：fail-loud & single writer atomicity（工具报错 `isError: true` 时磁盘不得留下已提交副作用；与 `parseMethodHeading` 共用规范化单源）
- 触及面：none — 属于工具写事务原子性与规范化口径修复
- 授权：自授权（P1 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 挂载 `method-library-tool`（`mode: 'lead'`）传入含 `\u200B` 的 `provenance` 100% 稳定复现报错同时写盘。
边界：`host plugin` — `packages/deep-research-pack/src/method-library-tool.ts:142-170,274-281`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts
```

实测输出：
```text
zwsp call result isError: true
zwsp call result text: Error: [ML_READBACK_MISMATCH] 写入后方法「幽灵条目」回读核对失败
method-library.md exists after error: true
method-library.md content after [ML_READBACK_MISMATCH]:
## 幽灵条目（2026-12-13​，源自 对话）
- 找来源: 官方源
- 怎么核实: 双源核实
- 报告怎么写: 决策前置
- 不承诺: 不做预测
```

## 根因（假设 → 已证）

1. 回读断言在 `mutateMethodLibrary` 持锁写盘完成并释放锁之后运行（`method-library-tool.ts:149-170`），没有任何写前检验或失败回滚（甚至连先在内存中 `render + foldLibrary` 校验往返一致性都没有）；
2. `buildLeadEntry` 手工清洗 `provenance`（第 275-281 行），漏掉了 `library-fold.ts:53` 已有的 `FORMAT_CHARS`（`\p{Cf}`）剥除规则，造成写入前 `parsed.provenance` 与回读 `saved.provenance` 不对称；
3. 第 274 行用 `.toISOString().slice(0, 10)` 取 UTC 日期而非本地日期。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts` Charter 7 调用 `lead_method_library_save` 后，`isError === true` 且报错 `[ML_READBACK_MISMATCH]`，同时 `method-library.md` 已在盘且含该条目。
DSH 不变量：失败必须干净失败，不得返回错误却持久化脏数据。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 三条写操作（`upsert` / `setDefault` / `remove`）都应先在内存中验证折叠结果一致性（不变量全满足后才写入原子 temp 文件并 rename），若落盘后再读校验仍失败则持锁回滚原文本或报错前绝不覆盖正式文件；`provenance` 归一化复用 `library-fold.ts` 同一剥 `\p{Cf}` 逻辑。

## 修法

1. 在 `mutateMethodLibrary` 回调内（写盘前）先对候选 `nextText` 做 `foldLibrary(nextText)` 往返核对，不满足不变量时直接抛错（完全不碰磁盘）；并在持锁落盘后再读实际文件字节验证，若出现极端落盘不一致则持锁尝试写回 `before` 快照；
2. `buildLeadEntry` 复用 `library-fold.ts` 导出的 `\p{Cf}` 剥除与标题渲染规范，先剥除 `provenance` 的 `\p{Cf}`、括号与 `〔默认偏好〕`；
3. `todayIsoDate` 改为本地日历年-月-日（或复用仓库统一日期 helper）。

## 修复判据

1. 报告例：向 `lead_method_library_save` 传入含 `\u200B` 的 `provenance` 时规范化后正常成功写盘且回读一致；当任何场景真实触发 `[ML_READBACK_MISMATCH]` 或写入校验异常时，磁盘 `method-library.md` 保持修改前原状（不存在也不得新建空/半截文件）。
2. 邻接变体：`provenance` 含 `\uFEFF` / `\u200D` / `\u00AD`、`executeSetDefault` / `executeRemoveEntry` 模拟 `writeLibraryFileAtomic` 前后异常，以及跨午夜（本地 `2026-12-14 00:30+08:00`）时日期取本地日。
3. 负控：正常四字段与合法 `provenance` 在 `lead_method_library_save` 与 `method_library_upsert` 上行为与输出格式不变。

## 修复落地

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/library-fold.ts",
    "packages/deep-research-pack/src/method-library-io.ts",
    "packages/deep-research-pack/src/method-library-tool.ts",
    "tests/checks/shared/local-date-usage.test.ts",
    "tests/pack/contract/method-library-tool-defaults.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/contract/method-library-tool-defaults.spec.ts tests/checks/shared/local-date-usage.test.ts",
    "exit": 1,
    "output": "BUG-416 method-library-tool.ts:274 UTC slice & BUG-780 Cf readback/rollback failure"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/contract/method-library-tool-defaults.spec.ts tests/checks/shared/local-date-usage.test.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/method-library-tool-defaults.spec.ts"
  }
}
```
