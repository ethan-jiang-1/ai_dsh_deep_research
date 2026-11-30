---
status: 已修
severity: P2
opened: 2026-11-30
---

# BUG-490：method-editor 快照 fixture 的 runtime-context 缺研究手册，`replay-fixtures` 世代守卫在 HEAD 常红

> 立卡：2026-11-30 ｜ 状态：已修 — 守卫改消费产品谓词 `shouldInjectManual(role)` 并双向钉住，产品与夹具均未改（去向：none — 机械修复，审查：agent 语义自审，机械门禁全绿）（2026-11-30） ｜ 严重级：P2
> 发现于：2026-11-30 DSH 测试策略 gap 收口（[实施卡](../settled_issues/2026-11-30-dsh-test-strategy-gap-closure.md)）跑全量 `pnpm test:spec` 时的既有红。
> 结论：**产品对、夹具对、守卫错**——守卫手抄了「每个角色都有手册」的期望，而产品在 `87c16fe8` 起刻意排除 `method-editor`。

**症状：** `tests/run/harness/replay-fixtures.spec.mjs:157`（「5 角色入库录制流与当前 pack 源 persona / skill-catalog / manual.md / vendor pin 逐字同代」）红，唯一问题项：

```text
method-editor: runtime-context 与当前 content/manual.md 漂移（疑似陈旧 profile 录制）
```

## 根因（git 取证，推翻卡上原来的两个假设）

原卡的假设是「录制当时 profile 形态异常」或「守卫期望面不成立」。取证后是后者，且能精确到一次提交：

| 事实 | 证据 |
|---|---|
| 产品在 `87c16fe8` **引入**了排除集 | `git log -S'MANUAL_EXCLUDED_PRESETS' -- packages/deep-research-pack/src/content/index.ts` → 唯一命中 `87c16fe8`；该提交里已有 `new Set(['method-editor'])` 与 `shouldInjectManual()` |
| 同一次提交**重录**了该 fixture | `git show 87c16fe8~1:…/method-editor/session.v4.jsonl` 的 runtime-context = **11398** 字符（含手册）；`87c16fe8` 之后 = **938** 字符（不含） |
| 代码里的理由写得很明确 | `content/index.ts:57` 注释：「不做研究、不读 run bundle 的角色无需注入 17 KB 研究手册」 |
| 守卫没跟着改 | `checkRoleFixtureAlignment` 无条件要求 `runtimeText.includes(manualExpected)`，不区分角色 |

所以：**产品与录制自洽**（method-editor 不注入手册 → 录制里没有手册），**只有守卫在拿旧期望判红**。卡上原写的「须真模型档重录做对照实验」不成立——不需要重录，需要的是让守卫消费产品的判据。

## 修复

`checkRoleFixtureAlignment` 不再手抄角色名单，改为**消费产品自己的谓词** `shouldInjectManual(role)`（`packages/deep-research-pack/src/content/index.ts` 导出）：

- 谓词为 true → 要求 runtime-context 含完整手册（原行为）；
- 谓词为 false → **反向钉住**：runtime-context 里不许出现完整手册。

反向那条是本轮新加的：只放行不反向断言的话，产品将来把排除集清空时守卫会静默变绿（「少判」比「判错」更难发现）。

## 修复判据

- 同一命令在旧实现上 `exit≠0`、在修复后 `exit 0`（见 `fix-evidence`）；
- 双向反证都咬人：谓词恒 true → `method-editor … 漂移` 红；谓词恒 false → `lead: shouldInjectManual 判为「不注入」，但 runtime-context 里出现了完整手册` 红；
- 守卫与缺陷同边界（同一个 fixture 的同一个面），不靠别处的冒烟兜底。

## 复现

```sh
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" \
  node --import tsx/esm --test tests/run/harness/replay-fixtures.spec.mjs
```

旧实现 `exit 1`（`method-editor: runtime-context 与当前 content/manual.md 漂移`）；修复后 `exit 0`。

## 修复落地

```json fix-evidence
{
  "changes": [
    "tests/run/harness/replay-fixtures.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/run/harness/replay-fixtures.spec.mjs",
    "exit": 1,
    "output": "method-editor: runtime-context 与当前 content/manual.md 漂移（疑似陈旧 profile 录制）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/run/harness/replay-fixtures.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/harness/replay-fixtures.spec.mjs"
  }
}
```

散文副本：红证 = `git stash` 回到旧实现后同一命令 `exit 1`；绿证 = 修复后同命令 `exit 0`（3/3 通过）。守卫即本文件，与缺陷同边界。

## 审查

机械门禁（`pack-lint`、`guard-red-record`、`pnpm verify`）全绿；语义自审：判据改为**消费产品谓词**而非在测试里复制角色名单——这是本仓「同一语义不要两套实现」的直接应用，也是本类缺陷（产品改了、守卫没跟）的类级修复。
