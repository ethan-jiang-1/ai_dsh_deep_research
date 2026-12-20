---
topic: 2026-12-20 classics 探索批（BUG-856–888）复盘与提前防范
intent: 解释 33 个 P0/P1 为什么能在既有全绿测试上集中被发现，并按杠杆排序下一笔预防投资
---

# 2026-12-20 classics 探索批复盘：33 个 P0/P1 的「找到」与「防住」

## 先看结论

- 这一批共 **33 张（11 P0 + 22 P1）**，来源是 **contract 19 · audit 9 · toolchain 5**，**runtime / e2e / gate 都是 0**。也就是说，原有 397 个测试文件、3,000 多个测试与 `verify` 全部是绿的，没有一个是被现有门禁拦出来的。
- 发现本身很快：2026-12-19 22:35 → 23:03，约 **28 分钟**，用两份 classics 手册（Tests-as-Data / 动态验证）拆成 8 个 Charter 后直接读源码、写临时 PoC；修复、归档、全量回归与门禁收口则跨了 **10 个 goal round、约 6 小时**。找到便宜，修好和防住才是成本。
- 33 个不是 33 种独立疏忽，而是反复踩在 5 类结构上：**同一条语义有两份实现**、**门禁相信被审对象的自述**、**状态机只测正常出口**、**测试替身代替生产装配**、**身份/作用域 key 少一维**；外加 0.3.0-rc.4 升 pin 后的 **vendor 接缝漂移**。
- 这五个方向在上一次质量架构升级（[2026-12-05 Note](../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md)）与此前的探索里已经被点过名；但上一轮发现报告只停在对话里，没有写进 `_backlog/research/`，也没有变成有 owner 的资产。**这轮最大教训不是「再想几个点子」，而是「把已经知道有用的测试思想变成常备资产」**。
- 修复提交 `161e5008` 新增了 85 个 `test(...)` 断言（59 个既有测试文件），但**没有新增一份通用 harness、没有新增测试文件，唯一新通用 helper 是 `checks/lib/gates/bundle-path.ts`**。现在的守卫都长在具体 bug 上；下一种同类输入仍可能换一个文件重新长出来。

## 一、这轮发生了什么（可量事实）

| 维度 | 事实 |
|---|---|
| 发现窗口 | 2026-12-19 22:35 → 23:03（约 28 分钟）；先读 classics 输入，再按 8 个 Charter 读合同、读源码、跑 `/tmp` PoC；未改仓库 |
| 结果 | 33 张 bug 卡：11 P0 + 22 P1；另主动剔除 2 个初筛假阳性 |
| 来源 | contract 19 / audit 9 / toolchain 5；`runtime` / `e2e` / `gate` 各 0 |
| 修复窗 | 2026-12-20 00:15 → 06:11，10 个 goal round；全量 `verify` 绿、`pnpm test` 397 files / 3,112 tests 绿 |
| 提交 | `161e5008 fix: resolve 2026-12-20 bug batch BUG-856–888`：199 files，+5,571 / −1,902 |
| 回归投入 | 59 个既有测试文件被改，85 个 `test(...)` 新增；**0 个新测试文件、0 个批量差分/负控 harness** |
| 全新通用 helper | 仅 `checks/lib/gates/bundle-path.ts`（其余是逐 bug 修复或卡片/台账） |

**读法的边界**：以上统计来自本次会话日志、`git diff HEAD^ HEAD` 与 33 张归档卡；未对 33 张卡再做独立复现，也不把「28 分钟」当作可复制的承诺——它是「先读合同 + 带对抗视角」的命中率证据，不是速度指标。

## 二、哪些思路真的高产（保留）

