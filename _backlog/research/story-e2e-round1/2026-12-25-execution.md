---
topic: Story Charter 第一轮执行记录 — 实跑、发现、分诊与下沉
intent: 记录本轮 5 条 charter 的实跑结果、BUG 卡、证据与未跑边界
---

# Story Charter 第一轮 — 执行记录

> 第二轮补跑（SC-05 / reload / auto / 孤儿 / 真安装 / 门禁候选）见 [2026-12-25-round2-boundaries-and-candidates.md](2026-12-25-round2-boundaries-and-candidates.md)。
>
> 锚点 HEAD `eedeb06e`（2026-12-25，工作树干净）｜载体 `withExploratorySession`（真 DSH Web + 真 Chromium，keyless）｜脚本在 `runtime/story-e2e-round1/`（gitignored），日志在 `/tmp/sc*.log`。
> 主机 load 70–177（其他仓占用）：Preview Notice 会迟到并吞点击 → 脚本加 `clearOverlays` 重试；个别结果受时序影响，已在下文逐条标注「未跑」而不是记绿。

## 结果总表

| Charter | 结果 | 证据 |
|---|---|---|
| SC-01 已交付报告「读终稿」主链路 | 已跑绿（含对抗变体） | recon-01/04、sc01-adv2、sc01-scroll、sc01-claims-studio |
| SC-02 归档 → 已归档抽屉 → 恢复 | 已跑绿 | sc02b.log |
| SC-03 方法与档案 → 研究档案 → 跨会话打开终稿 | 已跑绿（等卡片异步加载后） | sc03c.log |
| SC-04 开题默认 → 写盘 → 刷新读回 | 部分已跑绿（deep 写盘 + reload 读回 + 坏 JSON 告警）；auto 清空一步未复验 | sc04.log、sc04-reload.log、sc04-invalid.log |
| SC-05 语言切换（en） | 未跑（预算） | — |
| SC-06 showcase：已交付阅读（读者版/claims）+ HITL 待拍板 | 已跑 → **发现 BUG-1235** | sc06b.log |

## SC-01 已交付报告「读终稿」主链路 — 已跑绿

- 打开 seed 的已交付会话后，终稿页签自动出现（layout=sidebar，不自动全屏）：
  `toolbar text = 读者 审计 核查清单 审计版 · v1 专注阅读 过程 →`；`data-final-layout=sidebar`。
- 终稿页签 `核查清单` → `claims.json 未就绪或读取失败，暂无法生成逐条核查表。`（seed 无 claims，符合预期）；`审计` 正文 = `final/v1.md` marker。
- `专注阅读` → layout=studio + 三栏 TOC 可见 + `返回对话分屏` 可见；`Esc` → layout=sidebar。
- 引用悬停：`[来源: evidence/…]` 12 处，hover → `citation-hover-card` 可见。
- `过程 →` → 打开研究状态页签（`进度与覆盖` / `推理脉络` 两个 tab 出现），嵌入式图谱可见。
- 滚动位置：设 300 → 专注阅读 → Esc → scrollTop=300（恢复）；设 420 → 专注阅读 → 点「返回对话分屏」→ 420（恢复）。
- 对抗 A（新增未交付 `final/v2.md` 后 reload）：`data-version-option = ["1","2"]`，默认仍 `审计版 · v1`（正文无 V2-MARKER）；点 v2 才显示 `审计版 · v2` + V2-MARKER → 符合「已交付 v1 + 未交付 v2 不得显示 v2」。
- 对抗 B（删 `final/v1.md`，留 v2，reload）：左栏 `研究报告 0`，该行落 `其他对话` 并带 `终稿缺失`，不再有终稿页签 → 符合「v1 缺失不拿 v2/final.md 冒充」。
- 对抗 C（在 `核查清单` 视图点专注阅读）：进入 studio 后 view 自动转 `审计版`（`ResearchFinalTab` 的 effect：studio 的 claims 走右栏 inspector；`reader` 无 reader 时 disabled）→ 设计如此，不是缺陷。

## SC-02 归档 → 已归档抽屉 → 恢复 — 已跑绿

- 研究报告行 hover → `更多操作` → menuitem：`阅读简报 / 查看原始对话 / 置顶 / 重命名 / 复制会话 ID / 归档`。
- 点 `归档` → 行消失（delivered section），`已归档对话 1` 出现 → 展开 → `恢复对话` → 行回到 `研究报告`，计数 1。
- 归档当前打开的会话（已交付、非在飞）：无确认框，页面回空白首屏，该会话在已归档抽屉里带 `恢复对话`。
- 未跑：归档后 reload 的持久态（未验证）。

## SC-03 方法与档案 → 研究档案 — 已跑绿

