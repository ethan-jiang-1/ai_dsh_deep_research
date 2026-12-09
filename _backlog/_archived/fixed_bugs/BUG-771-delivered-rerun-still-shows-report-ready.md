---
status: 已修
severity: P1
opened: 2026-12-09
---

# BUG-771：交付过的报告重新打开重跑时，侧栏仍停在「研究报告」、顶栏仍亮「报告已就绪」

> 严重级别：P1｜发现：2026-12-09｜状态：已修 — 投影增 `reopenedAt` 单一事实，侧栏分档/圆点/胶囊同源消费（红→绿见 §修复落地；去向：none — 机械修复，审查：agent）

## 症状

用户 2026-12-09 11:14 现场（会话「中美乒乓球的差异」）：

- 左栏「研究报告」书架第一行、行内时间「刚刚」；顶栏胶囊绿点「报告已就绪」；
- 同一时刻该会话正在重跑：12-09 11:06–11:15 之间 5 个新回合、27 条用户消息、23 次对同一 `drt_cn-us-table-tennis` 的 write/edit 调用（11:15 仍在跑）；
- 「进行中 1」不包含它；行前缀是报告文档图标；点该行打开的是 12-05 的 v1 终稿，不是正在重跑的会话；
- 用户原话：「打开来重新搞的时候，状态要变一下，icon 也要变一下」。

## 为什么这是 UX 缺陷（不是口味问题）

1. **同一行说两件矛盾的事**：时间「刚刚」= 刚动过；绿点「报告已就绪」= 已完成。观察面自相矛盾。
2. **书架语义被破坏**：「研究报告」= 已完成、可读的成品；正在被重写的报告留在书架，等于把工作区当成品。
3. **顶栏胶囊是会话当前状态的唯一门面**：重跑期间亮绿 = 观察面撒谎（与 BUG-601 / BUG-674 同族失败：把旧版交付当成当下的交付）。
4. **点击即误操作**：绿胶囊 / 书架行都直达旧 v1 终稿——重跑期间这是最危险的路径（拿旧稿当定稿去用/去分发）。
5. **计数失真**：「进行中」少一场，用户按计数判断「现在有没有活」会判断错（截图里 `进行中 1`，实际 2 场在跑）。
6. **期望（同一事实三面一致）**：交付后一旦开始重跑——出现对 bundle 的写（或显式 rerun 声明）——侧栏归「进行中」并换活动态图标、胶囊显示「研究中/重跑中」、点击进会话；新一轮 present 后恢复「报告已就绪」。

## 分诊与授权

- 严重级：P1 — 观察面把正在重跑的 run 显示成已完成，用户据错状态决策（读/用旧终稿）；不阻断研究本身，故不是 P0。
- 表面 / 边界：pack lib（`src/lib/events/research-projection.ts` 折叠）+ client（`sidebar-partition.ts`、`SidebarBrowserSections.tsx`、`ResearchHeaderPill.tsx`）/ ② 行为（真会话日志折叠 + 纯函数 + 组件渲染）
- DSH 不变量：One value states one fact（交付态与进行态不得共用一格）；fail-loud（不得把旧交付当当前状态）
- 触及面：none — 包内投影与驾驶舱状态折算，不涉入口链/门禁/文档合同/pack 公共行为
- 授权：自授权（P1 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 事件折叠与纯函数必现（无需真模型）
边界：② 行为

```sh
# ① 折叠：present 之后同 slug 再写，phase 仍是 delivered（期望 reopened/running）
node --import tsx/esm --input-type=module -e "import { foldResearchRunEvents } from './packages/deep-research-pack/src/lib/events/research-projection.ts'; const t=1700000000000; console.log(JSON.stringify(foldResearchRunEvents([{type:'tool/call',time:t,data:{name:'write',callId:'w1',arguments:{file_path:'drt_x/question.md'}}},{type:'deliverables/presented',time:t+1,data:{files:[{path:'drt_x/final/v1.md'}]}},{type:'turn/start',time:t+2,data:{turn:2}},{type:'tool/call',time:t+3,data:{name:'edit',callId:'w2',arguments:{file_path:'drt_x/final/v1.md'}}}])))"

# ② 圆点：live running 被 delivered 短路（期望 ongoing）
node --import tsx/esm --input-type=module -e "import { resolveSessionDotState } from './packages/deep-research-pack/src/lib/events/research-projection.ts'; console.log(resolveSessionDotState({phase:'delivered'}, true))"
```

2026-12-09 实测：① 输出 `{"slug":"x","phase":"delivered","deliveredPath":"drt_x/final/v1.md",...}`；② 输出 `done`。

真实会话佐证（同一缺陷的真实语料）：`session-8bef2da8-23b4-40fe-bfae-f6f0c9ddbc70`（2593 事件，`runtime/harness-home/sessions/--Users-bowhead-ai_dsh_deep_research-research-workspace--/`）——`deliverables/presented` 在 2026-12-05T22:18:47+08:00（第 2071 条），其后 5×turn/start、27×user/message、23 次 write/edit（全部同一 slug，12-09 11:06–11:15）；全量折叠结果仍是 `phase=delivered` / `deliveredPath=drt_cn-us-table-tennis/final/readable-v1.md`。bundle 现驻 `research-workspace/_abandoned/drt_cn-us-table-tennis/`（2026-12-09 用户拍板清理时移入，不影响本卡判定）。

## 根因（已证）

