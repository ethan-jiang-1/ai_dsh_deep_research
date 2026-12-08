---
topic: typescript-alignment-with-vendor-dsh
intent: 留存 HEAD b6314689 上全仓实测的 Oxlint 全规则命中账单、JSCPD 克隆行号、Client 与脚本贴线长度表、Client 域违例与 pack/scripts 消费者及测试树耦合全谱原始取证清单
---

# 原始取证附卷：Oxlint、JSCPD、长度悬崖与全仓耦合实测清单

> 用途：供 [ts-01（已结）](../../../_archived/settled_issues/2026-12-07-ts-01-oxlint-domain-graph-and-stop-bleeding.md)、[ts-02（已结）](../../../_archived/settled_issues/2026-12-07-ts-02-tests-vitest-convergence.md)、[ts-03](../../settled_issues/2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md) 在实施期逐条核销打勾。所有输出均来自 `2026-12-07` 对基线 `b6314689` 的只读工具实测。

---

## 1. Oxlint 完整版干跑明细（`packages/deep-research-pack/src` · 188 文件 · 2.85s · 1,232 诊断）

配置口径：完全对齐 `vendor/dsh/.oxlintrc.json`（`categories.correctness: "off"`、`typeAware: true`、`oxlint-tsgolint`、`eslint-plugin-sonarjs`、`@stylistic/eslint-plugin` + `react-hooks`）。

### 1.1 全 30 条命中规则统计表

| 桶 | 规则名 | 命中数 | 处置方式 |
|---|---|---:|---|
| 自动格式 (`--fix`) | `@stylistic(arrow-parens)` | 425 | `oxlint --fix` 独立 `style:` commit |
| 自动格式 (`--fix`) | `@stylistic(indent)` | 309 | `oxlint --fix` 独立 `style:` commit |
| 自动格式 (`--fix`) | `@stylistic(member-delimiter-style)` | 10 | `oxlint --fix` 独立 `style:` commit |
| 自动格式 (`--fix`) | `@stylistic(quotes)` | 4 | `oxlint --fix` 独立 `style:` commit |
| 自动/半自动 | `eslint(prefer-const)` | 5 | 可 `--fix` / 人工确认 |
| 长度控制 | `@stylistic(max-len)`（`code: 140`） | 103 | 人工折行 / 提常量 / 抽子函数 |
| 语义重复 (`sonarjs`) | `sonarjs(duplicates-in-character-class)` | 1 | 人工清理重复字符 |
| 语义重复 (`sonarjs`) | `sonarjs(no-identical-functions)` | 1 | 人工合并复用函数 |
| 类型感知 · 高危 | `typescript(no-deprecated)` | 2 | 替换 `snapshotEvents` 废弃调用 |
| 类型感知 · 高危 | `typescript(no-base-to-string)` | 8 | 显式收敛字符串序列化（防 `[object Object]`） |
| 类型感知 · 高危 | `typescript(no-misused-spread)` | 1 | 替换字符串扩展为 `Array.from` / 明确切片 |
| 类型感知 · 高危 | `typescript(unbound-method)` | 15 | 改箭头包装或 `.bind` 保护 `this` |
| 类型感知 · 边界 | `typescript(use-unknown-in-catch-callback-variable)` | 3 | `catch` 回调显式标 `(err: unknown)` |
| 类型感知 · 安全 | `typescript(no-unsafe-member-access)` | 36 | 补强类型声明/守卫，消除 `any` 穿透 |
| 类型感知 · 安全 | `typescript(no-unsafe-assignment)` | 18 | 同上 |
| 类型感知 · 安全 | `typescript(no-unsafe-argument)` | 15 | 同上 |
| 类型感知 · 安全 | `typescript(no-unsafe-call)` | 6 | 同上 |
| 类型感知 · 安全 | `typescript(no-unsafe-return)` | 5 | 同上 |
| 类型感知 · 安全 | `typescript(no-non-null-assertion)` | 29 | 替换为显式判空或守卫收窄 |
| 类型感知 · 逻辑 | `typescript(no-unnecessary-condition)` | 144 | 清理多余防御分支或核对真实可空类型 |
| 类型感知 · 逻辑 | `typescript(no-confusing-void-expression)` | 29 | 拆分回调返回 `void` |
| 类型感知 · 逻辑 | `typescript(no-unnecessary-type-assertion)` | 27 | 删除多余 `as` 断言 |
| 类型感知 · 逻辑 | `typescript(no-unnecessary-type-conversion)` | 11 | 删除无效 `String()`/`Boolean()` |
| 类型感知 · 逻辑 | `typescript(no-redundant-type-constituents)` | 6 | 化简联合类型冗余成员 |
| 类型感知 · 逻辑 | `typescript(restrict-plus-operands)` | 4 | 显式格式化后拼接 |
| 类型感知 · 逻辑 | `typescript(no-useless-default-assignment)` | 4 | 去掉不生效的默认赋值 |
| 类型感知 · 逻辑 | `typescript(no-unnecessary-boolean-literal-compare)` | 3 | 化简 `=== true` / `=== false` |
| 类型感知 · 逻辑 | `typescript(no-unnecessary-type-parameters)` | 3 | 删除单次使用冗余泛型参数 |
| 类型感知 · 异步/异常 | `typescript(require-await)` | 3 | 去掉无 `await` 的 `async` 或显式 `Promise.resolve` |
| 类型感知 · 异步/异常 | `typescript(only-throw-error)` | 2 | 改抛 `Error` 实例 |

