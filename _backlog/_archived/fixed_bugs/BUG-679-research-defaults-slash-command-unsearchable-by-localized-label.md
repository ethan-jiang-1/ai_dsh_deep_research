---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-679：`/` 菜单对 `/research-defaults` 的本地化标题在过滤排序之后才覆写，导致按显示名 `/研究` / `/project` 搜不到该命令

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在对话输入框键入 `/` 时，菜单中清晰显示「研究默认值」（英文显示「Project Research Defaults」）。但如果用户继续输入其显示名称进行搜索过滤——例如中文键入 `/研究` 或 `/默认`、英文键入 `/project`——该命令会**直接从候选项中消失**，只有输入原始英文内部名 `/research-defaults` 才搜得到。

## 分诊与授权
- 严重级：P1 — 中文用户面对显示的「研究默认值」键入 `/研究` 却搜不到该命令，严重割裂 `/` 命令流发现与交互直觉。
- 表面 / 边界：client（`research-commands.ts` × `vendor/dsh` `ui-commands` `service.ts` + `rank-by-name.ts`）/ ② 行为（候选过滤与覆写时机）
- DSH 不变量：plugins not loop changes（命令标签覆写须在 `rankByName` 之前或按规范 `label` 参与匹配）
- 触及面：none — 本地化候选覆写与过滤顺序修复
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码时序必现（`research-commands.ts:100-125` + `vendor/dsh/packages/client/ui-commands/src/client/service.ts:224-250` + `vendor/dsh/packages/client/ui-primitives/src/rank-by-name.ts:70-89`）
边界：② 行为（`commandUi.candidates` 包装器）
1. 聚焦任意会话输入框并输入 `/`：看到 `研究默认值`（zh）或 `Project Research Defaults`（en）；
2. 继续输入 `/研究`、`/默认` 或 `/project`；
3. `CommandUiRuntime.candidates`（`service.ts:249`）在返回前先用 `rankByName(visible, req.query)` 按 Host 命令原始 `name: "research-defaults"` 与未本地化的 `label` 过滤，直接把 `research-defaults` 筛掉；
4. `research-commands.ts:113-118` 的 `localizedDefaultsCandidate` 随后才对 `await baseFn.call(...)` 的结果 `.map(...)` 替换 `label`，此时该行已不在结果数组里。

## 根因（假设 → 已证）
`research-commands.ts:109-120` 仅在 `baseFn` 返回**之后**替换 `row.label` 和 `row.description`，而 `CommandUiRuntime.candidates`（`service.ts:249`）在返回**之前**已经依据 `name` 与原始 `label` 执行了 `rankByName(visible, req.query)`。在 `req.query !== ''` 时，本地化标签根本未参与 `rankByName` 匹配。

根因证据：`research-commands.ts:100-125` + `vendor/dsh/packages/client/ui-commands/src/client/service.ts:224-250` + `vendor/dsh/packages/client/ui-primitives/src/rank-by-name.ts:70-89`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（若在客户端装饰 Host 命令显示名，需保证非空查询下也按本地化 `label` 参与筛选排序，而非先被 `baseFn` 按旧英文名筛掉）

## 修法
在 `localizedDefaultsCandidate` 中，当 `req.query !== ''` 时，先以 `{ ...req, query: '' }` 向 `baseFn` 取全量可见行（或先局部把 `research-defaults` 行补回并替换为本地化 `label`/`description`），然后用与 DSH 一致的 `rankByName`（或直接从 `@deepseek-ai/dsh-client-ui-primitives` 若已导出 / 精确对齐其排名规则，并在 `req.query === ''` 保留原分节结果）过滤排序，使「研究默认值 / Project Research Defaults」及 `research-defaults` 均可命中。

## 修复判据
1. 键入 `/研究`、`/默认`（zh）或 `/project`（en）时，`/` 弹窗候选中必须包含 `research-defaults`（显示「研究默认值」/「Project Research Defaults」）；
2. 键入 `/research-defaults` 与空查询 `/` 分节展示行为完全保持不变；
3. 负控：未先本地化再匹配时，`baseFn` 对 `query = '研究'` 返回 `[]`。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-commands.ts",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-679\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "/研究 与 /project 查询返回 0 条命中，/research-defaults 消失"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-679\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
