---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-553：`/research-defaults` 斜杠命令描述硬编码中英混排字符串，不随当前界面语言切换

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — Host /research-defaults 描述改为纯英文，client research-commands 通过 scoped.effect 覆写斜杠菜单实现双语零混拼，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
用户在对话框输入 `/` 呼出命令菜单时，三个客户端研究命令（`/lens`、`/method`、`/hub`）都会随中文/英文 locale 渲染对应语言描述，唯有 `/research-defaults` 的描述在命令面板里硬编码输出 `'项目研究默认 / Project research defaults'`，中英文模式下都是半中半英混排。

## 分诊与授权
- 严重级：P2（用户可见斜杠命令面板文案中英混排且脱离全局 locale 控制）
- 表面 / 边界：`packages/deep-research-pack/src/defaults/index.ts` × Composer slash command palette
- DSH 不变量：UI 双语本地化一致性
- 触及面：`packages/deep-research-pack/src/defaults/index.ts:98-100`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — Playwright 实时浏览器输入 `/` 读取命令面板（`task-526` `phaseA.slashPalette`）
边界：keyless，在任意会话输入框键入 `/`

实测日志（`task-526` `phaseA.slashPalette`）：
- `"research-defaults项目研究默认 / Project research defaults"`
- 对照其他三条：`研究透镜lens选择批判视角...`、`研究方法method...`、`研究工作台hub...`

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/defaults/index.ts:100` 在 `commands.register(...)` 时直接将 `description` 写死为 `'项目研究默认 / Project research defaults'`。

## 牵出的失败类
- 同机制第 1 次｜处置：排查其余 Host 注册命令与面板标签是否存在双语硬编码直出到 UI 菜单

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：通过 locale runtime / host i18n 映射 `zh`/`en` 描述（或注册到 client 侧词典映射）。

## 修复判据
1. 中文界面显示纯中文描述，英文界面显示纯英文描述（不再出现 `' / '` 双语拼接）。
2. 在无密钥 UI 检查或单测中覆盖该命令中英描述对齐。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/defaults/index.ts",
    "packages/deep-research-pack/src/client/research-commands.ts",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/pack/defaults/defaults-effect.spec.mjs",
    "tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/pack/defaults/defaults-effect.spec.mjs tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-553：Host 描述须为纯英文真值 (actual='项目研究默认 / Project research defaults') 且 slash 菜单缺本地化名称"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/pack/defaults/defaults-effect.spec.mjs tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-commands-shortcuts.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