1. **先读合同和 vendor，再写 PoC；不先改代码、不先加回归。** 33 张只有 9 张来自 `audit`，19 张来自 `contract`；最快的命中方式是拿一条不变量，从公共入口构造最小输入，直接把“它声称会拦”和“它实际做了”摆在一起。
2. **差分/双投影比再加几组正常样例有效。** 解析器 vs 执行器、discovery vs policy、live 投影 vs 冷恢复、UI 投影 vs 底稿事实，一次能抓出整族（858/859/863/867/869/870/879/880/882/886/887）。
3. **门禁反向对抗。** 不只用坏 JSON 测“坏输入会红”，而是写**合法形状、恶意语义**的 bundle：`protocol.gates` 自豁免、`counts.critical>0` 仍写 PASS、`sha256:null`、占位符路径、跨 run 的 Critic 会话。只测“长得坏”的输入永远抓不到这些。
4. **把真实 DSH 类型、规范事件样例当 oracle，而非手写影子 Stub。** 两套真实 bench（`dsh-client-bench-helpers` / `dsh-host-bench-helpers`）和 4 套 fast-check 状态机，让“把过时假设写进测试”这一类错误更快能被看穿；但还不够覆盖装配和生命周期（见下）。
5. **逐 bug 红证→绿证→守卫本身有效。** 每个 `fix-evidence` 都带可复跑的 red/green；守卫台账与 asset ledger 的双向对账能防“只翻状态、不修代码”。这套成本应保留，但它只是“别复发”，不是“别发生”。

## 三、为什么旧绿灯没有提前拦住

### 3.1 同一条语义，两份实现（同源缺失）

这是本批最高频的类：**guard、reader、writer、discovery、policy、vendor loader 各写一份规则**，常规样例都过，边缘输入相差一个字符就分成两条路。

- 路径：`validatePresentGuard` 与 `tool-present` 的 cwd 分裂（858）；祖先目录含 `drt_*` 时所有者判断反转（859）；Windows 的 `~\`、盘符与 `finalPathOfWithin` 三处不一致（879）。
- 命名/读取：`htmlViewNamesOf` 认大小写不敏感的任意 `.html`，`artifactPolicyOf`/`readPolicyOf` 只认 ASCII 正则（886）；`method-library` 的写边界用 `/^##\s/m`，parser 用 `parseMethodHeading`（880）；`findSessionLogFile` 没用上游的 `encodeSegment`（883）。
- URL/网络：`fetch-fallback` 的 IPv6/6to4/双尾点/userinfo 与白名单边界（869）；socket isolation 丢 `redirect` 与 `/v1/tools/*`（870）。
- 凭据：doctor 自己写的 YAML/env 解析器与 `credentials-local` 的 version/permission/加载链漂移（882）。
- 前缀/大小写/去重：`secret-scan`、`path-hygiene`、`schema-scan` 的 `.md`/`.HTML` 大小写与后缀面（868）；sidebar 的 `winnerBySlug` 只按 slug，没有把 cwd 拼进 key（887）。

**教训**：这类不该靠“再小心一点”。只要有两条独立的正常化/判定路径，就迟早有人忘记把分支补在另一条上。先做**同源 helper + 同输入差分表**，比再写一份语义散文更快。

### 3.2 门禁与审查把「被审对象的自述」当事实

`protocol.gates` 的声明可被被测 bundle 自己写（862）；`delivered.json` 的 `sha256:null` 绕过防篡改（864）；PASS 的计数可以和 critical/unverified 非零并存（872）；deliveryGate 被 `question.md` 的模板句或否定句“宽泛命中”（873）；`runTypeFromQuestionText` 用全文子串/代码块内容（874）；`checkEvidenceThreshold` 的偏差过滤是 100% 死代码（875）；`verdict-audit` 只验非空 `parentSession` 即可跨 run 重放（876）；`hitl-answer` 忽略 `readiness.json`（877）。

**教训**：一个安全的测试不是“好输入绿、坏输入红”，而是**攻击者拿着完全合规的 schema 想骗过时也必须红**。这需要对抗语料和 mutation negative，不需要更多正向断言。

