---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-774：WRITE_TOOLS 与 tools/post-execute 遗漏 apply_patch 致会话绑定、重跑标识（BUG-771）、里程碑与写后自愈全盲

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；P1 修理型自授权 + 去向：implemented — 批 Note [2026-12-13-apply-patch-and-write-guards-closure](../../../notes/implemented/bug-fix/2026-12-13-apply-patch-and-write-guards-closure.md)）

## 症状

DSH `vendor/dsh/packages/fs/tool-fs/src/apply-patch.ts` 明确向模型注入提示 *"Prefer apply_patch over separate edit calls for changes across files or separated regions."*。但深研包多条运行态主链路对 `apply_patch` 完全失明：
1. `packages/deep-research-pack/src/lib/events/journal-wire.ts` 将 `WRITE_TOOLS` 定义为 `new Set(['write', 'edit', 'multiedit'])`（含一个 DSH 已无的 `multiedit`，却漏了 `apply_patch`），且 `primaryPathOfToolArgs` / `extractSlugFromToolArgs` 只读取 `file_path`/`path`/`paths` 等字段，不解析 `apply_patch.input`；
2. 导致纯 `apply_patch` 写 `drt_<slug>/*` 无法在 `bundle-bind.ts` 中强绑定 `writeSlug`；
3. 导致已交付报告在更晚回合被模型用 `apply_patch` 修改 `drt_<slug>/final.md` 或证据卡时，`research-projection.ts` 的 `reopenedAt` 保持 `null`（回归 BUG-771「重跑中」提示）；
4. 导致 `research-turn.ts` 对 `apply_patch` 写入 `protocol.json` / `review.md` 不产生 turn 里程碑卡；
5. 导致 `packages/deep-research-pack/src/guards/index.ts:309` 在 `tools/post-execute` 硬编码 `if (exec.name !== 'write' && exec.name !== 'edit') return downstream`，用 `apply_patch` 写出缺八字段的 `evidence/*.md`、`leads.md`、`findings.md`、`review/claims.json` 或 `final/brief.json` 时完全跳过即时修法提示 `additionalContexts`。

## 分诊与授权

- 严重级：P1 — 运行态主链路（会话归属绑定、交付重跑投影 BUG-771 回归、回合里程碑、证据卡写后即时修法）在模型优先选用 DSH 推荐的 `apply_patch` 时静默失效
- 表面 / 边界：`pack lib` + `host plugin` + `client`（`journal-wire.ts` / `research-projection.ts` / `research-turn.ts` / `guards/index.ts`） / ② 行为（`ToolRuntime` + 纯事件折算）
- DSH 不变量：plugins not loop changes（适配 DSH `tool-fs` 工具契约闭集，不遗漏真实注册工具）
- 触及面：none — 补齐 `apply_patch` 识别不突破现有对外契约
- 授权：自授权（P1 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 直调 `journal-wire` / `research-projection` / `bundle-bind` / `research-turn` 与挂载 `deep-research-guards` 100% 稳定复现。
边界：`pack lib` + `host plugin` — `src/lib/events/journal-wire.ts` 与 `src/guards/index.ts`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-guards.ts
```

实测输出：
```text
WRITE_TOOLS: [ 'write', 'edit', 'multiedit' ]
WRITE_TOOLS.has("apply_patch"): false
primaryPathOfToolArgs(apply_patch): null
extractSlugFromToolArgs(apply_patch): null
sessionBindingOf([apCall]): {"kickoffSeen":false}
proj before ap: { phase: 'drt_demo/final/v1.md', deliveredTurn: 1, reopenedAt: null }
proj after turn2 apply_patch on drt_demo/final.md: { writeSlug: 'demo', reopenedAt: null, sameRef: true }
researchTurn milestones after apply_patch protocol.json: []
post-execute write bad evidence additionalContexts: 1
post-execute apply_patch bad evidence additionalContexts: 0
```

## 根因（假设 → 已证）

`packages/deep-research-pack/src/lib/events/journal-wire.ts:15` 保留了历史遗留的 `['write', 'edit', 'multiedit']`，没有纳入 `apply_patch`，且路径提取仅扫描 `TOOL_PATH_FIELDS` 而未提取 `args.input` 内的 patch 目标路径（一个 `apply_patch` 甚至可同时写多个文件，如既写 `protocol.json` 又写 `review.md`）。同时 `packages/deep-research-pack/src/guards/index.ts:309` 只放行 `'write'` 与 `'edit'` 进入 `inspectWrittenArtifact`，未遍历 `apply_patch` 本次变更的目标文件。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-guards.ts` Charter 2 输出对比了同一动作走 `write` vs `apply_patch` 在 `WRITE_TOOLS`、`sessionBindingOf`、`applyResearchRunEvent`、`researchTurnDefinition` 与 `tools/post-execute` 中的分叉结果。
DSH 不变量：`vendor/dsh/packages/fs/tool-fs/src/apply-patch.ts:21` 已默认提示模型优先用 `apply_patch`，事件折叠与守卫消费方却滞留在旧工具列表上。

