---
status: 已修
severity: P2
opened: 2026-12-25
source: e2e
---

# BUG-1236：live 切 en 后已打开的终稿页签标题仍「终稿」——只有状态页签的 title 是响应式的

> 严重级别：P2｜发现：2026-12-25｜状态：已修（2026-12-25 story-e2e-round1 自授权修复）

## 抓法

Story Charter 第一轮 SC-05（[题名页](../../research/story-e2e-round1/README.md)）：`withExploratorySession({ allowMutableLocale: true })` seed=client-load-home → 打开绑定会话（终稿页签标题 zh「终稿」）→ `settings/update locale=en` → 读 `[role="tab"]` 文本；再开状态页签对照。脚本 `runtime/story-e2e-round1/sc05-title-freeze.ts`。

## 症状

- zh → en 后 `[role="tab"]` = `["终稿","Read","Audit","Claim"]`：终稿页签标题仍是「终稿」，而 en 词典有 `tabFinal: 'Report'`。
- 切 en 之后新建的「研究状态」页签标题 = `Status`（英文，正常）；再切回 zh → 回到「研究状态」。
- 即：**已打开的终稿页签标题冻结在创建时的语言**，状态页签的标题会跟随 locale 变化。

## 分诊与授权

- 严重级：P2 — live 切语言后的局部文案不一致，不阻断操作
- 表面 / 边界：client（驾驶舱页签标题） / 浏览器（真 Chromium）
- DSH 不变量：不适用（界面文案双语）
- 触及面：pack 公共行为（client 页签注册）
- 授权：自授权（P2 修理型修复，2026-12-25 用户「开始修发现的所有BUG」）
- 批：story-e2e-round1 — 同批：none；批 Note：—

## 复现

复现状态：稳定。命令 `node --import tsx/esm runtime/story-e2e-round1/sc05-title-freeze.ts`（需 vendor 构建产物）：

```
[sc05-title] zh tabs (after opening final) ["终稿","读者","审计","核查清单"]
[sc05-title] en tabs (final tab existed before switch) ["终稿","Read","Audit","Claim"]
[sc05-title] en tabs (status created after switch) ["终稿","Status","Progress","Graph"]
[sc05-title] zh tabs after switch back ["终稿","研究状态","进度与覆盖","推理脉络"]
```

## 根因（假设 → 已证）

- 灰盒：vendor `ui-sidebar-right/src/client/tab-registry.ts:388` 在创建页签时把 `title: definition.title(address)` 存成字符串（快照），不会随 locale 重新求值。
- pack 只给状态页签注册了响应式 title slot：`apply.ts` 的 `RESEARCH_TITLE_SLOT` → `RESEARCH_TAB_KEY` → `ResearchStatusTitle`。终稿（`RESEARCH_FINAL_TAB_KEY`）与证据（`RESEARCH_EVIDENCE_TAB_KEY`）没有注册 title slot → 回落到创建时的字符串（证据页签未单独实测，按注册表推断）。
- 证据：en 词典有 `tabFinal: 'Report'`；状态页签 en↔zh 会变，终稿不变。

## 牵出的失败类

- i18n 响应式缺口：`sidebar.right.pane.tab.title` 的 slot 只覆盖状态页签。
- 缺的守卫：live locale 切换后「已打开页签标题」对账（现在只有 en 启动后的静态断言）。

## 修法

- `research-final/ResearchFinalTab.tsx` 新增 `ResearchFinalTitle`、`research-evidence/ResearchEvidenceTab.tsx` 新增 `ResearchEvidenceTitle`；`apply.ts` 的 `RESEARCH_TITLE_SLOT` 注册加 `key: RESEARCH_FINAL_TAB_KEY` / `RESEARCH_EVIDENCE_TAB_KEY`（`locale: 'deepResearchPack'`）→ live locale 切换时 title slot 用 `t()` 重渲染（同 ResearchStatusTitle）。不改 vendor 的 tab.title 快照语义（vendor 只读）。

## 修复判据

- `node_modules/.bin/vitest run --project spec tests/cockpit/client/browser-plugin.spec.ts -t BUG-1236` 绿：title slot keys = status / final / evidence 三键。
- 红：同命令在修复前 `1 failed | 10 skipped (11)`（keys 只有 status）。
- 浏览器：`sc05-title-poll.ts` 复验 → `setLocale(en)` 后 4ms 内 tabs 变 `["Report","Read","Audit","Claim"]`，切回 zh 4ms 内变 `["终稿","读者","审计","核查清单"]`（无需再开其它页签触发重渲染）。
- 负控：删掉 final/evidence title slot 注册 → 用例红（已实测，stash 掉源码后红）。

## 修复关联

none — 机械/局部修复（story-e2e-round1 第二轮）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/research-evidence/ResearchEvidenceTab.tsx",
    "packages/deep-research-pack/src/client/apply.ts",
    "tests/cockpit/client/browser-plugin.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project spec tests/cockpit/client/browser-plugin.spec.ts -t BUG-1236",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 1 failed | 10 skipped (11) — 三个页签都要有 title slot，否则 live 切 locale 标题不跟随"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project spec tests/cockpit/client/browser-plugin.spec.ts -t BUG-1236",
    "exit": 0
  },
  "guard": { "path": "tests/cockpit/client/browser-plugin.spec.ts" }
}
```
