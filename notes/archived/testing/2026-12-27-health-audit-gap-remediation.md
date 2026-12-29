# Agent Note: 健康度体检 gap 修复：真行为 oracle、fail-closed 与测试面棘轮

Status: implemented
Archived: 2026-12-30

> 现行合同落点：[docs/testing.md](../../../docs/testing.md) · [docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md) · [checks/README.md](../../../checks/README.md)

## Problem

2026-12-27 的 L1 只读体检确认了多处“绿灯不能证明防线在场”的缺口：BUG-733 的打印行为只有 style 数量断言；HITL2 守卫在多 bundle 时 fail-open；`client-effect-wrap` 只扫 `apply.ts`；`pnpm dsh` 的 DSH_HOME 依赖操作者记得 source；测试层有未入账的 `as never`；两处反馈测试靠 1.8s 墙钟；Critic 校准的 prompt 与 persona 的 claim-verdict skill 相冲突，而且异厂商盲评未进常规 job。

## Decision

- **打印真 oracle**：`client-load` 在 `@media print` 下读活 DOM 的 computed style/几何，断言宿主 chrome/工具栏隐藏且右栏占满纸宽；`styles.ts` 以 `data-rightbar-col` 结构锚点代替 CSS Modules 哈希，不再依赖上游私有类名。
- **HITL2 fail-closed**：`validateAskUserGuard` 从当前会话的最近写事件取 bundle 绑定；多 bundle 且无绑定直接拒绝，有写绑定的 bundle 也已写审阅工件才放行。
- **注册门禁扩面**：`client-effect-wrap` 用 TypeScript AST 扫全 `src/client`，沿祖先判断是否在 `effect` 内；注入在 `preset-surface.ts` 的坏例必须点名文件行。
- **隔离入口**：`pnpm dsh` 调 `tools/channel/run-dsh.ts`，在载入 vendor CLI 前把 `DSH_HOME` 锁到 `runtime/harness-home`（显式 `DSH_DEV_HOME` 优先）；继承的 `~/.dsh` 不能穿透。
- **测试面类型逃逸**：`checks/type-escape-baseline.json` v4 将 `tests/` 纳入逐 occurrence 账本；首次迁移保留存量，此后由 `type-escape-ratchet` 只降不升。`ts-ignore` 仍归 `wide-suppress`。
- **时间依赖**：把 BUG-937 与交付监听的 1.1/2.1s 墙钟等待换为 Vitest fake timers/显式推进；测试通过不以 retry 或 `--no-verify` 冒充。
- **L4 概率口径**：校准 prompt 与 persona 对齐为“可加载 claim-verdict skill，其他工具禁止”，transcript audit 只放行 skill / todo_write；离线校准的 `preset-critic` overlay 直接移除文件、联网、会话检索与 review-readiness 工具，模型不守提示也不会外读。`model-smoke` 常规 job 必须带 `--rubric-inversion`，并以 `pi-ai` 异厂商 route 再跑 3 轮，缺 KIMI_CN_API_KEY 硬失败。仓外 `--holdout-dir` 仍走同一白名单协议。
- **复发前提熔断**：round8 的“邻接变体”已是单源 schema/解析器收敛后的残余；本轮不再给同错类加第 3 个字符串补丁。后续若再出现同类，先回到唯一 parser/seam 与 14 个邻接变体矩阵，不以单例补丁收口。

## Alternatives considered

- 保留 guard-ledger 的路径存在性判据：路径存在不等于断言在场，放弃；改由 `client-load` 的真打印场景承担。
- 多 bundle 时继续放行：零误伤换来的是绑定后仍可漏审，改为有写绑定则定向、无绑定则 fail-closed。
- 给 tests 侧的 119 个 `as never` 逐条隐藏：隐藏只会复发；把它们作为首次迁移存量登记进 v4 账本，后续增量由棘轮拦住。
- 对 D13 新增一条字符串 regex 门禁：那正是 round8 总结否认的修法；采用现有单源 parser/schema 并在回归中保留邻接矩阵。

## Consequences

- `node checks/verify/verify.ts`、`pnpm typecheck:noemit`、`pnpm test` 通过后，client-load 真浏览器验证通过；暂时禁用 `@media print` 可令新打印 oracle 真红（右侧仍占 576/1280）。
- 新账本与新增可执行测试资产由 asset-ledger/test-index 自动对账；`checks/README`、`tools/README` 已补新入口行。
- 仍不在本仓执行的：真实 GitHub 上的异源 secret、仓外 `--holdout-dir` 盲集与整条 model-smoke workflow；缺 secret 时 preflight 必须红，不能当绿。
- 真模型实测：最终离线 overlay 下 Kimi 3/3 轮 `J=1, pass^3=100%`，DeepSeek 也出现过 `3/3`；另一次 DeepSeek 3 轮有 1 次 `cal-09` 反转标签翻转（`2/3`）。后者是模型概率抖动，不是断言退化；已由 JSON 重试、末条 assistant 文本提取与材料性说明降低噪声，仍须以多次 `pass^k` 及方差读。
