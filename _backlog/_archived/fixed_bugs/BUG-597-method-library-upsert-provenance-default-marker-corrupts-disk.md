---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-597：`upsertMethodEntry` 用原始标题行 `.includes('〔默认偏好〕')` 判默认，来源说明含该字样时先落盘双默认再报错从而污染整库

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — method-library-write 使用 parseMethodHeading()?.isDefault 严格识别默认段落，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当 `method-library.md` 中已有一个默认方法（如 `## 方法B〔默认偏好〕`），且另一非默认方法的合法来源说明 `（provenance）` 内包含 `〔默认偏好〕` 字样（如 `## 方法A（参考〔默认偏好〕调整）`）时，调用 `method_library_upsert(..., defaultAction: "preserve")` 更新该方法会在磁盘写入双默认偏好（方法A 与 方法B 同时带 `〔默认偏好〕`），随后回读核对抛错 `写入后方法「方法A」回读核对失败`。由于损坏结果已持久化到 `method-library.md`，此后全库任何普通保存（`defaultAction: "preserve"`）都会被拒绝并报错 `库里存在多个默认偏好，拒绝普通保存`。

## 分诊与授权
- 严重级：P1 — 单次工具调用先写盘后校验导致持久性数据损坏，破环单默认不变量并阻断全方法库后续普通保存
- 表面 / 边界：`packages/deep-research-pack/src/lib/method-library/method-library-write.ts`（第 48 行）、`packages/deep-research-pack/src/method-library-tool.ts`（第 111–140 行） / Host 工具与文件系统边界
- DSH 不变量：单默认不变量与写入前校验（不得先落盘非法状态再抛错）
- 触及面：none — pack 方法库序列化与工具实现缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 直接调用 `method_library_upsert` 与 `upsertMethodEntry`。
边界：`pack lib` / `method-library-tool` 真实文件写入边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --input-type=module --import tsx/esm -e '
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createHash } from "node:crypto"
import { foldLibrary } from "./packages/deep-research-pack/src/lib/method-library/library-fold.ts"
import { upsertMethodEntry } from "./packages/deep-research-pack/src/lib/method-library/method-library-write.ts"
import { apply as applyMethodLibraryTool } from "./packages/deep-research-pack/src/method-library-tool.ts"

const dir = mkdtempSync(join(tmpdir(), "ml-bug3-"))
try {
  const initial = [
    "## 方法B〔默认偏好〕",
    "- 找来源: b1", "- 怎么核实: b2", "- 报告怎么写: b3", "- 不承诺: b4",
    "",
    "## 方法A（参考〔默认偏好〕调整）",
    "- 找来源: a1", "- 怎么核实: a2", "- 报告怎么写: a3", "- 不承诺: a4",
    "",
  ].join("\n")
  writeFileSync(join(dir, "method-library.md"), initial, "utf8")
  const entry = [
    "## 方法A（参考〔默认偏好〕调整）",
    "- 找来源: a1-updated", "- 怎么核实: a2", "- 报告怎么写: a3", "- 不承诺: a4",
  ].join("\n")
  const hash = createHash("sha256").update(entry, "utf8").digest("hex")
  const tools = new Map()
  applyMethodLibraryTool({
    sessionProjections: {
      register() {},
      stateOf: () => ({
        methodEditor: true, activeTurn: 1, pending: null,
        claims: [{ operationId: "op-1234567890123456", action: "save", name: "方法A", payloadHash: hash, requestId: "req-1", turn: 1, callId: "call-1" }],
      }),
    },
    tools: { register(tool) { tools.set(tool.name, tool) } },
  })
  try {
    await tools.get("method_library_upsert").execute(
      { entry, operationId: "op-1234567890123456", operationHash: hash, defaultAction: "preserve" },
      { callId: "call-1", agent: { session: { header: { agentPreset: "method-editor", cwd: dir } } } },
    )
  } catch (err) {
    console.log("BUG3 threw:", err.message)
  }
  const afterDisk = readFileSync(join(dir, "method-library.md"), "utf8")
  console.log("BUG3 disk defaults:", foldLibrary(afterDisk).map((e) => ({ name: e.name, isDefault: e.isDefault })))
  try {
    upsertMethodEntry(afterDisk, {
      name: "方法C", provenance: null, isDefault: false, legacyText: null,
      sections: { source: "c1", verify: "c2", report: "c3", limit: "c4" },
    }, { defaultAction: "preserve" })
  } catch (err) {
    console.log("BUG3 subsequent save threw:", err.message)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
'
```

实测输出：
```
BUG3 threw: 写入后方法「方法A」回读核对失败
BUG3 disk defaults: [ { name: '方法B', isDefault: true }, { name: '方法A', isDefault: true } ]
BUG3 subsequent save threw: 库里存在多个默认偏好，拒绝普通保存
```

## 根因（假设 → 已证）
已证：`method-library-write.ts:48` 用原始标题行子串匹配决定保留默认标记：
`const makeDefault = options.defaultAction !== 'set' && target[0]?.line.includes('〔默认偏好〕') === true`
未调用 `parseMethodHeading(target[0].line)?.isDefault`，导致 provenance 括号内的文本误命中；同时 `upsertMethodEntry` 未在返回新文本前重校验单默认不变量，`method_library_upsert` 先写盘再回读检查，把破坏状态直接落盘。

## 牵出的失败类
用原始文本 `.includes()` 代替已有的结构化解析器 `parseMethodHeading()`，且持久化层缺少写前不变量守卫。

## 修法

method-library-write.ts 将 heading.includes("〔默认偏好〕") 改为 parseMethodHeading(raw)?.isDefault === true，阻止来源注释子串造双默认。

## 修复判据

tests/cockpit/lib/method-library/method-library-write.spec.mjs BUG-597 红→绿且单默认校验全通过。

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
    "output": "✖ BUG-597 upsertMethodEntry：来源含〔默认偏好〕子串的普通条目不得被误设为默认产生双默认"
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
