---
topic: Story Charter 第二轮 — 界面状态机 / print / HITL2 守卫的多样端到端故事
intent: 冻结本轮 10 条 Story Charter 的前置状态、跨步动作、双轨 oracle、对抗变体与停止条件，先写预期再实跑
---

# Story Charter 第二轮 — 体验面调整的多样端到端探索

> 依据（合同）：[docs/contracts/client-ui.md](../../../../docs/contracts/client-ui.md) §2.6 · [data-model.md](../../../../docs/contracts/data-model.md) · [docs/testing.md](../../../../docs/testing.md) §2
> 依据（方法）：RE-61 `01` 的五条无实现偏置通道 · `04` 黑盒 oracle × 灰盒搜路 · `06` 双轨四门 · 本仓 [exploratory-verification SKILL](../../../../.agents/skills/exploratory-verification/SKILL.md)
> 锚点 HEAD `ab642d06`（2026-12-27，工作树干净，verify/test/client-load 基线绿）。脚本在 `runtime/story-e2e-round2/`（gitignored），日志 `/tmp/story2-*.log`。

## 本轮冻结边界

- **被测面**：`6dfda336` 的 `ResearchFinalTab` 状态机重构、`ab642d06` 的 print CSS / HITL2 多 bundle fail-closed / readiness v3 内容哈希绑定 / Lead 窄工具（`review_record_verdicts` · `bundle_freeze_delivery`）与 `review_submit_readiness`。
- **载体**：`withExploratorySession`（真 DSH Web + 真 Chromium，keyless，seed `tests/fixtures/client-load-home`）；真会话层用 `preset.e2e` / guards harness；不调真模型（L4 不属本轮）。
- **判对错**：只取合同条文 + 盘上 bundle 真值 + 独立折算（`final-target` / `run-fold` / `review-readiness` / `verdicts-schema`）。源码用于选定位器（灰盒搜路），不用于反写预期（黑盒 oracle）。
- **预算**：真浏览器 boot ≤ 12 次；单 boot ≤ 5 分钟；发现即停手 repro-first。
- **停止**：10 条 charter 跑完或预算用尽 → 分诊（真缺陷 → `_backlog/bugs/BUG-<n-*>.md`（现已归档 `_backlog/_archived/fixed_bugs/`），source: e2e/contract）→ 「未跑 ≠ 通过」逐条记。
- **不做**：不改产品代码（本轮以抓 bug 为主）；不把发现留在新慢速 E2E 里（下沉只做最低层可机械化者，先红后绿）。
- **多样化的五个来源**（RE-61 `01`）：通道 1 需求/设计对抗（print / 状态机合同）· 通道 3 历史逃逸 bug 反做（BUG-387/607/772/935 等的回访）· 通道 4 真实对象克隆（seed bundle 的变异矩阵）· 通道 5 领域不变量（版本单调、不可冒充、失败清旧正文、空/缺失分流）· 通道 2 人示范固化的 happy path。

## SC-R2-01 已交付终稿的版本补查与切换（状态机 happy path）

- **前置状态**：seed 绑定会话 `drt_unsc-p5-members`，藏 `final/v1.md`（+ final.md），当前 `审计版 · v1`、无版本切换器。
- **跨步动作**：写 `final/v2.md`（含 V2-MARKER）→ 等 30s 类型级轮询自动刷新 → 点 `v2` → 回点 `v1` → 再加 `final/v3.md` → 核实 `v2 · 已补查更新` 只在最新并选中时出现。
- **前端可见预期**：版本按钮 `[1,2]`→`[1,2,3]`，显示正文与 `data-version-option` 的 `aria-pressed` 一致；`审计版 · vN`；v2 时出现 `已补查更新`。
- **领域真态**：盘上 `final/vN.md` 原文（marker 字节）；`availableVersions` 与目录一致；`shownVersion` = 当前地址/选中版本。
- **对抗变体**：① 选 v1 后再加 v3（类型级变化不得把用户选的 v1 偷偷改成 v3）；② 连续两次点击同一版本；③ 删除 v2（当前选中）观察是否有回到 v1 的出口。
- **oracle 来源**：client-ui §2.6「稀疏版本切换」+ 盘上文件。
- **预算**：1 次 boot（约 2–3 分钟，含 30s 轮询）。

## SC-R2-02 终稿读取失败 / 空正文 → 重试恢复（BUG-387 回访）

