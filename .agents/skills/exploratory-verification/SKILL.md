---
name: exploratory-verification
description: Use when regression is green but the new behavior's input space is not enumerated — a new parser/judgment/state machine, a namespace/directory rename with a compatibility ledger, a batch of "silent fail-open" bugs, or a post-release "what did we not test?" sweep; covers the E1–E6 loop, charter template, four-state outcomes, and graduation into class-level guards.
---

# 探索性验证：从「回归绿」到「找出静默做错的事」

本技能是 **guidance**，不是 checklist。策略总图 = [testing.md](../../../docs/testing.md)；
类级守卫形态 = [class-level-guards](../../../_backlog/methods/class-level-guards.md)；探针 = [guides/probe-playbook.md](../../../docs/guides/probe-playbook.md)；
历轮账本与覆盖地图 = [探索卡·第 0–11 轮](../../../_backlog/_archived/settled_issues/2026-11-11-exploratory-test-strategy.md)（冻结）；
当前轮 = [命名空间搬家卡](../../../_backlog/_archived/settled_issues/2026-11-17-exploratory-namespace-move.md)（已结；批 Note = [残差修复](../../../notes/implemented/bug-fix/2026-11-17-namespace-move-residual-fixes.md)）。

## 1. 什么时候用

- 新机制/新判据/新解析器落地，回归只覆盖了 happy path；
- 根名/目录命名空间搬家（三根重命名、兼容账本、退役根）：旧名仍可解析，回归的绿不再等于「新名被用」；
- 一批 BUG 有共同气味（静默接受、邻接变体、消费者遗漏、双份事实）；
- 发布后问「哪些输入我们根本没写进测试」；
- 同类复发第 2 次——先探索一类，再考虑加门禁；
- **高风险薄片合入前（前置对抗）**：单批净增 >500 行、禁用/覆写 DSH 原生表面（需对照 `vendor/dsh` 原生包测试做 Surface Replacement Parity 核对）或改动 Host 会话生命周期时，合入前先由独立上下文执行 1 轮轻量探索，打破生成态确认偏误。

**不用**：纯算术/纯折算；已由静态契约穷尽的封闭枚举；只是想把已知的一条测试补绿。

## 2. E1–E6 循环

### E1 变更面盘点（git 驱动，0 模型）

`git diff --stat <上一探索锚点>..HEAD` → 按**机制**归组（不是按文件）→ 每条机制一个候选面。
优先级 ≈ 近期改动量 × 合同/散文密度 × 现有证据薄度 ÷ 证据成本。上一锚点 = 最近探索卡/发布 tag。

### E2 最低可观察层（端到端是发现雷达，不是回归终点）

纯函数 → DSH 生产原语进程内装配（`Context` / `SlotRegistry` / `LocaleRuntime` / `SidebarRightTabRegistry` / `SessionProjectionRegistry`）→ L0 门禁/契约 → L1 真挂载 → 回放 → 探针 → L4。**默认往下走**：允许先用真实端到端/真浏览器作「发现雷达」扫盲区，但**绝不把探索发现留在慢速 E2E 回归里**——凡不依赖真实 CSS 几何布局、真浏览器 SSE/渲染管线或干净室安装的缺陷，一律下沉成毫秒/秒级进程内 spec；到最低层无发现 → 记「关闭假设」，不升级。

### E3 四条无规格 oracle

1. **散文合同变异**：把 docs/审计里「必须红 / 不得静默」逐字变成输入；绿 = fail-open 候选。
2. **表示层差分**：同一事实的两份副本逐字段对账；漂移 = 观察/bug。
3. **回放差分**：直接跑 `snapshot-replay.entry --layers a,b`；diff 说明改动进了哪个模型可见面。
4. **后验取证**：既有会话/bundle 是免费样本（`session-events`、`stream-diagnostics`、
   `run-inventory`、`unconsumed-evidence`）；只记计数/分布，不下单场结论。
5. **交互态交叉与零异常底线（防 Goal-Oriented Masking）**：不要只看「流程能否走通/截图看着像」，必须交叉叠加「正常主路径状态 × 伴随工件故障」（如已呈现交付 × 坏回执）并同步检查 `pageerror` / console error，防目标导向探索或截图判据掩盖中间错误与状态矛盾。

### E4 探针加速（三条，不是「更小的 E2E」）

- **降级**：先压到能回答它的最低层；
- **放大**：一支探针 = 一次 boot + N 个场景（把候选变异塞进同一次 boot）；
- **取证复用**：`llm-stream-tee` / `session-replay` / `scene-capture` 对既有会话做事后归因。

### E5 charter 纪律

一条 charter = 一条可被证伪的命题，写清七件（缺一不跑）：

```
ID｜假设（要杀死的命题）｜最低可观察层｜oracle 与变异/场景｜预算｜停止条件｜证据落点
```

