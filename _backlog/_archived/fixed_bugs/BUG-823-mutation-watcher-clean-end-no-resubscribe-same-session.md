---
status: 已修
severity: P2
opened: 2026-12-16
---

# BUG-823：mutation watcher 流优雅关闭后同会话在屏永不重订——defaultsStore 错过外部写库刷新窗口

> 严重级别：P2｜发现：2026-12-16｜状态：已修（2026-12-16；`watchMethodLibraryMutations` 在 clean end 时于 `finally` 安排去抖重订并在 `stop()`/`dispose()` 清理定时器，error 路径维持恰一次 `onError` 不自旋；去向：none — mutation watcher 同会话优雅重订；审查：agent — defaultsStore 17/17 与 PBT 2/2 全绿）

## 症状
方法库 mutation 自动刷新 watcher（`src/client/defaults/watch-method-mutations.ts`，BUG-781/BUG-795 修复产物）在 follow 流**正常结束（无异常）**后：`finally` 复位了 `followed/controller`（BUG-795 修复，未回归），但**没有任何触发器驱动重订**——`mounted.subscribe(sync)` 只在在屏会话切换时 fire。同会话持续在屏期间，其他会话/进程写入方法库（如 lead run 交付触发方法索引 5→6）不会触发 `defaultsStore` 强刷，默认方法注入面（prompt 面）在该窗口内陈旧，直到用户切换会话或手动刷新。

进程内复现：真 `watchMethodLibraryMutations` + 假 follow（history 基线后 generator 正常返回）→ 断言 followCalls 恒 1；会话切换（mounted subscribe fire）后 followCalls=2（可重订）。证据 = `runtime/explore/2026-12-16-030-sweep/client-state2/probe.spec.ts` test B2/B3 + `results.json` B2.*。

**关联现场（lead 2026-12-16 观察）**：真模型 run 交付后约 90s，probe 在新会话页抓到 consoleProblems=1（verdict 只存计数无文本，`runtime/smoke-workspace/run-verdicts/2026-12-16T03-36-36-856Z-probe/`）。本卡 B3 绿对照证明 error 路径 `console.error('[deep-research:defaults] method-library mutation watcher failed', …)`（`watch-method-mutations.ts:117-120`）在非 aborted 流失败上恰好输出一次——是该 console problem 的**候选机制**；现场文本未入库无法定论，翻转 `修复就绪` 前应先给 run-verdicts 补文本留存或在真浏览器复现一次该时序（lead 3 次未中的原因推测：probe-console 不构造流失败，缺「流先于 mutation 出错」的前置）。

## 分诊与授权
- 严重级：P2 — 有用户级补救（切会话/刷新触发重读），无数据损坏；但陈旧窗口内的 prompt 注入面失真值得修，且与 BUG-822 同根（流终止无消费端终局事件）。
- 表面 / 边界：pack client / ② 行为（watcher 纯装配层进程内复现，无需 React）
- DSH 不变量：fail-loud（clean end 静默 = 无信号）；model-visible ⟺ logged（error 路径已 logged，本卡不诉其错）
- 触及面：none
- 授权：自授权（P2 修理型修复）
- 批：cluster `watcher-clean-end` — 同批卡：BUG-822；批 Note：未写（修复时按批模式补）

## 复现
复现状态：稳定 — 同上命令（test B2+B3）
边界：pack client（watcher 装配层，纯函数级进程内） — `probe.spec.ts` B2/B3
最小复现步骤：① mounted=s1 → watch 启动（followCalls=1）→ ② history 基线消费后 generator 正常 return → ③ 时间推进/事件循环任意次 → followCalls 仍 1（同会话在屏无人重订）→ ④ mounted 变化 → sync → followCalls=2（重订成功，证明 BUG-795 finally 复位对 clean end 未回归——问题只在缺触发器）。

## 根因（假设 → 机制已进程内证实，真实触发待证）
BUG-795 修复让流结束后**可以**重订（`followed` 复位），但没有让流结束后**会**重订：重订唯一驱动 = `mounted.subscribe` 的会话切换。clean end（无异常）不触发任何回调 → 同会话在屏期间重订窗口永不打开。
根因证据：probe B2 — `no-resubscribe-after-clean-end`（followCalls 恒 1）+ `resync-after-session-switch`（=2，复位机制完好）。
DSH 不变量：fail-loud 被违反（终止无信号）。
真实触发待证：0.3.0 传输层是否会对在屏会话的 follow 流做优雅关闭（闲置超时等）——keyless 边界内未验证。

## 牵出的失败类
- 同机制第 3 次（同 BUG-822 的 cluster）｜处置：类修 — 与 BUG-822 共用「follow 流终止必须产生消费端可见终局」的公共层修复（`createFollow` 折显式 end-of-stream 帧，或 watcher 侧 `.finally` 触发重订）。

## 修法
选定修法（建议，未落地）：`watchMethodLibraryMutations` 的 async 体加 `.finally`——clean end 时对**同一会话**安排一次去抖重订（复用 `watch()`，`followed` 已复位不会命中短路）；或采用与 BUG-822 共用的 createFollow 层终局帧。错误路径保持现状（console.error + 复位，已验证无回归）。

## 修复判据
- B2 变体红转绿：clean end 后同会话在屏时 followCalls 增长（重订发生），窗口内到达的新 live 事件能触发 onMutated；
- 邻接变体：① 会话切换路径不回归（B3 resync 绿保持）；② error 路径 console.error 仍恰一次（fail-loud 不加倍）；
- 负控：流保持打开时无多余重订（无抖动放大）。
- 验证搭车：console problem 现场的定性可搭车 run-verdicts 文本留存工作；本卡修复判据不依赖该现场定论。

## 修复关联
已修进树（`packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts` + `tests/cockpit/client/defaults/defaults-store.spec.ts`）；去向：none。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts",
    "tests/cockpit/client/defaults/defaults-store.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/defaults/defaults-store.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-823：clean end 后同会话在屏 followCount=1 !== 2（未自动去抖重订）"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/defaults/defaults-store.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/defaults/defaults-store.spec.ts"
  }
}
```

负控全绿：打开中流不触发多余重订、error 路径恰记一次 `onError` 且不无界自旋、会话切换 `BUG-795` 与 PBT 均保持全绿。