- **前置状态**：同 SC-R2-01，当前 v2（或 v1）。
- **跨步动作**：把当前版本写空 → 等 stale 条 → 点「重新读取」→ 观察失败态（失败文字 + 重试 + 返回对话）→ 修复文件 → 点「重试」→ 成功回到正文。
- **前端可见预期**：失败态出现且**旧正文清零**（不得同时残留旧正文）；`重试` 成功回到 `审计版 · vN` + marker；无 console pageerror。
- **领域真态**：盘上文件状态（empty → ok）；loadEpoch 单调、stale 条清空。
- **对抗变体**：① 读失败 + 立即点「重试」（在途竞态）；② 失败态下再改一次文件（不该自动恢复）；③ 失败后 `返回对话`，再重开终稿。
- **oracle 来源**：client-ui §2.6 失败态；BUG-387；finalViewOf 空/缺失分流。
- **预算**：1 次 boot。

## SC-R2-03 专注阅读三栏 + Esc/滚动恢复 + studio 切 claims（V6.0 S1 回访）

- **前置状态**：seed 已交付会话，终稿 sidebar 态，body scroll 300。
- **跨步动作**：点 `专注阅读` → 三栏 studio（TOC + 正文 + inspector）→ Esc → scrollTop 恢复 → 在「核查清单」视图点 `专注阅读`（应自动退到 audit/brief/reader）→ 再 Esc。
- **前端可见预期**：`data-final-layout=studio`；`final-studio-shell` + `final-toc` + inspector 可见；Esc 后 `sidebar` 且 scrollTop 回 300；claims 下进入 studio 后自动显示可读视图（不得只剩空壳）。
- **领域真态**：无写盘；current view 与 DOM 观察一致。
- **对抗变体**：① 输入框聚焦时 Esc 不得退全屏；② 开着弹窗时 Esc 不退出；③ 1010px 窄屏 studio 是否退回 sidebar（<960 门槛）。
- **oracle 来源**：client-ui §2.6「稳态阅读与用户主权」+ BUG-734/756/935。

## SC-R2-04 print 媒体神谕（新 `:has` 选择器）

- **前置状态**：终稿 tab 打开，sidebar 1440×900。
- **跨步动作**：`emulateMedia('print')` → 读活 DOM computed style/几何 → 1440/1024/768 三档 → studio 态 → 恢复 screen。
- **前端可见预期**：`[data-conversation-session]` 隐藏、`[data-testid=research-sidebar-shell]` 隐藏、`final-toolbar` 隐藏；`[data-sidebar-right-panel]` 宽 ≥ 95% 视口；`body.scrollWidth ≤ vw+2`；正文文本 ≥80 字符。
- **领域真态**：print 媒体下无任何盘上写；`[data-rightbar-col]` 仅 1 个。
- **对抗变体**：① TOC 打开时 print；② studio（三栏）时 print；③ 1024/768 低宽 print；④ 非终稿右栏（研究状态）时 print（新 `:has` 不得误伤）。
- **oracle 来源**：client-ui §2.6 + `client-load-audit.support.ts` 的 `auditFinalPagePrint`（BUG-733）。
- **预算**：1 次 boot。

## SC-R2-05 HITL2 多 bundle fail-closed 与会话写绑定（新守卫）

- **前置状态**：工作区 2 个 `drt_*` bundle（一个有 review 工件、一个没有）；Lead 会话无/有写事件；`workspaceRoot/cwd` 两种定位。
- **跨步动作**：无写绑定时发 HITL2 → 必须拒绝（fail-closed）；向目标 bundle 写入（`write` 到 `drt_a/topics.md`）再发 → 仅查 `drt_a` 的 review 工件；当绑定 bundle 是 quick_factual → 放行。
- **前端可见预期**：错误文案列出 `多个 drt_* bundle` 与「先写入建立绑定」；通过时正常发出问题。
- **领域真态**：`validateAskUserGuard` 数据面的 session `tool/call` 事件（`data.arguments` 为 JSON 字符串）；`listDrtBundlesSync` 结果。
- **对抗变体**：① 绑定 slug 不在 bundles（已删）时仍有唯一 bundle → 会不会误查别的 bundle；② 只有 1 个 bundle 且无写绑定（旧行为允许）；③ `cwd` 本身是 `drt_*` 目录；④ session 事件继承前缀（fork）。
- **oracle 来源**：`docs/contracts/run-forms.md` + guards 自查；测试 `tests/pack/guards/guards-effect.spec.ts` 同边界。
- **预算**：1 次进程内（非浏览器）脚本 or harness。

## SC-R2-06 Lead 窄工具端到端：review_record_verdicts / bundle_freeze_delivery

