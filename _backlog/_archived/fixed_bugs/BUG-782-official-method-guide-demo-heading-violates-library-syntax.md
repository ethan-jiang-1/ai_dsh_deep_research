---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-782：官方方法示范投研尽调（示范）含全角括号，被 foldLibrary 误拆 provenance 且被写库校验 ML_INVALID_NAME 拒绝

> 严重级别：P1｜发现：2026-12-13｜状态：已修

## 症状

最近落地的 Goal B 文档 `packages/deep-research-pack/presets/lead/skills/research-brief/references/method-library-guide.md` 第 30 行给出的官方「领域示范：一条厚条目长什么样」Markdown 示例（同源常量在 `src/lib/shared/config-tables.ts:97` `DEMO_ENTRY.name = '投研尽调（示范）'`）写作：
```markdown
## 投研尽调（示范）（2026-10-18，源自外部核实）
```
该示范标题自身**违反**仓库 `library-fold.ts` 标题文法：
1. `parseMethodHeading` 将首个 `（示范）` 识别为 provenance，把真正的 `（2026-10-18，源自外部核实）` 判为第二个非法括号段，返回 `{ name: "投研尽调", provenance: "示范", wellFormed: false }`；
2. 用户或 Lead 若按这份官方 guide 的示范名直接调用 `lead_method_library_save({ name: "投研尽调（示范）", ... })`（或在方法库 UI 以它为名建条目），会被 `methodNameIssue` 当场拒收：
   `Error: [ML_INVALID_NAME] 名称不能包含全角括号「（）」、半角括号「()」或「〔〕」——它们是来源注记/默认标记的语法`。

## 分诊与授权

- 严重级：P1 — 随 Goal B 下发给 Lead 的官方 `method-library-guide.md` 权威示例与系统自身 codec 互相冲突，照抄示例名写盘即失败，人工抄进 `method-library.md` 还会变成 `wellFormed: false` 坏条目（UI 禁用编辑与设默认）
- 表面 / 边界：`preset` + `pack lib`（`presets/lead/skills/research-brief/references/method-library-guide.md` + `src/lib/shared/config-tables.ts`） / ② 行为（`library-fold` + `lead_method_library_save`）
- DSH 不变量：single source of truth（给模型与用户的示例 Markdown 必须能通过本仓库唯一 codec 的合规校验）
- 触及面：pack 公共行为 / UI 文案 — `DEMO_ENTRY.name` 也同时服务 UI「领域示范」显示与一致性测试，修改需同步对钉
- 授权：等人拍板（用户 2026-12-13 放行）
- 批：none

## 复现

复现状态：稳定 — `parseMethodHeading`、`methodNameIssue` 与 `lead_method_library_save` 100% 稳定复现。
边界：`pack lib` + `preset` — `src/lib/method-library/library-fold.ts` 与 `presets/lead/skills/research-brief/references/method-library-guide.md:30`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts
```

实测输出：
```text
parseMethodHeading(guide line 30): {"name":"投研尽调","provenance":"示范","isDefault":false,"wellFormed":false}
methodNameIssue(DEMO_ENTRY.name): 名称不能包含全角括号「（）」、半角括号「()」或「〔〕」——它们是来源注记/默认标记的语法
save DEMO_ENTRY.name isError: true text: Error: [ML_INVALID_NAME] 名称不能包含全角括号「（）」、半角括号「()」或「〔〕」——它们是来源注记/默认标记的语法
```

## 根因（假设 → 已证）

`config-tables.ts:97` 将只读领域示范的展示名定为含全角括号的 `'投研尽调（示范）'`；Goal B 在新增 `references/method-library-guide.md:30` 时直接把该展示名套进仓库库条目标题文法 ``## ${DEMO_ENTRY.name}（2026-10-18，源自外部核实）``，忽视了库条目标题把 `（...）` 保留为 provenance 语法且 `methodNameIssue` 明确禁止名称含任何 `（`/`）`/`(`/`)/`〔`/`〕`（防 BUG-081/180 解析不对称）。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts` Charter 13a 实测第 30 行字面标题 `wellFormed === false` 且无法通过 `lead_method_library_save`。
DSH 不变量：文档/技能里的示范输出必须先过同一写路径校验，否则模型照示例调用工具即失败。

## 牵出的失败类

- 同机制第 1 次｜处置：实例修（同时可给 `presets/` / `references/` 中所有 `method-library` `##` 示例加结构单测过 `parseMethodHeading().wellFormed === true`）

## 修法

将 `method-library-guide.md:30` 示例标题改为符合库条目文法的名称（例如 `## 投研尽调示范（2026-10-18，源自外部核实；仅作体例示范）` 或用连字符/Tag `投研尽调-示范`），并审视 `DEMO_ENTRY.name` / UI 标签是否统一成无括号名（如 UI 侧加「示范」Tag 而非把 `（示范）` 放进名称本身），再给技能参考里的示例 Markdown 标题挂上 `parseMethodHeading` `wellFormed` 单测防止再漂移。

## 修复判据

1. 报告例：`method-library-guide.md` 中演示的 `## ...` 库条目经 `parseMethodHeading` 返回 `wellFormed === true`，且去掉 provenance 后用该条目名调用 `lead_method_library_save` / `method_library_upsert` 可成功写盘并回读一致。
2. 邻接变体：对照全仓所有 skill / guide / `coach-prompts` 里出现的 ``## ...（...）`` 示例条目均满足 `wellFormed === true` 与 `methodNameIssue(name) === null`。
3. 负控：`parseMethodHeading` 自身仍严格对真正含双括号的坏输入返回 `wellFormed === false`（绝不放松校验器去迎合坏示例）。

## 修复落地

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/shared/config-tables.ts",
    "packages/deep-research-pack/presets/lead/skills/research-brief/references/method-library-guide.md",
    "packages/deep-research-pack/src/client/locales/zh.ts",
    "packages/deep-research-pack/src/client/locales/en.ts",
    "tests/cockpit/lib/method-library/library-fold.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/method-library/library-fold.spec.ts",
    "exit": 1,
    "output": "AssertionError: DEMO_ENTRY.name '投研尽调（示范）' !== '投研尽调-示范'"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/lib/method-library/library-fold.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/method-library/library-fold.spec.ts"
  }
}
```