### 3.3 状态机与异步资源只测了正常出口

- `TOOL_OUTCOME_UNKNOWN` 是崩溃恢复的“结果未知”，但两个 HITL 折叠器都把它当终态（884）；同一类 `user/message` 中 time-context、guard、子代理通知也会清空 pending。
- 失败写入仍留下 `writeSlug`/协议锁（884）；重开但已停止的会话 `reopenedAt` 优先级压过 `isLiveRunning`，永久转圈（884）。
- clean-end 的 re-subscribe 没有退避和上限（888）；stream store 的 rejected `next()` / `activeEntry.error` 抛错前不 cleanup，`for await` 不会自动调用 `iterator.return()`（888）。
- `hasTitle` 在合法标题真正 push 前就置位（883）；`sanitizePatch` 的空对象校验永远走不到（883）；`final/` 缺目录或仅路径回执绕过 dangling（887）；`finalMissing` 下 delivered 徽章还亮绿（887）；`brief-status` 恒读 `htmlViews[0]`（886）。

**教训**：每条会变状态的路径都必须有 `正常帧 / 空 / 缺 / 读失败 / 格式错 / conflict / unknown / abort / cleanEnd / dispose` 的**终态矩阵**；`finally` 里“资源回零”应是一个可断言的基线，不是祈祷。

### 3.4 测试替身代替了生产装配

- `ResearchFinalTab` 的 `follow` 是可选注入，`apply.ts` 唯一漏了一行；组件单测手工把 `follow` 传进来，永远看不见生产里它永远 undefined（885）。
- `ResearchHeaderPill` 折事件时漏 `{ cwd }`；`apply.ts` 没传 follow；startup 用同步 `ctx.get('sessionController')`，真实 Cordis 里服务还没 `provide`（861）；`reconcileColdSessions` 的 `getProjections` mock 里顺手写缓存，掩盖了真实只读调用不落 `sessionProjectionCache`（881）。
- 更早的测试甚至写死了错契约：`credentials-status.spec.ts` 曾断言 `$DSH_HOME/.env` 不在加载链（882）；`BUG-771` 的旧测试曾断言“重开但没在跑应当 ongoing”（884）；`hitl-fold` 测试里的 `user/message` 不写 `source`（884）。

**教训**：一个只在测试里成立的世界，越绿越危险。**装配边界（slot inject、Cordis plugin、真实 vendor parser）至少要有一次由生产入口自己驱动的测试**；手传 props 的组件单测可以留，但不能是“功能存在”的唯一证据。测试断言过旧契约时，把它当作新 bug 的线索更正，不要为了让修复过绿而只加一个旁路。

### 3.5 身份 / 作用域 key 少一维

- sidebar：同一个 `slug` 跨工作区只是 `slug` 相同，不是同一份报告（887）；必须 `cwd + slug`。
- 角色：Critic 身份不是加载过的 skill 名或 teammate 名（857），只能是 preset；Host 平面 `tool-present` 不是“只有工具名存在”就算可用，还要 preset/根会话约束（860）。
- 继承：fork 的 `isSeeded`/`rewind` 是副本，不能抢原报告；`reopenedAt` 是事实，不是运行态；`composedPreset` 是选择后的当前事实，header 里的旧 preset 不能覆盖它（881/884/887）。
- `agent-preset/selected` 这样的“把人换岗”的事件缺监听，会让 team/mode 污染继续（881）。

**教训**：先问“这个 key 由哪些 scope 共同组成？谁是 canonical identity？”再写 `Map`、guard 或去重。单一维度（slug、名字、路径字符串、旧 header）都不够。

### 3.6 vendor pin 升级后，旧假设没有逐条对账