> **零违规确认**：`no-floating-promises`、`no-misused-promises`、`no-explicit-any`、`switch-exhaustiveness-check`、`await-thenable`、`react-hooks/rules-of-hooks`、`react-hooks/exhaustive-deps`、`no-var`、`no-shadow` 在本仓 `pack/src` 实测均为 **0**。

### 1.2 高危告警精确文件与行号清单（供卡 1 直接销账）

- `sonarjs(no-identical-functions)`：`src/client/research-final/CitationHoverLayer.tsx:177`（与 167 行相同）
- `sonarjs(duplicates-in-character-class)`：`src/lib/method-library/method-of-question.ts:69`
- `typescript(no-deprecated)`：`src/index.ts:429`、`src/index.ts:474`（调用已废弃 `snapshotEvents`）
- `typescript(no-misused-spread)`：`src/session-title-fallback.ts:202`
- `typescript(no-base-to-string)`（8 处）：`src/client/coach-sessions.ts:161`、`src/client/lead-prompt.ts:23`、`src/lib/workspace/research-defaults.ts:165,194,198,235,252,358`
- `typescript(unbound-method)`（15 处）：`src/client/DirectoryBrowseDialog.tsx:26(×3),86,92`、`src/client/defaults/store.ts:323`、`src/client/dsh-seam.ts:79,81`、`src/client/session-start-ownership.ts:35,71`、`src/fetch-fallback/orchestrate.ts:72(×2)`、`src/method-library-tool.ts:22(×2)`、`src/content/index.ts:94`
- `typescript(use-unknown-in-catch-callback-variable)`（3 处）：`src/client/MethodLibraryView.tsx:342`、`src/client/ResearchHubPanel.tsx:231`、`src/index.ts:444`
- `typescript(no-unsafe-call)` / `no-unsafe-return`（11 处）：`src/client/cross-panel-state.ts:63`、`src/lib/events/team-members.ts:47(×2),48(×2)`、`src/lib/plan/plan-graph.ts:226`、`src/client/dsh-seam.ts:139`、`src/client/StartCard.tsx:187,188,191`、`src/content/index.ts:141`
- `typescript(only-throw-error)`（2 处）：`src/client/session-stream-store.ts:273,279`
- `typescript(require-await)`（3 处）：`src/client/research-commands.ts:248`、`src/client/session-stream-store.ts:285,289`
- `typescript(no-unnecessary-type-parameters)`（3 处）：`src/client/startup.ts:78`、`src/client/research-commands.ts:155`、`src/host/dsh-seam.ts:38`

---

## 2. JSCPD 代码克隆实测清单（`minTokens: 60`, `minLines: 6`, `mode: "mild"`）

### 2.1 产品包 `packages/deep-research-pack/src`（`183` 文件 · `37,642L` · `38ms` · `15` 处克隆 · `133L / 0.35%`）

