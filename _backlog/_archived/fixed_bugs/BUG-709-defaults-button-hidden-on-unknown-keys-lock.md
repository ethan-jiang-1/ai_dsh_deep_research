---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-709：`research-defaults.json` 含未知字段锁死全部偏好控件时，输入框状态胶囊静默隐身

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `DefaultsButton.tsx` 将 `unknownKeysPresent` 纳入 `invalid` 判定与 `invalidParts` 提示，单测与真实 Chromium 复测通过。

## 症状

当工作区 `research-defaults.json` 含有未识别字段（例如手写或跨版本遗留 `{ "unknownFutureField": true }`）且无其他有效默认键时：`DefaultsPanel` 会展示告警横幅并**禁用全部偏好控件**（`controlsDisabled = loadBlocked || unknownKeysPresent`），阻止任何修改写入；但主对话输入框旁的 `DefaultsButton` 却返回 `null` 完全隐身（`defaultsBtnCount=0`），用户只要不专门点进 Hub「方法与归档」，完全不知道自己的研究默认配置文件已处于只读锁定异常态。

## 分诊与授权

- 严重级：P1 — 配置异常阻断写入却在主交互面静默隐身，违反 fail-loud 与「配置异常需检查时胶囊必须浮现」的 V5.5 合同
- 表面 / 边界：`packages/deep-research-pack/src/client/defaults/DefaultsButton.tsx` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：fail-loud · `DefaultsButton` 与 `DefaultsPanel` 对「配置需要人工修正」的判定必须同源
- 授权：用户 2026-12-07 显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第三轮探索性测试修复批（BUG-703…713）

## 复现

复现状态：稳定 — `explore-part3.mjs` 写入 `{ "unknownFutureField": true }` 到 `research-defaults.json` 后实测 `depthDisabled=true` 且 `defaultsBtnCount=0`
边界：② 客户端单测 + ④ 真实 Chromium

1. 向当前工作区写入 `research-defaults.json` 内容 `{ "unknownFutureField": true }`；
2. 打开 Hub「方法与归档」确认 `DefaultsPanel` 显示未知字段告警且深度下拉框被 `disabled`；
3. 返回对话页，观察输入框左下角 `[data-testid="deep-research-defaults"]` 不存在（`count=0`）。

## 根因（已证）

- `packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx:88-90` 将 `unknownKeysPresent = warnings.some((item) => item.code === 'unknown')` 视为写锁阻塞态；
- `packages/deep-research-pack/src/client/defaults/DefaultsButton.tsx:80` 的 `invalid` 仅检查 `state.phase === 'unreadable' || state.problems.length > 0 || state.methodConflict || state.methodRead === 'error'`，漏掉了 `warnings.some((item) => item.code === 'unknown')`（且未将 `warn` 拼入 `invalidParts` Tooltip）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `DefaultsButton.tsx` 将 `unknownKeysPresent` 纳入 `invalid` 判定与 `invalidParts` 提示详情，使主输入框胶囊与 `DefaultsPanel` 的写锁告警判定完全一致。

## 修法

1. `packages/deep-research-pack/src/client/defaults/DefaultsButton.tsx`：
   - 计算 `const unknownKeysPresent = state.warnings.some((item) => item.code === 'unknown')`；
   - 将 `unknownKeysPresent` 加入 `invalid`；
   - 在 `invalidParts` 中当 `warn !== ''` 时附带 `props.t('defaultsWarnings', { detail: warn })`，确保悬停 Tooltip 明确告知哪个未知字段导致需要检查；
2. 增补先红后绿单测覆盖纯未知字段、未知字段+有效字段、无告警纯自动三类场景。

## 修复判据

1. 新增 `BUG-709` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中存在 `unknownFutureField` 时，主输入框左侧立即可见 `[data-testid="deep-research-defaults"][data-defaults-state="invalid"]`；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/defaults/DefaultsButton.tsx` 同步 `DefaultsPanel` 的 `unknownKeysPresent` 判据至 `invalid` 与提示详情；`tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs` 增补先红后绿永久守卫；真实 Chromium 复测通过。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/defaults/DefaultsButton.tsx",
    "tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-709\" tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "exit": 1,
    "output": "Error: BUG-709：unknown-keys 锁死写入时 DefaultsButton 不得返回 null 静默隐身"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs"
  }
}
```