0.3.0-rc.4 的 `Workspace.id`、`TOOL_OUTCOME_UNKNOWN`、`user-questions` 投影、`sessionProjectionCache`、`$DSH_HOME/.env` 加载链、`agent-preset/selected` 都是带有真实语义的接缝。doctor、startup、projection 仍按旧版旧假设实现，于是 **881/882/884/887** 这一组跨面 bug 都不是本地打字错误，而是「vendor 对，pack 仍在按记忆写」；`session-log-fallback` 也自己复制了 vendor 的 `encodeSegment` 规则（883）。`vendor/dsh` 里本来就有可取用的 parser / 投影函数 / 规范事件；不直接拿它当 oracle，只是多搞一份漂移的副本。

## 四、预防候选（按严重度 × 杠杆排序）

> 这些是**建议**，本轮不抢立项、不改现有门禁。每项的「完工」都应是可执行资产，而不是再写一条原则。

### C1（最高，P0 类）：Judge 负控语料库

- **针对**：3.2 的自证、宽泛匹配、死校验、跨 run 重放；本批至少 9 张卡命中同一族。
- **最小落点**：`tests/fixtures/` 里一张「合法形状、恶意语义」的攻击样例表，接到 `evidence-audit-core`、`verdict-audit-core`、`protocol-audit-core`、node-gate/readiness、`acceptance-check`、`secret-scan`、`path-hygiene` 的真实评价入口。每行写 `attack → 期望红的具体 finding code`，并带一条正常样本作负控。样例先从本批 862–877 各取一个。
- **验收**：攻击在旧代码上确实拿到 pass/空问题（可回放 `d318a03c`），新语料下必须红且指出原因；删掉对应分支或把 boolean 放宽后，至少一条 mutation 击杀。不要只断言 `problems.length>0`。
- **为什么排第一**：这些 bug 位于交付/审查/收钱的 judge 面，一条假绿就是 P0；一张共享数据表能覆盖多个门，不存在再写一套慢 E2E 的成本。

### C2（最高，P0 类）：ParseGap 差分表 + 每类语义唯一 owner

- **针对**：3.1 的全部同源/跨平台/编码边缘；P0 与 P1 都密集命中。
- **最小落点**：按领域建极小的 table-driven fixture（路径 vs `vendor/dsh` 的 `fs-local`/`session-persistence-jsonl` 真函数；URL vs `fetch-fallback` 的同一 URL parser；文件名 vs 发现和 policy 的两个调用面；事件来源 vs `userQuestions` 投影）。每行同时调用 guard 与真实读取/执行 helper；能 import vendor 原语的地方直接用真的。路径/文件名/URL 只保留一个导出的规范化 helper，新的正则不再自建一份。
- **验收**：同一输入在 `guard`、真实 reader/writer 和 vendor oracle 三边上做出可解释的同一决定；Windows 分隔符、大小写、非 ASCII、symlink、`..`、`..` 祖先、`drt_*`、路径前缀、`#`/引号、控制字符都要有行。任何一份新发现的“另一条解析路径”在合并前必须同时补 guard 与 executor 两侧。
- **为什么排第一**：攻击绕过的入口几乎都在这里，而且同一机制可以一口气复制 10 个文件；复用现有测试基础设施，成本中等。

### C3（P1）：生产装配的 wiring 测试

- **针对**：3.4；`follow` 漏注（885）、`cwd` 漏传（885）、异步 `ctx.provide`（861）、mock 代替真实 cache 写（881）。
- **最小落点**：在现有真实 bench 上，对每个 slot 注册调用其**真实 `inject()`** 并断言关键能力函数非 undefined（`browser-plugin.spec.ts` 的 ① 已经有 `slots.entries(...).find(...)` 这种入口）；对 host boot 用真实 Cordis `ctx.plugin({inject,...})` 在**晚于 apply** 的 `ctx.provide(...)` 下验证触发器；仍保留 `ResearchFinalTab` 单测，但不要手工补 `follow` 后把它当生产证明。
- **验收**：从 `apply.ts` 删掉一行 `follow`/`cwd`/`finalAvailability` 注入，至少一个真实装配测试红；从 `inject` 列表删 `sessionController`，至少一个晚挂服务测试红。若某注入依赖真的可缺省，必须写明缺省时该功能不承诺什么，而不是让它静默永远是空。
- **为什么不只是补类型**：`follow?: Follow` 这种 optional 类型无法表达“有 follow 才有 UI”；生产装配测试才是行为证据。