- 研究档案卡片：`unsc-p5-members` ownership=owned / phase=delivered（`打开终稿`、`查看会话`）；`cn-open-vs-us-closed-agentic` orphan / phase=unreadable（`delivered.json invalid`、`只读打开终稿`）——后者是 client-load-home 的 archive 夹具回执最小化（`{"version":1,...,"fixture":true}`）导致 fail-loud，不是本轮主诉。
- 从空白会话 Hub 点 owned run 的 `打开终稿` → 切到 bound session（selected row = bound sessionId）、toolbar title = `drt_unsc-p5-members/final/v1.md`、toolbar text 与直接打开一致、Hub 关闭。
- `查看会话` → 切到 bound session 并开 `研究状态` 页签（tabs：终稿 / 研究状态 / 进度与覆盖 / 推理脉络）。
- 从未绑定会话 Hub 点同一 run 的 `打开终稿` → selected row 也变成 bound session（跨会话不串台）。
- 孤儿续跑按钮：本 seed 无 active-location orphan，`run-resume-orphan-btn` 未出现（未跑，不记绿）。

## SC-04 开题默认 — 部分已跑绿

- 初始无 `research-defaults.json`，depth = `自动（由 Lead 判断）`，无 warnings。
- 选 `深度档` → `research-defaults.json` = `{"schema":1,"revision":1,"updatedAt":"…","effort":"deep"}`，receipt = `已保存 · v1`。
- reload → （等 workspace 恢复后）defaults 面板 revision=1，depth = `深度档` → 读回正常。
- 坏 JSON：写入 `{ this is not json` 后 reload → 面板 `data-defaults-revision=0`，`role=alert` = `配置有无效项：file:parse；已忽略，请重选或清除。` → 显性告警（fail-loud，绿）。
- 未复验：`自动` 清空（revision 2 / 无 auto sentinel）——client-load 既有断言覆盖，但本轮没记绿。

## SC-05 语言切换（en） — 未跑

预算用尽，未跑；不写「没有 bug」。

## SC-06 showcase-home（已交付 + HITL）— 发现 BUG-1235

- 已交付会话 `session-showcase-lead-0001`：终稿页签 title=`final/readable-v1.md`；toolbar `读者 审计 核查清单 审查未定 专注阅读 过程 →`；正文是「读者版 v1」。
- **异常**：夹具 `review/readiness.json` 自报 `readiness: PASS`，但 `counts.unverified=1` → 被 BUG-872 的 PASS 规则判非法 → UI 显示「审查未定——无法确认最新审查结论。 重试」。→ **BUG-1235**（P2，e2e）。
- 核查清单：默认 risk 筛选（aria-pressed=true，`存疑 / 未核查 (2)`：C5 partial、C6 UNVERIFIED），点 `全部 (6)` → 6 条（C1–C6）。
- HITL 挂起会话 `session-showcase-hitl-0002`：sidebar phase=hitl_pending；开右栏「研究状态」→ 页签名 `状态 · 待拍板`，正文 `⏳ 等你拍板——立项确认（2 问）…` → 绿。
- 另见：`archive/drt_agentic-eval-benchmarks/review/readiness.json` 是 v1 形状（version=1 / verdict / checkedAt），也被 v2-only parser 判非法（旧归档样本；已记在 BUG-1235「同批另见」）。

## 分诊与下沉

- 真缺陷：**BUG-1235**（`_backlog/_archived/fixed_bugs/BUG-1235-showcase-readiness-contradiction.md`，P2 · e2e）。
- 空假设：SC-01/02/03/04 的既有合同行为未发现新缺陷。
- 下沉（同日，P2 自授权修复）：`tests/cockpit/lib/run/showcase-fixture.spec.ts` 新增 `readinessOfSources` 对账守卫（先红后绿）；修夹具 = C6 补 `partial` verdict + `counts.unverified` 0 + review.md 口径；**无慢资产被吸收/退役**。
- 未跑边界（不记绿）：SC-05；SC-02 归档 reload；SC-04 auto 清空；SC-03 孤儿续跑。

## 修复后复验（2026-12-25）

- 红：新守卫 `node_modules/.bin/vitest run --project spec tests/cockpit/lib/run/showcase-fixture.spec.ts` → 1 failed（`source: invalid`，detail 见 BUG-1235）。
- 绿：修夹具后同命令 5 passed。
- 浏览器：`sc06b-showcase.ts` 重跑（`/tmp/sc06b-after-fix.log`）确认工具栏不再「审查未定」。

## 教训（下一轮 charter 要改的）

1. 高负载下 Preview Notice 会在 boot 的 5s 等待后才出现 → 每次关键点击前 `clearOverlays`，否则「点击被吞」会伪装成产品缺陷（本轮多次假红）。
2. 研究档案卡片是异步加载的：`openHubRobust` 成功后还要等 `[data-hub-run-slug]` 出现（否则 `cards=[]` 假红）。
3. 服务端 boot / workspace 恢复在 reload 后要等就绪（body 出现「选择工作区」= 还没好）。
4. `boundSession` 对 showcase-home 选中的是 HITL 会话（富度地板之下取最新）——要按 `data-research-row-phase` 自己找 delivered 会话。
