---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-722：`/research-defaults` 在配置含未知字段写锁下点击任意选项直接抛出原始英文协议错并锁死弹窗

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 新增 `formatDefaultsCommandError` 与 `action:open-config` 恢复引导，未知字段写锁/不可读态下提供直达工作台面板选项并翻译全部错误。

## 症状

当工作区存在 `research-defaults.json` 含未知字段（例如 `{"rogueKey":"unknown"}`）而触发写锁时，主输入框旁的 `DefaultsButton` 虽然显示「研究默认：需检查（invalid）」，但用户如果在 Composer 输入 `/research-defaults`：
1. 弹窗依然像正常态一样列出全部 15 个深度/输出/信源修改项（全量点击必失败），且没有任何「打开默认配置面板检查并修正」的引导项；
2. 点击任意选项后，`onSelect` 向用户界面直接抛出未经翻译的 Host 原始协议串 `error unknown-keys rogueKey=unknown`，在控制台打出 `[ui-commands] popupSelect onSelect failed` error 并将失败弹窗锁死在原页（除非按 `reset:clear`）。

## 分诊与授权

- 严重级：P1 — 与 `DefaultsButton`/`DefaultsPanel`（BUG-709 / BUG-568）明确告知「请修正或清除」脱节，`/research-defaults` 暴露裸英文 wire 错并污染控制台 `console.error`
- 表面 / 边界：`packages/deep-research-pack/src/client/research-commands.ts`、`locales/{zh,en}-cockpit.ts` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：honest UI controls（锁写态下只提供可执行恢复路径，不向非技术用户暴露原始协议错误串）
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — Tour 2E `E3_SLASH_DEFAULTS_ON_UNKNOWN_KEY` & `TRIPWIRE_TOUR2E` 在真实 Chromium 实测复现
边界：② 客户端单测 + ④ 真实 Chromium

1. 在工作区写入 `research-defaults.json` 为 `{"rogueKey":"unknown"}`；
2. 在 Composer 输入 `/research-defaults` 并按下回车打开弹窗：弹窗列出了「快答档」「标准档」等写选项；
3. 选择任意档位（如「深度档」）；
4. 实测弹窗不关闭，界面警报框裸露 `"error unknown-keys rogueKey=unknown"`，控制台报错 `[ui-commands] popupSelect onSelect failed for /research-defaults: Error: error unknown-keys rogueKey=unknown`。

## 根因（已证）

- `packages/deep-research-pack/src/client/research-commands.ts:164-168` 调用 `buildDefaultsOptions(t, snap.phase === 'ready' ? snap.value : null)` 时仅传入了 `snap.value`，丢弃了 `snap.phase`、`snap.problems` 与 `snap.warnings`（`unknown-keys` 写锁信号）；
- 第 184 行 `throw new Error(res.error ?? 'research-defaults failed')` 未经过 `parseCommandOutcome` + 本地化错误文案映射，直接将 Host 命令行裸串 `error unknown-keys ...` 抛给 `PopupSelectController`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 让 `/research-defaults` 弹窗与 `DefaultsPanel` 对写锁（`unreadable` / `unknown` 警告）保持同一事实源感知：在写锁态仅呈现安全恢复项（「打开默认配置面板检查并修正」直达 Hub Methods 与「重置全部项目默认」`reset:clear`），同时为其余写失败（如并发 `stale`）经 `parseCommandOutcome` 本地化映射，绝不露出裸线协议码。

## 修法

1. `packages/deep-research-pack/src/client/locales/{zh,en}-cockpit.ts`：补齐双语键 `cmdDefaultsGroupRecovery`、`cmdDefaultsOpenConfig`、`cmdDefaultsOpenConfigUnknownDetail`、`cmdDefaultsOpenConfigUnreadableDetail`；
2. `packages/deep-research-pack/src/client/research-commands.ts`：
   - 导出纯函数 `formatDefaultsCommandError(rawError, t)`，复用 `parseCommandOutcome` 将 `unknown-keys` / `stale` / `invalid` / `io` 转译为既有双语文案；
   - `buildDefaultsOptions` 支持接收完整 `snap`（含 `phase`、`problems`、`warnings`）：当 `unreadable` 或存在 `warnings`（`code === 'unknown'`）写锁时返回恢复组两项（`action:open-config` + `reset:clear`）；
   - `onSelect` 遇到 `option.id === 'action:open-config'` 时调用 `openHubTab('methods')` 并正常返回；写失败时 `throw new Error(formatDefaultsCommandError(res.error, t))`；
3. `tests/cockpit/client/research-commands-shortcuts.spec.mjs`：增补 `BUG-722` 先红后绿单测，并在真实 Chromium 复测通过。

## 修复判据

1. 新增 `BUG-722` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 下对含未知字段配置触发 `/research-defaults` 仅展示恢复项，点「打开默认配置面板」直达 Hub Methods 且零 `console.error`；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/locales/{zh,en}-cockpit.ts` 补齐恢复引导文案；`research-commands.ts` 导出 `formatDefaultsCommandError`，`buildDefaultsOptions` 纳入 `unreadable`/`unknown` 恢复项并路由 `action:open-config` 至 Hub Methods；`tests/cockpit/client/research-commands-shortcuts.spec.mjs` 增补先红后绿永久守卫；真实 Chromium 写 `rogueKey` 触发 `/research-defaults` 直达面板（0 抛错）复测通过。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "packages/deep-research-pack/src/client/research-commands.ts",
    "tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-722\" tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-722：必须导出 formatDefaultsCommandError ('undefined' !== 'function')"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-commands-shortcuts.spec.mjs"
  }
}
```