### C4（P1）：异步生命的终态矩阵

- **针对**：3.3；`cleanEnd` 无上限（888）、rejected `next` 泄漏（888）、失败 write 不回滚（884）、冷启动缓存不落盘（881）。
- **最小落点**：一个可复用的「异步资源账本」测试 helper：对每个 stateful helper（`session-stream-store`、`watch-method-mutations`、watch delivery/coach、useStatusFeed 的 scan）逐次喂 `normal frame / clean end / throw while waiting / throw after queue / abort / dispose / late frame`，断言 `activeCount`、`AbortSignal` listener 数、timer 数、订阅数都回到初值。对纯状态机用 fast-check 生成交错序列；对重试策略用 fake timers 断言次数上界和退避。
- **验收**：加入一个重复 clean-end 流后次数有界（当前 BUG-888 的 71 次空转要能被新测试直接拒绝）；把 cleanup 移出 error 路径会红；`for await` 抛出后不调用 `return` 的路径仍归零。这个 helper 也应覆盖 `watchCoach`/`watchDelivery` 等旧 watcher，避免只修到本批点名的两个。
- **收益**：让“流结束、抛错、取消、换代、HMR”也成为一等公民，而不是每轮靠 context 记忆。

### C5（P1）：vendor 接缝 parity（随 pin 升级必跑）

- **针对**：3.6；新的 `Workspace.id`、`TOOL_OUTCOME_UNKNOWN`、`agent-preset/selected`、`sessionProjectionCache`、credentials 加载链。
- **最小落点**：把 `bumping-vendor-pin` 的说明落成一份 seam 清单（路径对+谁消费）和可直接 import 的 vendor 纯函数对照测试：`parseCredentialsDocument` ↔ doctor 的 credential 判据、`applyUserQuestionEvent` ↔ 两套 HITL fold、`encodeSegment` ↔ session-log-fallback、workspace create 的绑定语义 ↔ startup. 优先用 `tests/vendor/*.vendor.spec.ts` 或现有 pack tests；不要复制一份 vendor 规则来阅读。能做成“vendor 的同一输入产生同一状态/错误码”的就做成 parity test。
- **验收**：下次改 pin 时，对同一批 seam 输入运行；pack 仍按旧版语义时就红。先做本批命中的 5–6 个接缝，再扩到 title/compaction/events。
- **测不到的**：异步生命周期文档不能只靠 pure parity，见 C3/C4；parity 不能替代它们。

### C6（P2）：scope/identity 的一维一票矩阵

- **针对**：3.5；`winnerBySlug` 漏 cwd、critic 靠名字/skill、host tool 泄漏到非 Lead、subagent 递归。
- **最小落点**：为每个 `Map` 去重 key、角色/授权判定、会话/报告归属，列出完整 tuple：`cwd × slug × parentSession × origin(seed/rewind) × preset × delegationDepth`，每格至少一行测试；不要只用“正常 session”当通用样本。已有 `host-projection`、`sidebar-partition` 的用例可以扩，不要复制一整套机。
- **验收**：把 cwd 从 dedupe key 去掉 → 同 slug 两工作区测试红；把身份判定换回 loaded skill/name → Critic 测试红；把 host 根 bundle 的 `tool-present` 留回 → 非 Lead root 挂载测试红。
- **提醒**：这一项很多可以用 C2 的同一张表/同一个 helper 覆盖，别为了票数单开另一套框架。

### C7（流程，成本最低）：`retro` 的出口必须是一张有 owner 的资产卡