| # | 格式 | 体量 | 位置 A | 位置 B |
|---|---|---|---|---|
| 1 | `tsx` | 7L / 65tok | `client/ResearchFinalTab.tsx:275-281` | `client/ResearchFinalTab.tsx:292-298` |
| 2 | `tsx` | 8L / 65tok | `client/SidebarRowMenu.tsx:162-169` | `client/SidebarRowMenu.tsx:227-236` |
| 3 | `tsx` | 11L / 68tok | `client/SidebarRowMenu.tsx:227-237` | `client/SidebarRowMenu.tsx:277-287` |
| 4 | `tsx` | 11L / 65tok | `client/research-final/BriefView.tsx:210-220` | `client/research-final/BriefView.tsx:319-329` |
| 5 | `tsx` | 10L / 80tok | `client/research-hub/LensesView.tsx:31-40` | `client/research-hub/RunsView.tsx:118-127` |
| 6 | `ts` | 7L / 89tok | `defaults/command.ts:167-173` | `defaults/command.ts:190-196` |
| 7 | `ts` | 11L / 89tok | `lib/events/activity-fold.ts:61-71` | `lib/events/member-activity.ts:75-83` |
| 8 | `ts` | 10L / 110tok | `lib/events/hitl-fold.ts:57-66` | `lib/events/research-projection.ts:109-118` |
| 9 | `ts` | 9L / 113tok | `lib/events/research-projection.ts:70-78` | `lib/run/bundle-bind.ts:37-45` |
| 10 | `ts` | 7L / 95tok | `lib/method-library/method-library-commands.ts:112-118` | `lib/method-library/method-library-commands.ts:120-126` |
| 11 | `ts` | 12L / 79tok | `lib/method-library/method-library-commands.ts:161-172` | `lib/method-library/method-library-events.ts:53-64` |
| 12 | `ts` | 7L / 70tok | `lib/plan/plan-index.ts:255-261` | `lib/run/run-version.ts:111-118` |
| 13 | `ts` | 22L / 179tok | `lib/run/claims-verdicts.ts:69-90` | `lib/run/protocol-fold.ts:54-75` |
| 14 | `ts` | 9L / 68tok | `lib/run/final-target.ts:221-229` | `lib/run/final-target.ts:257-265` |
| 15 | `ts` | 7L / 62tok | `lib/run/final-target.ts:265-271` | `lib/run/final-target.ts:322-328` |

### 2.2 其他目录 JSCPD 汇总

- `packages/deep-research-pack/scripts/`：**`0` 克隆**（39ms）。
- `checks/` + `tools/` + `probes/`（仅 JS 格式 `247` 文件 / `46,266L`）：**`39` 处克隆**（`361L, 0.78%`；注意 `.jscpd.json` 必须设 `"format": ["typescript", "tsx"]` 或仅扫代码格式，避免误扫生成物 `research.overlay.yml` 的 11 处 YAML 结构重复）。

---

## 3. 行数悬崖病理清单（废除 500L/550L 硬红线的直接证据）

### 3.1 `src/client/` 15 个紧贴 `500L` 悬崖（460–499L）的文件

| 行数 | 文件 | 病理说明 |
|---:|---|---|
| 499L | `src/client/MethodLibraryView.tsx` | 紧贴 500L 压行 |
| 499L | `src/client/locales/zh.ts` | 纯静态字典被逼拆至 `zh-cockpit.ts` / `zh-v55.ts` |
| 498L | `src/client/index.ts` | 贴线 |
| 497L | `src/client/locales/en.ts` | 字典拆半 |
| 495L | `src/client/locales/zh-cockpit.ts` | 字典拆半（又被迫拆出 `zh-v55.ts` 60L） |
| 494L | `src/client/ResearchFinalTab.tsx` | 贴线 |
| 494L | `src/client/ResearchGraphTab.tsx` | 贴线 |
| 493L | `src/client/locales/en-cockpit.ts` | 字典拆半（又拆出 `en-v55.ts` 60L） |
| 491L | `src/client/ResearchStatusTab.tsx` | 贴线 |
| 490L | `src/client/ResearchSidebarShell.tsx` | 贴线 |
| 486L | `src/client/ResearchSidebarBrowser.tsx` | 贴线 |
| 486L | `src/client/method-library/views.tsx` | 贴线 |
| 481L | `src/client/method-library/useOperationQueue.ts` | 贴线 |
| 465L | `src/client/research-final/BriefView.tsx` | 近悬崖 |
| 460L | `src/client/research-status/useStatusFeed.ts` | 近悬崖 |

### 3.2 `checks/` / `tools/` / `probes/` 19 个 >=480L 脚本（CAP=550L）

- 超 550L 已登记例外（3 个）：`checks/lib/harness/gates-cases.ts`（1,320L）、`tools/channel/run-driver.ts`（697L）、`checks/smoke/snapshot-replay.entry.ts`（632L）。
- **精确顶格 `550L`（3 个）**：`checks/lib/gates/protocol-audit-core.ts`、`checks/lib/shared/node-gate-session-gates.ts`、`tools/channel/hitl-answer.ts`。
- **480–549L（13 个）**：`verdict-audit-core.mjs`（547L）、`client-load.entry.mjs`（542L）、`evidence-audit-core.mjs`（541L）、`run-trajectory-core.mjs`（538L）、`b-pack.mjs`（535L）、`live-incident-core.mjs`（533L）、`client-load-audit.support.mjs`（532L）、`cdp-probe.mjs`（523L）、`channel-start.e2e.mjs`（511L）、`a-docs.mjs`（510L）、`run-dashboard-core.mjs`（504L）、`protocol-core.mjs`（504L）、`f-repo.mjs`（495L）等。

---

## 4. `src/client/` 域违例与包内脚本消费者清单

