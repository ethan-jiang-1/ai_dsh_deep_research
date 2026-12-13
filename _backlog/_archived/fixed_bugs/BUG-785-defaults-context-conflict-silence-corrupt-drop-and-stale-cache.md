---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-785：defaults/context.ts 存在多默认冲突静默忽略、坏 JSON 连带丢弃库默认与缓存键缺 inode 三重事实漂移

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；P1 修理型自授权；去向：none — 双端共享默认状态收口）

## 症状

`packages/deep-research-pack/src/defaults/context.ts` 负责把工作区研究默认注入模型系统提示，但在三个边界上与同源 UI（`client/defaults/store.ts`）及安全写入模块（`method-library-io.ts`）产生事实分裂：
1. **多默认冲突静默猜第一个**：当 `method-library.md` 存在多个 `〔默认偏好〕` 条目时，`research-defaults.ts:411` 的 `findDefaultMethod` 注解写明 *"多个默认取第一个并交给调用方报警"*——客户端 `store.ts:140,155` 确实算出 `methodConflict: defaults.length > 1` 并在面板标红提示；但 Host 侧 `defaultsSectionFor` 直接传给 `defaultsContextText` 静默把「方法甲」注进 Lead prompt，不附带任何冲突提醒也不打日志（`readError` 为 `undefined`、`problems` 为 `[]`），违背「多默认不静默」；
2. **坏 JSON 静默连带丢弃有效库默认**：当 `research-defaults.json` 损坏（`parse` / `shape` / `schema` 错）时，第 153-155 行直接设 `section = { text: '', ... }` 而跳过读取 `method-library.md`，把工作区里完全合法的 `〔默认偏好〕` 一并静默屏蔽；
3. **文件缓存 stamp 缺 `ino`**：第 111-118 行 `stampOf(path)` 仅拼 `${info.mtimeMs}:${info.size}:${isSymbolicLink}`，不含 `info.ino`。而仓库全部写盘均走 `writeWorkspaceFileAtomic`（写临时文件再 `rename` 换掉 inode）；在同一毫秒或低时间精度文件环境下同长度原子替换会命中同 `mtimeMs` + 同 `size` 缓存，返回陈旧配置。

## 分诊与授权

- 严重级：P1 — 模型系统提示（Host 真相面）与 UI 状态面板（Client 真相面）对同一个工作区给出完全冲突的默认值，且存在原子写缓存滞留风险
- 表面 / 边界：`host plugin`（`src/defaults/context.ts`） / ② 行为（`defaultsSectionFor` + `DefaultsStore` 双端一致性）
- DSH 不变量：fail-loud & single source of truth（禁止面对多默认冲突静默猜第一个进 prompt，且不能因坏 `research-defaults.json` 静默丢弃独立的方法库默认）
- 触及面：none — 属于 `defaults/context.ts` 容错、冲突提示与缓存键修复
- 授权：自授权（P1 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 直调 `defaultsSectionFor` 三组独立用例 100% 稳定复现。
边界：`host plugin` — `packages/deep-research-pack/src/defaults/context.ts:111-178`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts
```

实测输出：
```text
2 defaults -> section.readError: undefined problems: [] picks 方法甲: true
corrupt json + valid method default -> section.text empty?: true readError: invalid research-defaults.json
beforeAtomic effort: 深度: quick
afterAtomic (new inode, same mtime & size) effort: 深度: quick
```

## 根因（假设 → 已证）

1. `defaultsSectionFor`（第 170 行）只调用 `findDefaultMethod(libraryText)` 取首项，没有像 `store.ts:139-140` 那样用 `foldLibrary(libraryText).filter(e => e.isDefault)` 检查冲突条数（>1 时应报警、提示模型/用户或拒绝把猜出来的第一条当成正常单一默认）；
2. 第 153-155 行的 `if (fatal)` 分支在未读 `method-library.md` 前即早退清空 `text`（对照第 65 行 `defaults/index.ts` 本身已为部分可用写好了日志文案 `injectedPartial`，却在 JSON 坏时无法抵达）；
3. 第 114 行 `stampOf` 只取了 `mtimeMs:size:symlink`，遗漏文件系统的 inode 标识 `info.ino`（及 `ctimeMs`）。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts` Charter 12 实测同时存在两个 `〔默认偏好〕` 时零警告注入「方法甲」、损坏 `research-defaults.json` 时彻底吞掉方法库默认、以及 `mv` 换 inode 同长同 `mtimeMs` 命中陈旧缓存返回 `quick` 而非新值 `deep`。
DSH 不变量：多处投影消费同一磁盘事实不得在冲突或部分损坏时静默猜测并偏离 UI 判定。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 将「读取工作区方法库默认状态（缺席 / 读不回 / 零默认 / 单默认 / 多默认冲突）」收敛为共享纯函数（`research-defaults.ts`），供 `client/defaults/store.ts` 与 `host/defaults/context.ts` 同源调用，杜绝一端报警一端静默猜测。

## 修法

1. 在共享纯核 `research-defaults.ts` 抽取 `resolveMethodDefaultState(libraryText)` 返回 `{ methodDefault, methodDefaults, conflict }`，供 `store.ts` 与 `defaults/context.ts` 共用；`defaults/context.ts` 检测到 `conflict`（>1 条默认）时不静默注首项，而在 `readError` 报警并于 prompt 显式告知存在多个默认冲突（请按方法库或询问用户）；
2. `research-defaults.json` `fatal` 时仅丢弃三轴 JSON 部分并记录 `problems/readError`，仍读取 `method-library.md` 中的有效单一默认注入（并在末尾提示 `research-defaults.json` 无效已忽略）；
3. `stampOf` 纳入 `${info.ino}:${info.mtimeMs}:${info.size}:${info.isSymbolicLink() ? 1 : 0}`。

## 修复判据

1. 报告例：存在 2 个 `〔默认偏好〕` 时 `defaultsSectionFor` 不再静默单选注入而零警告；`research-defaults.json` 损坏时仍保留并注入有效的 `method-library.md` 默认偏好；同字节同 `mtimeMs` 更换 inode 后即时刷新缓存读取新值。
2. 邻接变体：`research-defaults.json` 为非法顶层数组/非 schema 1 + 存在有效默认方法；`method-library.md` 为 symlink 导致不可读 + `research-defaults.json` 有效（已有部分注入日志同样保持）；先删除再新建同名 `research-defaults.json`。
3. 负控：唯一 `〔默认偏好〕` + 合法 `research-defaults.json` 的正常路径输出文本与当前合同完全一致；均缺席时返回空串 `''`。

## 修复落地

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/research-defaults.ts",
    "packages/deep-research-pack/src/defaults/context.ts",
    "packages/deep-research-pack/src/defaults/index.ts",
    "packages/deep-research-pack/src/client/defaults/store.ts",
    "tests/pack/defaults/defaults-effect.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/defaults/defaults-effect.spec.ts",
    "exit": 1,
    "output": "BUG-785 defaultsSectionFor: 多默认冲突必须上报 readError"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/defaults/defaults-effect.spec.ts tests/pack/defaults/research-defaults.spec.ts tests/cockpit/client/defaults/defaults-store.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/defaults/defaults-effect.spec.ts"
  }
}
```