- **事实**：发现结束时已经总结出 6 个盲区（ParseGap / gate 负控 / Real Cordis / capability matrix / vendor seam / stateful model），但当时只留在对话总结，没有 `_backlog/research/` 题名页，也没有 issue/bug owner；下一批还是靠同样的手工猎杀。`find -> 记卡 -> 修 -> 全绿` 之后，**没有一步负责把猎杀方法变成测试**。
- **做法**：每轮探索/复盘结束前，同一事变里落一份 `_backlog/research/<slug>/`：保留 6 个候选、给每个标 `class / evidence / suggested owner path / acceptance`；其中最多 1–3 个进入 issue 或直接做小切片。以后再探索时，先重读这一页，再决定复用哪张表，而不是重想一遍。本文（`classics-batch-retro`）就是这份资产的第一版。
- **判据**：下次回顾能回答「哪条候选已经变成可执行测试、哪条没做、为什么」；不是再收集更多“需要注意”的散文。AGENTS.md 已有足够多的原则，别再把这类内容塞进常驻上下文（每次 turn 都要付费，还很可能只是 no-op）。

## 五、若只做一件事

把 **C1（judge 负控）与 C2（ParseGap 差分）做成两个共享数据表**，并把它们纳入现有 Vitest 车道；其余 C3–C7 顺次。理由：
- 本批 11 个 P0 中至少有 6 张（858/859/862/863/864/865）直接落在这两类；它们也是“同一条不变量多份实现”的集中地。
- 可复用的样例是 33 张归档卡的「最小输入→错误事实」；不需要发明新框架。
- C3–C5 更接近长期保险费，投入大一些；C7 是让以后的回顾不再蒸发，先做成本最低。

## 六、不建议做的事

- **不把 6 条原则再抄进 AGENTS.md**。根 `AGENTS.md` 已经很长，常驻文本的成本每轮都付；若它是机械可判的，写门禁/测试；若只是判断力，给 review agent 一条「新 guard 必须有反向输入、新状态必须有失败终态」就够，且要能被例证。写成口号不会改变行为。
- **不为 33 张卡各开一个独立测试框架/慢 E2E**。85 个新 test() 已经证明逐条回归写得出来；缺的是共享差分/负控/终态 harness，不是再来一层逐 bug E2E。
- **不新增“门禁数量/覆盖率百分比”式的虚荣指标**。本批证明绿≠不假绿；看的是「同一攻击在旧代码会红吗、删除 guard 会红吗、真实装配下还在吗」。
- **不把 `config` 里的“风险登记”当资产**。`research/README` 的消费者与产出的卡必须可被下一位 agent 找到；只有读得到、跑得动、会红的文件才算预防。

## 七、证据锚点

- 归档总账：[fixed_bugs README](../../_archived/fixed_bugs/README.md)；本批卡片 33 张，`BUG-856`–`BUG-888` 的 `## 修复落地`、`json fix-evidence` 与 guard ledger 全量对账。
- 发现时的方法与 6 个盲区：本会话 2026-12-19 23:03 的主报告（33 条、8 Charter、2 假阳性已剔除）；本文将其可复用部分收拢为上面的 C1–C7。
- 既有质量架构：[2026-12-05 quality-architecture v2](../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md)、[旧 bug escape postmortem](../../_archived/research/exploratory-bug-escape-postmortem/README.md)、[testing 合同](../../../docs/testing.md)。
- 具体相冲的代码对与最小输入：对应 bug 卡的「抓法 / 根因 / 修复落地」已逐条保存（如 [BUG-886](../../_archived/fixed_bugs/BUG-886-final-html-view-unreachable-in-studio-and-policy-split.md)、[BUG-887](../../_archived/fixed_bugs/BUG-887-inbox-hub-sidebar-status-drift-on-version-and-workspace.md)、[BUG-888](../../_archived/fixed_bugs/BUG-888-method-watcher-clean-end-loop-and-stream-store-subscriber-leak.md)）。