先按[预算与停止](#3-预算与停止)冻结本轮边界，再运行 charter；一条只证一个命题，每轮至少一条负对照（已知该红的输入），防矩阵退化成「永远绿」。

**Story Charter 形态（用户旅程探索）**：要证伪的是「用户从某个前置状态走一段旅程会不会踩坑」时，用这个最小结构（与假设式 charter 可混用）：

```
ID｜前置状态｜≥2 互异跨步动作｜前端可见预期｜领域真态（与物理表解耦）｜≥1 对抗变体｜derived_from_sut_code: false｜预算｜停止条件｜证据落点
```

- `derived_from_sut_code: false`：预期只从合同 / 盘上真值 / 独立折算来，不读实现反写；灰盒读源码只决定「先去哪」，不决定「结果对不对」。
- 撞见问题即 repro-first：停手留 1× 人类节奏的复现（步骤 / 截图 / console）再建卡，不要逛完再凭记忆写。
- 范本：[story-e2e-round2](../../../_backlog/research/story-e2e-round2/2026-12-27-story-charters.md)（第二轮 10 条）· 上轮归档在 `_backlog/_archived/research/story-e2e-round1/`。
- 本轮踩到的 explorer 假红/坑（信它们而不是信「bug」）：dockkit tab 的 `getByRole('tab',{name:/^终稿$/})` 在别的 tab 激活时 isVisible 可能 false（可访问名带关闭钮）→ 用 `page.evaluate` 按 innerText 点；`ctx.setLocale` 要 `allowMutableLocale:true`；reload 后 +0.5s 的「选择工作区」是恢复窗口（等 ≥2s 再判）；loader 30s 轮询只能真等 → 断面快照不能当结论。
- 探索脚本别把 `ctx.page as any` 当常态：`ExploratoryPage` 已补 screenshot/emulateMedia/reload 等（BUG-1261，2026-12-27 批 E）；再遇缺方法先报类型缺口再继续。

### E6 分诊与毕业（强制）

| 判定 | 去向 |
|---|---|
| 真缺陷（有红/绿或复现） | `_backlog/bugs/` 卡 → 修复 → 类级守卫或显式不可机械化 |
| 可机械化的一类 fail-open | 先注入回归看红 → 还原 → 写矩阵/契约 → 登记台账 |
| 文档/命名漂移 | 观察 + owner，不在探索卡里顺手改 |
| 契约歧义 | 用户裁决 + 落合同/Note，不擅自选一边 |
| 空假设（探索过、没发现） | 记「已探索、无发现」+ 日期；**不写「没有 bug」** |

按冻结的分类口径区分新类、旧类保障迁移遗漏、明确域外与误报，再作上表分诊；旧类遗漏先追[性质继承](../../../_backlog/methods/class-level-guards.md#01-旧性质随变更继承)，不靠改类名扩域续轮。

**毕业判据**：每轮结束更新失败类账本（类 → 案例 → 守卫 → 缺口）；发现只落 bug 卡不落守卫 =
未完成。毕业下沉优先按 [DSH 原生测试武器库](../../../docs/testing.md#dsh-native-test-weapons)（W1 Client 生产原语直挂 / W2 Host 投影注册表 / W3 Bundle·Loader 源契约 / W4 `dsh-remote-mock` 活流 / W5 `agent-loop-testkit`·`llm-mock-server`·`loader-smoke`·Web-Lane `pageerror`）选最低层载体，**禁止把探索发现留在新的慢速 E2E 回归里**；旧慢脚本被吸收后同 diff 退役（[E2E 雷达宪章](../../../docs/testing.md#e2e-radar-charter)）。类级守卫方法见 [class-level-guards](../../../_backlog/methods/class-level-guards.md)。

**预防承接**：同轮 ≥3 条缺陷同类或复盘点名盲区须写 `_backlog/research/<slug>/` 的 prevention candidate（evidence + acceptance）并转 issue 或测试资产；只落 bug 卡/回归不算毕业。例：[classics 复盘](../../../_backlog/_archived/research/classics-batch-retro/README.md)

## 3. 预算与停止

在既有探索记录中先冻结范围/排除项、代码版本（含未提交 diff）、失败类口径、预算及停止条件；改口径或扩域另记理由，保留原结果。

- 默认 keyless 批：一个探索轮 ≈ 半天，0 次模型调用；真模型批单独授权、单独预算。
- 预算耗尽即停止本轮并列出已证/未证；预算不是质量验收，覆盖空格也不自动延长预算。范围内正反性质、真实入口和毕业证据满足后结束专项，资产回既有执行车道。
- 新语义、入口、依赖变化或真实同类逃逸可触发新 charter；仅“还可能有 bug”不自动续轮。
- 证据落 `runtime/`（gitignored）；只有要冻结成金样/常驻守卫才进 `snapshots/`/`tests/`。

## 4. 证据放置

- 纯函数/判据变异 → `tests/{run,cockpit,pack,contracts}/**/*.spec.ts`；
- 门禁自身 → `tests/checks/*/*.test.ts`；
- 真进程 → `checks/smoke/*.e2e.ts`；真浏览器/profile/tarball → `*.entry.ts`；
- 单点真实边界 → `probes/`（头注六字段 + 索引）；一次性实验 → `_backlog`/`runtime/`，复现第二次才升格。

## 5. 反模式

- 用探索代替回归，或把探索发现直接塞进回归（实例修）；
- 在最低层能答的问题上跑 L4；用模型自述当证据；
- 只写 bug 卡不写守卫；只写守卫不登记失败类账本；
- 把兼容层当安全网：账本只证明旧名可解析，不证明新名被用、证据还在门里；
- 把「没找到」写成「没有 bug」；把空假设当毕业。
