---
status: 已修
severity: P2
opened: 2026-12-25
source: e2e
---

# BUG-1237：cockpit-locale S30 的 Settings 泄漏正则 /Shortcuts/i 误伤通用设置分组「Interaction and shortcuts」→ 恒假红

> 严重级别：P2｜发现：2026-12-25｜状态：已修（2026-12-25 story-e2e-round1 自授权修复）

## 抓法

第二轮补跑门禁候选时跑 `node --import tsx/esm checks/smoke/cockpit-locale.entry.ts`：8/9 PASS，唯一 FAIL 是 `S30 en Settings 仅保留 General + Models 且零 Show coding view / 工程条目`，detail = `/Shortcuts/i`。脚本 `runtime/story-e2e-round1/sc05-settings-leak.ts` 复看 zh 设置弹窗文本（含「交互与快捷键」分组）。

## 症状

`cockpit-locale.entry.ts:325` 的泄漏正则

```
[/Agent presets/i, /Built-in plugins/i, /Shortcuts/i, /Session Log/i, /Open configuration/i, /Show coding view|Developer tools/i]
```

对 en 设置弹窗文本做 `test`；通用设置里有一个**正当**分组「交互与快捷键」，en 词典（`vendor/dsh/packages/client/ui-settings-general/src/client/locales.ts:144`）是 `Interaction and shortcuts` → 命中 `/Shortcuts/i` → 检查恒红。zh 文本是「交互与快捷键」，所以 zh 不命中（仅 en 触发）。

## 分诊与授权

- 严重级：P2 — dev-only 入口的检查假红（不是产品缺陷）；让该入口长期 8/9
- 表面 / 边界：checks（测试判据） / 真 Chromium（en 设置弹窗）
- DSH 不变量：不适用
- 触及面：门禁与验收合同（cockpit-locale 的 S30 检查）
- 授权：自授权（P2 修理型修复，2026-12-25 用户「开始修发现的所有BUG」）
- 批：story-e2e-round1 — 同批：none；批 Note：—

## 复现

- `node --import tsx/esm checks/smoke/cockpit-locale.entry.ts` → `FAIL S30 en Settings 仅保留 General + Models 且零 Show coding view / 工程条目 — /Shortcuts/i`（两次复跑同）。
- `vendor/dsh/packages/client/ui-settings-general/src/client/locales.ts:61` 中文 `'general.group.interaction': '交互与快捷键'`；`:144` 英文 `'Interaction and shortcuts'`。
- 探针 zh 设置弹窗文本（`/tmp/sc05-settings.log`）：`… 交互与快捷键 繁忙时的发送行为 …`。

## 根因（假设 → 已证）

S30 的 leak 正则来自 V5.5 消费级设置收口时点（当时要挡旧「快捷键」设置页 / ui-shortcuts 的入口）。0.3.x 的通用设置里新增了正当的「交互与快捷键」分组，英文 label 含 `shortcuts` → 正则过宽 → 误伤。检查把「分组标题」与「被隐藏的旧页面」混为一谈。

## 牵出的失败类

- 文本正则判「设置面收敛」：用裸词匹配而不是结构（tab / section 的 id 或 testid）→ 文案一改就假红。
- 缺的守卫：S30 的「只有 General + Models」应以 tab/结构断言（或只匹配旧页面标题）为准。

## 修法

- 新增 `checks/lib/harness/settings-leak.ts` 的 `settingsLeakHits(text)` 纯函数：判据收成具名模式表，`Shortcuts` 只认独立标签行 `/^\s*Shortcuts\s*$/m`（不再裸 `/Shortcuts/i`）；其余旧设置页/开发者条目不变。
- `cockpit-locale.entry.ts` 用 `settingsLeakHits(st)` 替换内联正则数组。

## 修复判据

- `node_modules/.bin/vitest run --project checks tests/checks/harness/settings-leak.test.ts` 绿：`Interaction and shortcuts` 不命中，独立 `Shortcuts` 行命中，其余旧条目仍命中。
- 红：把 `Shortcuts` 正则改回 `/Shortcuts/i` → 同命令 `1 failed | 1 passed (2)`。
- 浏览器复验：`cockpit-locale.entry` 修复后 **9/9 PASS**（含 S30 Settings；此前 8/9 的唯一 FAIL 即 `/Shortcuts/i`）。

## 修复关联

none — 机械/局部修复（story-e2e-round1 第二轮）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/settings-leak.ts",
    "checks/smoke/cockpit-locale.entry.ts",
    "tests/checks/harness/settings-leak.test.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project checks tests/checks/harness/settings-leak.test.ts",
    "exit": 1,
    "output": "Tests 1 failed | 1 passed (2) — Interaction and shortcuts 被 /Shortcuts/i 误命中"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project checks tests/checks/harness/settings-leak.test.ts",
    "exit": 0
  },
  "guard": { "path": "tests/checks/harness/settings-leak.test.ts" }
}
```
