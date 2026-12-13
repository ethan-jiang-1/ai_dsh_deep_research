---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-781：Lead 调用 lead_method_library_* 修改默认后，defaultsStore 未订阅同步致 UI 按钮与基线卡长期陈旧

> 严重级别：P1｜发现：2026-12-13｜状态：已修

## 症状

Goal A 允许用户在主对话里直接通过 Lead 调用 `lead_method_library_save(..., defaultAction: "set")`、`lead_method_library_set_default` 或 `lead_method_library_remove` 来写入/设定/清除/删除工作区根 `method-library.md` 中的 `〔默认偏好〕`。
但客户端 `packages/deep-research-pack/src/client/defaults/store.ts`（驱动聊天输入框旁 `DefaultsButton`、研究工作台 `DefaultsPanel` 与右栏 `InheritedBaselineCard`）：
- 仅在组件初次挂载（`useDefaults` `useEffect`）、用户手工点「重试」或显式执行 `/research-defaults` 命令后调用 `defaultsStore.refresh(sessionId)`；
- `src/client/apply.ts` 中没有任何监听当前会话 `tool/result`（`lead_method_library_*` / `method_library_*`）去刷新 `defaultsStore` 的接线。

结果：Lead 在主对话成功执行「把方法 X 设为默认 / 取消默认 / 删除默认条目」并回报成功后，客户端界面的 `DefaultsButton`（仍显示「研究默认：自动」或旧方法名）、`DefaultsPanel` 与 `InheritedBaselineCard` 全程不更新，直到用户手动刷新页面或切换会话再切回。

## 分诊与授权

- 严重级：P1 — Goal A 新闭环的核心交互链路（对话内调 `lead_method_library_*` 设默认/删默认 ↔ 聊天框与工作台同源状态展示）存在客户端状态撕裂，与最近已修好的同源消费纪律背道而驰
- 表面 / 边界：`client`（`src/client/apply.ts` + `src/client/defaults/`） / ② 行为（`DefaultsStore` + `session.follow` 事件订阅）
- DSH 不变量：single source of truth / live UI projection（磁盘真相变化且会话已收到 `tool/result` 回执时，订阅该状态的 UI 组件应即时反映新快照）
- 触及面：none — 补齐同会话内工具结算后的 `defaultsStore.refresh` 接线
- 授权：自授权（P1 修理型修复）
- 批：none

## 复现

复现状态：稳定 — `createDefaultsStore` 对照真实 `lead_method_library_save(defaultAction: 'set')` 写盘稳定复现 0 次通知与快照过期。
边界：`client` — `packages/deep-research-pack/src/client/defaults/store.ts` 与 `src/client/apply.ts`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts
```

实测输出：
```text
defaultsStore initial methodDefault: null
disk method-library.md has 新默认打法 default: true
defaultsStore after lead save methodDefault: null notifyCount: 0
```

## 根因（假设 → 已证）

全文检索 `packages/deep-research-pack/src/client/` 中所有 `.refresh(` 与 `defaultsStore` 引用（仅出现在 `apply.ts`、`contract/defaults-contract.ts`、`defaults/DefaultsPanel.tsx` 与 `start-and-chrome/research-commands.ts`），没有任何事件监听器在当前活动会话收到 `lead_method_library_*` / `method_library_*` 成功 `tool/result`（或方法库面板 `MethodLibraryView` 提交 `setDefault` / `remove` / `save-and-set-default`）时触发 `defaultsStore.refresh(sessionId)`。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts` Charter 6 实测磁盘已出现 `〔默认偏好〕` 后，`defaultsStore.getSnapshot('s-store').methodDefault` 仍为 `null` 且 `notifyCount === 0`。
DSH 不变量：host 写盘工具已产生成功 `tool/result`，客户端投影却未按事件同步失效重建。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 与 `MethodLibraryView` 本地设默认后是否同步刷新同工作区会话的 `defaultsStore` 为同类多消费者状态滞后，统一由 `defaultsStore.refresh(sessionId)`（或按 workspace 路径广播）闭环。

## 修法

在 `packages/deep-research-pack/src/client/apply.ts`（或借助已有单一 `follow` 流订阅 / `scoped.effect`）观察 `lead_method_library_save`、`lead_method_library_set_default`、`lead_method_library_remove`（以及方法库工作台完成的 `method_library_*`）的 `tool/result`（`!isError`），即刻调用 `defaultsStore.refresh(activeSessionId)`（必要时覆盖同 workspace path 的已缓存会话快照）；同理可在方法编辑保存/设默认完成时同步刷新 `defaultsStore`。

## 修复判据

1. 报告例：会话内初始化 `defaultsStore` 后，Lead 执行 `lead_method_library_save(..., defaultAction: 'set')` / `lead_method_library_set_default` 产生成功 `tool/result`，客户端监听器即刻刷新使 `defaultsStore.getSnapshot(sid).methodDefault` 更新为新默认名并通知订阅组件重绘。
2. 邻接变体：`action: 'clear'`、`lead_method_library_remove` 删除当前默认条目，以及同工作区的另一会话通过 Method Editor 完成 `method_library_set_default` / `method_library_remove`。
3. 负控：`lead_method_library_*` 返回错误（`isError: true`）或调用其它非方法库工具时，不产生多余的无效刷新风暴；HMR `dispose` 时监听卸载干净。

## 修复落地

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/defaults-contract.ts",
    "packages/deep-research-pack/src/client/defaults/store.ts",
    "packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts",
    "packages/deep-research-pack/src/client/method-library/useOperationQueue.ts",
    "packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx",
    "packages/deep-research-pack/src/client/apply.ts",
    "tests/cockpit/client/defaults/defaults-store.spec.ts",
    "tests/cockpit/client/method-library/method-library-queue.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/defaults/defaults-store.spec.ts tests/cockpit/client/method-library/method-library-queue.spec.ts",
    "exit": 1,
    "output": "BUG-781 defaultsStore refresh({force:true})/cachedSessionIds, watchMethodLibraryMutations, and onLibraryMutated failed"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/defaults/defaults-store.spec.ts tests/cockpit/client/method-library/method-library-queue.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/defaults/defaults-store.spec.ts"
  }
}
```