1. **折叠层把交付当终态**：`phaseOf` 只要有 `deliveredPath` 就返回 `'delivered'`（`research-projection.ts:138-144`）；`deliveredPath` 只在写工具带**新 slug** 时清空（`:203-204` 的 `switchedWriteSlug`）。同 bundle 重跑（D17 polish / evidence-expansion / 中间过程重跑）写的还是同一 slug → `deliveredPath` 永不清空 → phase 永远是 delivered。
2. **三个消费面各自把 delivered 当"现在"，且都不看活事实**：
   - `sidebar-partition.ts:111`：`phase === 'delivered'` 直接归书架，`item.running` 不参与分档；
   - `resolveSessionDotState`（`research-projection.ts:347-354`）：先判 delivered → `done`，`isLiveRunning` 被短路；
   - `ResearchHeaderPill.tsx:158-172`：`deliveredPath !== null` 直接 `done` / `pillDelivered`，`sessionRunning || hasOpenTurn` 被短路；点击（`:197`）直达旧终稿；
   - 书架行固定 `IconDeliverDocRegular`（`SidebarBrowserSections.tsx:266`），点击 `onOpenReport`（`:262`）直开旧终稿。
3. **已有 rerun 声明机制没兜住**：`isRerunPendingDelivery`（`question.md` 的 `> rerun:` 行）只被胶囊/状态页消费，侧栏完全不读；本场重跑 `question.md` 里也没有 rerun 行（grep 只在 journal 散文提及）→ 连胶囊的豁免分支也不触发。

根因证据：上述行号 + 本卡 `## 复现` 的两条命令 + 真实会话折叠结果。
DSH 不变量：在机制里被违反的是「一个值只陈述一个事实」——`deliveredPath` 同时被用作「交付过」与「当前已完成」两种语义。

## 牵出的失败类

- 同机制第 3 次（BUG-601 状态页跨 run / v2 rerun 假绿；BUG-674 v2 rerun 胶囊与状态页假绿）｜处置：**类修** — 把「当前轮是否已交付」收敛为投影里的单一事实（`reopenedAt` / 轮次状态），侧栏分档、圆点、胶囊、书架图标同源消费；不再允许每个面各自读 `deliveredPath` 下判断。

## 修法

1. **投影（`src/lib/events/research-projection.ts`）新增「本轮重开」事实**：`deliverables/presented` 之后，出现**更晚回合**里对 bundle 的写工具调用（write/edit；排除 `journal.md` / `run.md` 记账写），或 `question.md` 写入 `> rerun:` 声明 → 置 `reopenedAt = ts`；下一次 `deliverables/presented` 清空。`ResearchRunProjection` 增 `reopenedAt: number | null`（兼容扩展，`schemaVersion` 不变；旧快照缺省 null）。
2. **客户端同源消费**：`classifySidebarSession` 在 delivered 之前判 reopened → `active`；`resolveSessionDotState` 先判 reopened/running 再判 delivered；`ResearchHeaderPill` 在 reopened 时显示「研究中/重跑中」并点击进会话；书架行在 reopened 时改用活动态（StateDot + 重跑中文案）、点击进会话而非旧终稿。
3. **i18n**：新增「重跑中」中英文案（按 `changing-ui-copy` 双语同变更）。
4. 不在客户端逐会话读盘（侧栏 N 会话不读 `question.md`）——单一事实在投影折叠里算，避免 N 次 I/O。

## 修复判据

1. 已交付 run 在交付后发生同 slug 写（或 `question.md` 的 `> rerun:` 声明）→ 侧栏进「进行中」（活动圆点 + 重跑中文案），「研究报告」不再列它；胶囊显示「研究中/重跑中」；点击行进会话；
2. 同一 run 新 `present` 后 → 回「研究报告」+「报告已就绪」+ 报告图标；
3. 负控：只打开报告不发言、或纯问答回合零 bundle 写 → 仍「报告已就绪」（不得误报进行中）；
4. 邻接变体：v2 rerun 已声明但尚未写盘时（`question.md` rerun 行）→ 同样不显示已就绪；
5. 守卫：`tests/cockpit/lib/workspace/sidebar-partition.spec.ts` 补 reopened 分档与圆点；折叠层补 present→写→present 序列；胶囊补 JSDOM reopened 文案与点击目标。

## 修复关联

- 落地：2026-12-09 同变更红→绿（见下节）；influence：还包内投影与驾驶舱状态折算，不涉入口链/门禁/文档合同；契约页补一句（[client-ui](../../../docs/contracts/client-ui.md) §2.1 参谋台）。
- 去向：none — 机械修复（无持久决定需要 Note）；审查：agent（2026-12-09）。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts",
    "packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx",
    "packages/deep-research-pack/src/client/sidebar/SidebarBrowserSections.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "packages/deep-research-pack/src/index.ts",
    "tests/cockpit/lib/events/research-projection.spec.ts",
    "tests/cockpit/lib/workspace/sidebar-partition.spec.ts",
    "tests/cockpit/client/research-bugs-771.spec.ts",
    "tests/pack/contract/host-projection-plugin.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json",
    "tests/fixtures/asset-ledger/ledger.json",
    "tests/INDEX.generated.md",
    "docs/contracts/client-ui.md"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/events/research-projection.spec.ts tests/cockpit/lib/workspace/sidebar-partition.spec.ts tests/cockpit/client/research-bugs-771.spec.ts",
    "exit": 1,
    "output": "Test Files 3 failed (3) | Tests 5 failed | 13 passed (18) —— 去掉 reopened 判据后分档仍 delivered、圆点仍 done、胶囊仍亮「报告已就绪」"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/lib/events/research-projection.spec.ts tests/cockpit/lib/workspace/sidebar-partition.spec.ts tests/cockpit/client/research-bugs-771.spec.ts",
    "exit": 0,
    "output": "Test Files 3 passed (3) | Tests 18 passed (18)"
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-771.spec.ts"
  }
}
```
