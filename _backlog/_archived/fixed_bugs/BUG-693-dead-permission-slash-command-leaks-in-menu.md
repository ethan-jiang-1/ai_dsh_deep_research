---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-693：禁用 `ui-permission` 并收窄为单预设后，`/` 菜单仍暴露失效的 `/permission` 工程命令

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `research-commands.ts` 在空查询与非空查询路径统一过滤 `hiddenSlashCommands`（`permission`），客户端单测与真实 Chromium 验证全绿。

## 症状

在 `BUG-687` 将 `permission.config.presets` 收窄为唯一预设 `workspace-write` 且 V5.5 已禁用 `ui-permission` 下拉控件后，用户在浏览器输入框键入 `/` 唤起命令菜单时，列表仍常驻展示 `权限 permission 切换权限预设（沙箱模式与审批策略）`。该条目既是面向非 AI 专家管理者的工程噪声，又只剩唯一档位成为无意义的死命令。

## 分诊与授权

- 严重级：P1 — 违背 V5.5 面向管理者的斜杠命令净化原则，并在 `BUG-687` 锁死单预设后留下无实际切换意义的死工程命令
- 表面 / 边界：Client `/` 命令面板适配层 `packages/deep-research-pack/src/client/research-commands.ts` / ② 客户端单测 + ④ 真实浏览器 `/` 菜单
- DSH 不变量：plugins not loop changes · fail-loud
- 授权：用户 2026-12-07 第二轮显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第二轮探索性测试修复批（BUG-693…702）

## 复现

复现状态：稳定 — 真实 Chromium + 单测 100% 稳定复现
边界：② 客户端单测 + ④ 真实浏览器 `/` 菜单

1. 启动 DSH `0.2.2` Web（挂载 `research.overlay.yml`），在空白会话输入框输入 `/`。
2. 弹出菜单列出 7 项，包含 `权限 permission 切换权限预设（沙箱模式与审批策略）`；输入 `/perm` 同样命中该项。

## 根因（已证）

- 宿主 `@deepseek-ai/dsh-permission-presets` 注册了 `/permission` 宿主命令；
- `packages/deep-research-pack/src/client/research-commands.ts:123-142` 已通过 `localizedDefaultsCandidate` 包装 `commandUi.candidates` 对空查询与非空查询候选进行本地化加工，但未过滤已锁死为单预设的 `row.name === 'permission'` 候选行。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `research-commands.ts` 的 `candidates` 包装层统一过滤已收口为单档位的宿主工程命令（`HIDDEN_SLASH_COMMANDS = new Set(['permission'])`），覆盖空查询与非空搜索，并在 `research-commands` 守卫中永久钉死。

## 修法

1. 在 `packages/deep-research-pack/src/client/research-commands.ts` 中对 `candidates` 的空查询与非空查询结果均过滤 `row.name === 'permission'`；
2. 在客户端单测中增加先红后绿的 `BUG-693` 守卫，覆盖空查询与 `/perm` 非空查询两条路径。

## 修复判据

1. 新增 `BUG-693` 单测在修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中键入 `/` 与 `/perm` 均不再出现 `permission` 条目；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/research-commands.ts` 在 `localizedDefaultsCandidate` 空查询与非空查询两条路径统一剔除已收口为单预设的 `permission` 斜杠条目；在 `tests/cockpit/client/research-commands-shortcuts.spec.mjs` 增补永久守卫并在真实 Chromium 验证 `/` 菜单不再暴露 `permission`。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-commands.ts",
    "tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-693\" tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-693：空查询 / 菜单不得暴露失效的 /permission 工程命令"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home --port 3109",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-commands-shortcuts.spec.mjs"
  }
}
```