## 牵出的失败类

- 同机制第 1 次（与 BUG-773 同属 `apply_patch` 工具面适配缺口）｜处置：类修 — 将 DSH 写文件工具路径提取收口为共享纯函数，覆盖 `write` / `edit` / `apply_patch`（含多文件 patch）。

## 修法

1. 在纯核（不引入 Node fs 依赖，避免污染 client bundle）共享轻量 patch target 提取函数，使 `journal-wire.ts`（`WRITE_TOOLS` 纳入 `'apply_patch'`，并新增返回全量目标路径的 helper 供 `extractSlugFromToolArgs`、`applyResearchRunEvent`、`research-turn.ts` 使用）；
2. 在 `guards/index.ts:309` 的 `tools/post-execute` 中支持 `exec.name === 'apply_patch'`：遍历本次 `Add File` / `Update File` / `Move to` 目标文件逐个读盘并运行 `inspectWrittenArtifact`，合并返回 `additionalContexts`。

## 修复判据

1. 报告例：`apply_patch` 写入 `drt_demo/final.md`（交付后更晚回合）、`drt_demo/protocol.json`、`drt_demo/evidence/e2.md` 均分别触发 `reopenedAt` 置位、`protocol` turn 里程碑、以及 `additionalContexts` 写后修法提示。
2. 邻接变体：单次 `apply_patch` 同时修改 `drt_demo/review.md` 与 `drt_demo/evidence/e3.md` 时同时命中 `review` 里程碑与 `evidence` 修法提示；前导空白缩进的目标行与 `Move to:` 改名目标同样命中。
3. 负控：`apply_patch` 在交付后仅更新 `journal.md` / `run.md` / `delivered.json`（记账写）不触发 `reopenedAt`；`Delete File` 删除不存在/已删文件不误触发 `inspectWrittenArtifact`。

## 修复落地

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/journal-wire.ts",
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "packages/deep-research-pack/src/client/research-status/research-turn.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "checks/lib/shared/node-gate-session-gates.ts",
    "checks/lib/gates/verdict-audit-core.ts",
    "tests/pack/guards/guards-effect.spec.ts",
    "tests/cockpit/lib/events/research-projection.spec.ts",
    "tests/cockpit/client/research-turn.spec.ts",
    "tests/run/gates/bundle-bind.spec.ts",
    "tests/run/gates/verdict-audit.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json",
    "notes/implemented/bug-fix/2026-12-13-apply-patch-and-write-guards-closure.md"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/cockpit/client/research-turn.spec.ts tests/run/gates/bundle-bind.spec.ts tests/run/gates/verdict-audit.spec.ts",
    "exit": 1,
    "output": "research-turn=[] ; bundle-bind boundBy='read'; research-projection initPatch.slug=null; verdict-audit=false; post-execute additionalContexts=[]"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/cockpit/client/research-turn.spec.ts tests/run/gates/bundle-bind.spec.ts tests/run/gates/verdict-audit.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
