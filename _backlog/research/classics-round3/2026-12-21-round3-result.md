---
topic: 2026-12-21 classics 第三轮探索结果：35 张新缺陷的分布、命中面与复用方法
intent: 收口本轮探索：列出 BUG-910–944 的分布、按 charter 的命中、可复用方法与空假设面
---

# 第三轮探索结果（BUG-910–944，35 张：P1×16 + P2×19）

> 2026-12-21 用户直派修复：35 张已全部修复归档（见 [修复计划](2026-12-21-fix-plan.md)）。

## 结论

- 35 张卡（无 P0），来源 contract 26 / audit 6 / toolchain 3；全部可复跑 PoC（`runtime/classics-round3/<hunter>/`）。
- 命中面最高产的三类：
  1. **上一轮修复的残余 / 新回归**：BUG-913（BUG-909 漏的第 7 个 follow 消费者 `ResearchStatusTitle`）、
     BUG-925（BUG-909 重订拿到 50 条尾部快照，整体替换 events 使更早 HITL ask 消失）、BUG-929（BUG-903 只修
     run-state，research-projection 仍折叠继承前缀）、BUG-932（BUG-892 的 markdown mask 未迁移到
     `parseMethodSection`）、BUG-940（BUG-852 第 4 个消费面 `selectRecentRuns`）、BUG-941（evidence-audit 的
     quote 节扫描未掩码）。
  2. **同一事实的两份 reader / 投影分叉**：BUG-914（planGate factsOf 缺 deps）、BUG-916（review-contract 把 gap
     卡当有效证据）、BUG-918/919/920（doctor vs startup/vendor）、BUG-938（inbox vs sidebar）、BUG-939（start-card
     计数 vs runs-catalog）、BUG-943（cold snapshot 的 preset vs durable selected）。
  3. **pending / 并发 / 陈旧快照窗口**：BUG-930（保存预检在途时 selectMine 丢弃草稿仍派发保存）、BUG-931（保存
     pending 期间编辑被结算吞掉）、BUG-934（DefaultsPanel 连点丢 family）、BUG-935（专注阅读返回丢 scrollTop）。
- 其余：markdown 围栏冒充结构（BUG-910/911/912/932/941）、门禁空跑/路由漏 owner（BUG-922/923/924）、其它
  解析/投影/授权边角（BUG-915/917/921/926/927/928/933/936/937/942/944）。

## 按 charter 的分布

| charter | 命中卡 | 备注 |
|---|---|---|
| lead（跨面 + 预判方向） | 910–913, 941 | verdict-audit topic fence、strategy hasWave fence、auditCriticalCount fence、活标题 clean-end、evidence-audit quote fence |
| R3-C1 UI 交互与状态机 | 934–937 | DefaultsPanel stale patch、专注阅读 scroll、graph followError、evidence feedback timer |
| R3-C2 方法库并发与文件事务 | 930–933 | preparing 窗口、pending 编辑丢失、围栏方法节、畸形重名默认 |
| R3-C3 doctor / startup / settings / profile | 918–921 | workspace 同判、profile 名、空白 env、semver 空格/build |
| R3-C4 工具链门禁自身 | 922–924 | dist-manual 锚点 -1、源手册缺席、pre-commit owner 路由 |
| R3-C5 事件折叠与投影 | 925–929 | follow retry 尾部快照、null data 抛错、rerun kind 大小写、.MD 引用、seeded fork projection |
| R3-C6 run 门禁 / plan / evidence | 914–917 | planGate deps 假红、matrix 重复计数、gap 卡覆盖、brief 静默强转 |
| R3-C7 content / presets / guards / host | 942–944 | 嵌套 drt_* owner 重置、cold snapshot preset、present 顺序 |
| R3-C8 workspace / sidebar / inbox / titles | 938–940 | migrated coach 收件台漏、drt_ 前缀计数、StartCard seeded fork |

## 空假设 / 未发现（本轮实际查过）

- UI：`onSelectVer` 选旧版本后再点 latest 不自动 follow、`requestedStatusView` 跨 tab 消费、`confirmRename`
  未编辑回车持久化占位标题、`ResearchHeaderPill` 磁盘回执 effect 重复读（性能）、session switch 一帧旧态、
  `QualityRadar`/`ProtocolCard` 选中态跨 session —— 都判为语义可辩或不可达，未入卡。
- 事件/门禁：`toolArgPathsOf` 数组分支、run-context EOF join、protocol decoder vs template、askKind parity、
  `team-members` 的 lastTurnCompleted 来源、claims 重复 id、stream-failure 顺序、readiness 优先级等 —— 判为不成立。
- doctor：settings merge/BOM、profileBundles 非字符串、installed files 列表、dump-config 正则、encodeSegment
  等价、install-anchor 路径、dsh-home 归一 —— 未发现新分歧。
- toolchain：`--only` 解析、`isGateActive` 全枚举、`NO_CASE_GATES`、trackedFiles 空语料、md-utf8-newline CRLF、
  render-docs-reference 的 `--check` 拼错、runtime-clean / run-driver round-2 修复 —— 未发现可复现新缺陷。
- content-guards：路径/symlink fuzz、manual 过滤、fetch-fallback URL/IP、workflow depth、moved workingDirectory、
  present readiness 无 review 等 —— 未入卡。

## 证据落点

- PoC：`runtime/classics-round3/{lead,ui-state,method-lib,doctor-startup,toolchain,events-fold,run-gates,content-guards,workspace-ui}/`
  （gitignored；每张卡的「复现」节给了可复跑命令）。
- 每张卡：`_backlog/bugs/BUG-910…944-*.md`（status 排查中，未修）。
- 各 hunter 报告：`runtime/classics-round3/<hunter>/REPORT.md`。
- charter 计划：[2026-12-21-charter-plan.md](2026-12-21-charter-plan.md)。