### 4.1 `verify-client-domain-graph` 实测 `72` 处违例（`8` 跨兄弟域 + `64` 顶层→子目录）

- **8 处跨兄弟域直接引用**：
  1. `research-final/CitationHoverLayer.tsx` -> `../locales/zh-cockpit.ts`
  2. `research-final/StudioInspectorPane.tsx` -> `../locales/zh-cockpit.ts`
  3. `research-hub/LensesView.tsx` -> `../locales/zh-cockpit.ts`
  4. `research-status/QualityRadar.tsx` -> `../locales/zh-cockpit.ts`
  5. `research-status/InheritedBaselineCard.tsx` -> `../defaults/labels.ts`
  6. `research-status/InheritedBaselineCard.tsx` -> `../defaults/store.ts`
  7. `research-status/ProtocolCard.tsx` -> `../defaults/labels.ts`
  8. `research-status/types.ts` -> `../defaults/store.ts`
- **13 个顶层非装配文件导入子目录（合计 64 处）**：
  `MethodLibraryView.tsx`（10 → `method-library/`）、`ResearchEvidenceTab.tsx`（2 → `locales/`, `research-final/`）、`ResearchFinalTab.tsx`（12 → `research-final/`）、`ResearchGraphTab.tsx`（11 → `research-final/`, `research-graph/`）、`ResearchHubPanel.tsx`（6 → `method-library/`, `defaults/`, `research-hub/`）、`ResearchStatusTab.tsx`（12 → `research-status/`, `research-final/`）、`StartCard.tsx`（1 → `research-final/`）、`locales.ts`（3 → `locales/`）、`preset-surface.ts`（2 → `locales/`）、`research-commands.ts`（2 → `defaults/`, `locales/`）、`rightbar-nav.ts`（1 → `research-status/`）、`session-follow.ts`（1 → `research-status/`）、`session-stream-store.ts`（1 → `research-status/`）。

### 4.2 `packages/deep-research-pack/scripts/` 全部 11 处跨仓消费者

- 门禁/运行时（裸 `node` 消费 `version-range.mjs` 或检验 `doctor.mjs`）：`checks/verify/gates/b-pack.ts`、`checks/lib/harness/clean-room-policy.ts`、`checks/verify/gates/a-docs.ts`、`checks/smoke/release.entry.ts`、`tests/checks/harness/change-scope-route.test.mjs`。
- 测试（6 份）：`tests/pack/scripts/{credentials-status,doctor-core,dsh-home,install-anchor,presets,version-range}.spec.mjs`。

### 4.3 `tests/` 与维护脚本全仓耦合索引

- **`tests/` 耦合点**：`57` 份文件引用 `.spec.mjs`、`64` 份引用 `.test.mjs`、`62` 份引用 `.e2e.mjs`/`.entry.mjs`、`12` 份含 `--test` 命令行、`4` 份引用 `css-module-helpers`、`5` 份引用 `checkjs-baseline`。
- **`tests/` API 使用结构**：`353/353` 使用 `node:assert/strict`；`17` 处 `t.after`、`9` 处 `t.mock`、`10` 处 `mock.{method,fn,timers,module}`、`0` 处 `t.test`、`1` 处 `test.skip/todo`、`2` 处 `node:child_process`、`42` 处 `jsdom`、`2` 处 `@testing-library/react`、`6` 处直接引 `css-module-helpers`。
- **`as unknown` 实测基线**：`packages/deep-research-pack/src/` `42` 处（已在 `type-escape-baseline.json` 中纳入 AST 类型逃逸棘轮管控）、`tests/` `13` 处（`tests/pack/dsh-host-bench-helpers.ts` `7` 处 + `tests/cockpit/dsh-client-bench-helpers.ts` `6` 处）、`tools/` `0` 处。
- **不在 `tsconfig.scripts.json` 覆盖范围内的 `73` 份维护 `.mjs` 分布**：`checks/smoke`（29）、`probes/analyze`（13）、`tools/record`（10）、`probes/behavior`（7）、`tools/test`（4）、`tools/release`（3）、`checks/release`（1）、`checks/test`（1）、`tools/build`（1）、`tools/clean`（1）、`tools/hooks`（1）、`probes/_index.ts`（1）、`probes/browser`（1）。
- **`src-coverage` 当前雷达（`b6314689`）**：`183/187` 文件入面；`mean line = 97.91%`、`mean branch = 88.84%`、`mean funcs = 94.25%`；`<50%` 分支文件 2 个（`src/lib/shared/uuid.ts` 20.83%、`src/client/research-triggers.tsx` 48.78%）；未导入 4 个（`src/client/research-graph/types.ts`、`src/client/research-status/types.ts`、`src/fetch-fallback/config.ts`、`src/fetch-fallback/index.ts`）。
