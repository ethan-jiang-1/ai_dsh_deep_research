---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-822：coach 事件流优雅关闭后方法编辑聋化——不重订不复位，在途写操作悬挂至 120s 落 unknown

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；`MethodLibraryView` 的 `watchCoach` 补齐 clean-end 完成分支复位排队/在途状态与 coach 句柄，中断在途操作立即给出 ✕ 失败回执、空闲复位可立即重建；去向：none — 客户端流终局复位；审查：agent — React 19 真挂载队列 13/13 与视图 8/8 单测全绿）

## 症状
方法库页的 Method Editor 会话 watcher（`watchCoach`，`src/client/contract/session-follow.ts:60-81` + `src/client/method-library/MethodLibraryView.tsx:294-395` effect）在 follow 流**正常结束（无异常）**时：不重订、不复位、不写任何回执。`coachReadyRef` 保持 true、UI 仍显示「访谈已就绪」，但事件流已死——在途写操作永远收不到 tool-call/tool-result/turn-end，唯一终态通路是 120s 超时 → `markOperationUnknown`（误报「结果未知」并要求人工解锁）；访谈草稿回填（assistant-text → draft merge）同样静默失效。用户无任何可感知信号。

进程内复现（keyless，React 19.3.1 jsdom，真 `MethodLibraryView` 装配）：排队写操作 → coach 就绪 → resume 单发（pending 在途）→ 事件流 clean end → 断言 `watchCalls` 恒为 1（无重订）、无 ✕ 回执、pending 无终态迁移。证据 = `runtime/explore/2026-12-16-030-sweep/client-state2/probe.spec.ts` test B1（4 断言全命中预期缺陷形态）+ `results.json` B1.*。

## 分诊与授权
- 严重级：P1 — 主路径不触发（client-load.e2e 绿），需「follow 流被优雅关闭」这一真实触发；后果是写操作收尾失真（唯一回执通路 = 120s unknown）与访谈回填静默死亡，属客户端观察面完整性缺陷，非阻断。
- 表面 / 边界：pack client / ② 行为（进程内 React 19 真装配 MethodLibraryView，L1 之下的最低可观察层）
- DSH 不变量：fail-loud（流终止是状态迁移，静默吞掉 = 该红的没红）
- 触及面：none — 纯客户端行为缺陷，未触入口链/门禁/文档合同
- 授权：自授权（P1 修理型修复，翻 `修复就绪` 后）
- 批：cluster `watcher-clean-end` — 同批卡：BUG-823；批 Note：未写（修复时按批模式补）

## 复现
复现状态：稳定 — `pnpm exec vitest run --config runtime/explore/2026-12-16-030-sweep/client-state2/vitest.config.ts`（test B1）
边界：pack client（进程内 React 19 装配） — `runtime/explore/2026-12-16-030-sweep/client-state2/probe.spec.ts` B1
最小复现步骤：① 排队删除操作武装（coach 未就绪）→ ② ensure 就绪 → onReady → resume 发送（pending 在途，sendCount=1）→ ③ 让 `watchCoach` 的 generator **正常 return**（模拟传输层优雅关闭，非 abort 非 reject）→ ④ 观察无重订、无回执、pending 悬挂。
真实触发前提待证：0.3.0 web 传输对 `remote.session.follow` 的 clean-close 语义（代理闲置关闭/服务端优雅重启）未在真浏览器验证——keyless 边界内以「generator 正常返回」为进程内模型。

## 根因（假设 → 机制已进程内证实，真实触发待证）
`watchCoach` 的 `for await` 在流正常结束时**正常 resolve**；而消费端 effect 只挂了 `.catch`（`MethodLibraryView.tsx:382-392`，内含完整复位逻辑）没有完成分支/`.finally`——流 clean end 走不到任何复位。effect deps `[coachId, watchCoach]` 不再变化 → 永不重订。同族的 BUG-795 修复（watch-method-mutations 的 finally 复位 + mounted.subscribe 重订）只覆盖该 watcher 的错误路径；watchCoach 从未获得对应处理。
根因证据：probe B1 — `watchCalls===1`（clean end 前后无人重订）+ receipt 无 ✕（catch 未触发，证明完成路径确实绕过全部复位逻辑）。
DSH 不变量：fail-loud 被违反——流生命周期终止被静默吞掉。
对照：BUG-795 类的**新变体**（clean end 无触发器），非旧例复发；错误路径（reject + abort）在本轮负对照中均未回归。

## 牵出的失败类
- 同机制第 3 次（BUG-798 监听器泄漏 → BUG-795 错误路径死锁 → 本卡 clean end 聋化）｜处置：建议类修 — 「follow 流终止（error 与 clean end 同等对待）必须产生消费端可见的终局事件」应在 `createFollow`/watcher 公共层统一（如折成显式 end-of-stream 帧或 wrapper `.finally` 触发重订），而不是每个 watcher 各自补丁。
- 契约探针价值：0.3.0 迁移后所有 follow 消费端（watchCoach / watchMethodLibraryMutations / delivery-watch 等）都该过一遍「clean end」变异。

## 修法
选定修法（建议，未落地）：`MethodLibraryView.tsx` 的 watchCoach effect 增加 `.finally`——流结束（无论 resolve/reject）即复位 coach 句柄（复用既有 `coachRetryRef`/`setCoachEpoch` 重订通路），在途 pending 给明确失败回执而不是悬挂；或者在 `session-follow.ts` 的 `createFollow` 层把 clean end 折成显式终局帧供各 watcher 消费。为什么不是其他方案：仅靠「重试计数 + 定时重订」会把抖动放大且治标；在公共层折帧能让 BUG-823 同批受益。拆 follow-up：无。

## 修复判据
- 同边界探针 B1 变体红转绿：流 clean end 后 coach 句柄复位或自动重订（watchCalls 增长），在途操作获得明确终态回执；
- 邻接变体（类修要求）：① watchCoach reject（既有 catch 路径，不得回归——B3 型负对照）；② clean end 发生在**无在途操作**时（就绪态聋化）同样触发复位/重订；③ `hasUserMessage` 的一次性探测路径不受影响；
- 负控/互补态：正常流（不终止）下行为不变（A1/A2 全绿保持）。
- 验证搭车：BUG-823 同批修复可共享 createFollow 层守卫，但两卡各留自己的红证例。

## 修复关联
已修进树（`packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx` + `tests/cockpit/client/method-library/method-library-queue.spec.ts`）；去向：none。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx",
    "tests/cockpit/client/method-library/method-library-queue.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/method-library/method-library-queue.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-822：clean end 后在途写操作未立即给出失败回执 (actual=\"✓ 已发送给方法编辑，等待写入与回读核对。\")"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/method-library/method-library-queue.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/method-library/method-library-queue.spec.ts"
  }
}
```

邻接与负控：`watchCoach` 错误路径（BUG-401/618）、`hasUserMessage` 一次性探测与 `method-library-views.spec.ts` 8/8 均全绿保持。
