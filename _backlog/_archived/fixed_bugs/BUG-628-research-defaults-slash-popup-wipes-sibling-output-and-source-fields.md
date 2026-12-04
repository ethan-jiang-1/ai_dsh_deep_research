---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-628：`/research-defaults` 快捷弹窗选 `output:*` 或 `source:*` 时整块覆盖子树，静默擦除 `output.audience`、`source.families` 与 `source.recency`

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — defaultsCommandLineForOption 合并现值保留同组 output/source 兄弟子字段，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
用户通过控制面板或配置文件设置好 `output.audience`（如 `"Board & CFO"`）或 `source.families` / `source.recency` 后，只要在输入框打开 `/research-defaults` 命令菜单并任选一条 `output:*`（如 `output:one_page_memo`）或 `source:*`（如 `source:primary`）选项，`defaultsCommandLineForOption` 就只构造 `{ patch: { output: { shape } } }` 或 `{ patch: { source: { authority } } }`；由于服务端 `mergeDefaults` 对 `output` 与 `source` 采用整块替换（而非深合并保留同级字段），用户此前配置的 `output.audience`、`source.families` 与 `source.recency` 会被静默彻底删除。

## 分诊与授权
- 严重级：P1 — 高频使用的 `/research-defaults` 命令面板每次点选输出或信源档位都会静默丢失用户已配置的子字段（数据丢失）
- 表面 / 边界：`packages/deep-research-pack/src/lib/events/research-references.ts`（92–123 行）、`packages/deep-research-pack/src/client/research-commands.ts`（146–158 行）、`packages/deep-research-pack/src/lib/workspace/research-defaults.ts`（307–322 行） / 客户端命令装配与 Host 默认值合并边界
- DSH 不变量：无损局部更新 — 单项快捷命令不得擦除同对象下的其他正交配置字段
- 触及面：none — `defaultsCommandLineForOption` / `research-commands` 补丁构建缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 先写入完整 `output`/`source` 配置，再顺序执行 `defaultsCommandLineForOption` 生成的 `output:one_page_memo` 与 `source:primary` 命令。
边界：`pack lib` + `defaults/command` 真实写盘边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm -e "
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runDefaultsCommand } from './packages/deep-research-pack/src/defaults/command.ts';
import { defaultsCommandLineForOption } from './packages/deep-research-pack/src/lib/events/research-references.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drp-r2-bug1-'));
try {
  const initLine = '/research-defaults set ' + JSON.stringify({
    patch: { effort: 'standard', output: { shape: 'full_report', audience: 'Board & CFO' }, source: { families: ['official', 'academic'], authority: 'secondary', recency: '12m' } },
  });
  runDefaultsCommand({ cwd: dir, rawInput: initLine.slice('/research-defaults'.length) });
  const before = JSON.parse(fs.readFileSync(path.join(dir, 'research-defaults.json'), 'utf8'));
  const outCmd = defaultsCommandLineForOption('output:one_page_memo', before.revision);
  runDefaultsCommand({ cwd: dir, rawInput: outCmd.slice('/research-defaults'.length) });
  const afterOutputPick = JSON.parse(fs.readFileSync(path.join(dir, 'research-defaults.json'), 'utf8'));
  const srcCmd = defaultsCommandLineForOption('source:primary', afterOutputPick.revision);
  runDefaultsCommand({ cwd: dir, rawInput: srcCmd.slice('/research-defaults'.length) });
  const afterSourcePick = JSON.parse(fs.readFileSync(path.join(dir, 'research-defaults.json'), 'utf8'));
  console.log('C-R2-1:', JSON.stringify({ beforeAudience: before.output?.audience, afterAudience: afterOutputPick.output?.audience ?? null, beforeFamilies: before.source?.families, afterSource: afterSourcePick.source }));
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
"
```

实测输出：
```json
{"beforeAudience":"Board & CFO","afterAudience":null,"beforeFamilies":["official","academic"],"afterSource":{"authority":"primary"}}
```

## 根因（假设 → 已证）
已证：`research-defaults.ts:307-322` 的 `mergeDefaults` 对 `output` 与 `source` 执行整体覆盖；`DefaultsPanel.tsx:92-109` 显式携带同级字段，而 `research-commands.ts:146-158` 只向 `defaultsCommandLineForOption` 传入 `(option.id, revision)`（未带入 `snap.value` 的同级字段）。

## 牵出的失败类
同一后端整块覆盖协议由两套前端入口消费：`DefaultsPanel` 补全了同级字段，`/research-defaults` 命令菜单入口漏带同级字段。

## 修法

research-references.ts defaultsCommandLineForOption 接受可选 current 并保留 output.audience 及 source.families/recency，research-commands.ts 传入 snap.value。

## 修复判据

tests/cockpit/lib/events/research-references.spec.mjs 与 research-commands-shortcuts.spec.mjs BUG-628 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-references.ts",
    "packages/deep-research-pack/src/client/research-commands.ts",
    "tests/cockpit/lib/events/research-references.spec.mjs",
    "tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/events/research-references.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-628 defaultsCommandLineForOption：传入现值时保留同组 output/source 兄弟字段"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-commands-shortcuts.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
