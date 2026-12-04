---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-619：`method_library_set_default` 在旧默认标题含非规范尾段时保留双默认并落盘，破坏整库保存

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — stripDefaultMarkerFromHeading 剥除非规范旧默认标题后缀并维持单默认不变量，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`foldLibrary` 在折叠方法库时不检查标题的 `wellFormed` 字段，因此像 `## 方法B〔默认偏好〕〔备注〕` 这样在 `〔默认偏好〕` 后带额外非标准括注的条目会被正常折叠为 `isDefault: true`。但 `setDefaultText`（`method-library-write.ts:118`）遇到 `!parsed.wellFormed` 的行会直接跳过，于是在执行 `method_library_set_default(action: "set", name: "方法A")` 时，给 `方法A` 加上了 `〔默认偏好〕`，却没有清除 `方法B` 的 `〔默认偏好〕`；`mutateMethodLibrary` 先把双默认结果写盘，随后 `method-library-tool.ts:196` 回读校验失败并抛错，导致磁盘遗留两个默认方法并锁死整库后续普通保存。

## 分诊与授权
- 严重级：P1 — 单次切换默认操作先写盘双默认后报错，直接污染磁盘 `method-library.md` 并阻断整库普通保存
- 表面 / 边界：`packages/deep-research-pack/src/lib/method-library/method-library-write.ts`（114–127 行）、`packages/deep-research-pack/src/method-library-tool.ts`（185–199 行） / Host 工具与文件持久化边界
- DSH 不变量：读写解析同构 + 写前不变量校验 — 折叠与改写必须使用同一标题识别口径，不得把非法双默认状态先写入磁盘
- 触及面：none — `setDefaultText` 与 `method_library_set_default` 局部缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — `method-library.md` 含 `## 方法B〔默认偏好〕〔备注〕` 与 `## 方法A`，调用 `method_library_set_default` 将默认切到 `方法A`。
边界：`pack lib` + `method-library-tool` 真实写盘边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --input-type=module --import tsx/esm -e '
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { foldLibrary } from "./packages/deep-research-pack/src/lib/method-library/library-fold.ts"
import { apply as applyMethodLibraryTool } from "./packages/deep-research-pack/src/method-library-tool.ts"

const dir = mkdtempSync(join(tmpdir(), "ml-r2-setdef-"))
try {
  const initial = [
    "## 方法B〔默认偏好〕〔备注〕",
    "- 找来源: b1", "- 怎么核实: b2", "- 报告怎么写: b3", "- 不承诺: b4",
    "",
    "## 方法A",
    "- 找来源: a1", "- 怎么核实: a2", "- 报告怎么写: a3", "- 不承诺: a4",
    "",
  ].join("\n")
  writeFileSync(join(dir, "method-library.md"), initial, "utf8")
  const tools = new Map()
  applyMethodLibraryTool({
    sessionProjections: {
      register() {},
      stateOf: () => ({
        methodEditor: true, activeTurn: 1, pending: null,
        claims: [{ operationId: "op-1234567890123456", action: "set-default", name: "方法A", requestId: "req-1", turn: 1, callId: "call-1" }],
      }),
    },
    tools: { register(tool) { tools.set(tool.name, tool) } },
  })
  let msg = null
  try {
    await tools.get("method_library_set_default").execute(
      { action: "set", name: "方法A", operationId: "op-1234567890123456" },
      { callId: "call-1", agent: { session: { header: { agentPreset: "method-editor", cwd: dir } } } },
    )
  } catch (err) { msg = err.message }
  console.log("B-R2-3:", { threw: msg, defaults: foldLibrary(readFileSync(join(dir, "method-library.md"), "utf8")).filter((e) => e.isDefault).map((e) => e.name) })
} finally { rmSync(dir, { recursive: true, force: true }) }
'
```

实测输出：
```
B-R2-3: { threw: '默认操作回读未通过：库默认标记不符合操作结果', defaults: [ '方法B', '方法A' ] }
```

## 根因（假设 → 已证）
已证：`foldLibrary`（`library-fold.ts`）折叠时不要求 `parsed.wellFormed`，但 `setDefaultText`（`method-library-write.ts:118`）遇到 `!parsed.wellFormed` 直接跳过不清除旧默认标记，且写入前未校单默认不变量。

## 牵出的失败类
折叠器宽松接纳而改写器严格跳过（与 `BUG-597` 同属写入前不变量缺失，先把破坏态落盘再回读抛错）。

## 修法

method-library-write.ts 统一剥除 heading 内嵌或尾随旧默认标记后写入新默认，保障库中最多 1 个默认。

## 修复判据

tests/cockpit/lib/method-library/method-library-write.spec.mjs BUG-619 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/method-library-write.ts",
    "tests/cockpit/lib/method-library/method-library-write.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/method-library/method-library-write.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-619 setDefault/clearDefault：旧默认标题含非规范尾段时仍须正确剥除旧默认标记，维持单默认不变量"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/method-library/method-library-write.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/method-library/method-library-write.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