- **前置状态**：一份可冻结的 bundle（question.md §Decisions 有 HITL2 + review.md readiness PASS + readable.md + final.md）。
- **跨步动作**：调用 `bundle_freeze_delivery` → 得到 frozenFiles / presentFiles；再调用一次同 version → 必须 RT_VERSION_EXISTS；用 `version` 省略 → 自动 N+1；改 final.md 后 readiness 哈希不匹配 → 必须拒绝。
- **前端可见预期**：返回的 presentFiles 读者版居首；描述文字与 locale 无关（工具返回）。
- **领域真态**：`final/vN.md` 字节 = 冻结前 final.md；`final/readable-vN.md` 首段指针被改写为 final/vN.md；`final/brief-vN.json` 复制一致。
- **对抗变体**：① 已存在 vN 时拒绝；② 用 symlink 指 bundle / 越界 → fail-closed；③ readable 门 C 不满足 → 拒绝；④ readiness 是 v2 legacy → RT_READINESS_UNMET。
- **oracle 来源**：`docs/contracts/data-model.md` + `review-readiness.ts` + 盘上文件。

## SC-R2-07 语言切换 en：失败态 / 版本 / 状态标签可读

- **前置状态**：终稿页签打开（zh）。
- **跨步动作**：`settings/update` locale=en → 看 toolbar / 版本按钮 / 失效态 / 重试按钮文字 → 切回 zh。
- **前端可见预期**：英文字符串全有（不出现裸 key / 中英混排）；tab title = Report；`finalEmpty`/`finalUnreadable` en 文案在场。
- **领域真态**：locale setting 读回。
- **对抗变体**：en 下切版本；en 下 reload（持存）；en 下失败再恢复。
- **oracle 来源**：client-ui §4 + locale 双语文案门禁。

## SC-R2-08 reload / 新会话场景还原

- **前置状态**：终稿页签打开；随后 `page.reload()`。
- **跨步动作**：F5 → 看右栏是否恢复终稿页签 / 会话是否仍选中 → 若未恢复，记录入口 (读终稿门) 可达性。
- **前端可见预期**：至多回到可到达终稿的入口；不出现空白死路；不丢会话。
- **领域真态**：无写盘；session events 不变。
- **对抗变体**：在 studio 态 reload；在 claims 视图 reload；重新打开后是否记得旧版本选择（应回默认最新）。
- **oracle 来源**：data-model / client-ui。

## SC-R2-09 证据页签地址边界（`resolveSessionEvidenceAddress`）

- **前置状态**：终稿视图有 `[来源: evidence/...]` 链接；证据页签可打开。
- **跨步动作**：点来源链接 → 打开或检查证据 → 看 8 字段 / question list；用另一 session 的 `dsh-resource://` 地址（经 file 里写入恶意链）→ 必须不打开。
- **前端可见预期**：同会话 evidence 可读，跨会话地址被拒（无反应/不崩）。
- **领域真态**：`evidence/*.md` 盘侧内容与 UI 一致；地址的 sessionId 归属。
- **对抗变体**：`./evidence/...` / 带空白 / `../` 穿越 / 另一 session 全地址 / 绝对路径。
- **oracle 来源**：client-ui §2.6 + BUG-1106。

## SC-R2-10 状态机属性探索（reducer fuzz + 真浏览器差分）

- **前置状态**：`finalBundleReducer` 纯函数（零 IO）；真浏览器一份对照。
- **跨步动作**：随机/穷举 action 序列（doc-reset / load-start / load-succeeded / load-failed / mark-stale）→ 断言：epoch 不回退、failed 后无 data、loading 无 stale、ready 必须带 data；`mark-stale` 在非法态 no-op。
- **前端可见预期**：不出现「loading/failed 同时残留旧文档正文」的非法组合（由判别联合保证）。
- **领域真态**：无。
- **对抗变体**：晚到 load-succeeded(epoch 低于当前)；同 epoch 两个 succeed（后者覆盖）；doc-reset 后旧 fail 到达。
- **oracle 来源**：RE-61 `04` 属性探索 + reducer 契约注释。
- **预算**：进程内，秒级。

## 多样性的另一面：未列但已排队的补充

- 空/坏 `review/verdicts-rN.json` 与 claims 的 UI 投影（ClaimsAuditView）一致性。
- 无 claims 的 `核查清单` 空态（seed 已知）。
- 多 tab 同 bundle / WS 断连重连后 reload。
- 真模型 L4 不属本轮（不调模型）。
