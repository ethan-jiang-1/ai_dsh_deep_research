# Agent Note: 快照请求面 pin：工具 schema / persona 正文搬进可读侧车（团队通路的 keyless 回放 = 不做）

Status: implemented

## Problem

快照 fixture 的请求面此前把工具表与 persona 正文内联在事件流里，persona 单行 9 KB，B 层逐字全等的 diff 用肉眼无法审，评审只能相信「回放绿了」。约束有两条：fixture 必须仍是 vendor `llm-replay` 直接可吃的投影件，比对面不许削减；重录一次要烧真模型窗口并把 `codeAnchor` 重新钉一遍，不能把令牌化变成重录的理由。同时卡片假设的团队通路 keyless 回放，在真实派发形态下不成立：teammate 与 `subagent` 子会话在盘上同形，回放侧只能靠 first-call 序绑定脚本，而实测同一 step 会连发多个 teammate。没有这次收口，可审性只能靠人肉比对 9 KB 单行，团队回放则会以一条产品不走的顺序派发探针冒充本包的判断。

## Decision

**① 快照 fixture 的请求面改为 "令牌 + 可读侧车"（Q2 = 现在做，已落地）。**

- `request/header.tools` 存 `"{{tools}}"`、`system/message` 的 persona 正文存 `"{{system}}"`（形态对齐 vendor
  `@deepseek-ai/dsh-session-snapshot` 的 pinning 约定）；全文分别住 `tool-schemas.expected.json`（按
  `request/header.reason` 分键，2 空格缩进）与 `system-prompt.expected.txt`（正文 + 恰一个尾换行）。
- 声明入口 = `snapshot.json` 的 `cases[].pins`（路径相对场景目录）。日志里有令牌却没声明、或声明了却没有
  令牌被消费，两侧都 fail-loud——不存在"少比一块还能绿"的路径。
- **还原只发生在比较侧，vendor 回放不读侧车**：`restoreEvents` 不参与脚本派生，`llm-replay` 对令牌只做
  校验面物化，fixture 依旧是它直接可吃的投影件。代价要说清：入口在**开跑前**就校验基线完整性
  （侧车缺/陈旧 = exit 2「未跑」），所以 `--layers a` 也要求侧车在场——刻意的 fail-fast：抱着坏基线
  跑一次昂贵回放只会得到假绿或假红。
- **比对面不减**：B 层仍是"全部 `request/header` 逐字全等、工具顺序保留"，只是先在内存里把令牌换回全文。
  逐字比较的对象与不加 pin 时完全一致（红证见验证节第 7 条：改侧车里一个工具描述的一个字 → `B·headers` 红）。
- **不重录**：pin 是纯投影，从已人审的 5 份 fixture 用**同一个** `pinLog` 派生（录制器写盘时也走它），
  故 fixture 与侧车永远同代；这推翻了卡片立卡时"全量令牌化需重录 5 份"的假设。
- 侧车文件名用 `.txt` 承载 persona：`.md` 会把模型可见正文（含 `<path/to/image.png>` 这类占位符与
  markdown 语法）拉进 `md-links`/`md-anchors` 的文档面（实测：五种角色的同名 `.md` 一落地即 10 条"链接不可解析"假红）。
  文档门禁管文档，模型正文不该被当文档解析。
- 工具表侧车在 analyst / scout 两份完全相同（同 22 条）也不做共享：共享会让"改一个角色的 pin"变成
  隐式改另一个角色的基线；录制器按角色整份重写，重复反而没有漂移路径。

**② 团队通路的 keyless 回放 = 不做（Q1 = 不做）。**

- `spawn_teammate` 的会话树是**同组内的扁平独立日志**（header 带 `parentSession`/`origin:"subagent"`/
  `delegationDepth`），teammate 与 `subagent` 子会话在盘上**同形**（teammate 因 `composeFrom Lead` 反而
  `agentPreset:"lead"`）——回放侧无法用会话形状区分两条通道，只能靠 first-call 序。
- 真 run 的派发是并发 fan-out：实测一场 run 在**同一 step 连发 4 个** teammate（每个 child 在派发后 10–19 ms
  内建立、彼此相隔 65–147 ms），另一场 9 次 spawn 里有**两组各 3 次**落在同一 step。`llm-replay` 按 first-call 序绑脚本，并发下 child 的
  **首个模型调用**顺序不受派发顺序保证，正是 vendor README 标注的非确定区。
- 因此可做的只剩"单次顺序派发"的探针形状——那是产品不会走的形状，且它证明的是 vendor 管道
  （vendor 自己的 `snapshots/web/subagent-conversation` / `subagent-fork-schedule` 已覆盖），不是本包的判断。
- 本包对 Team 通道真正拥有的两件东西各自已有家：**guard 政策**（谁能调 `spawn_teammate`）由
  [guards-effect](../../../tests/pack/guards/guards-effect.spec.mjs) ⑤ keyless 直测；**prompt/技能**（什么时候派）
  是模型行为，回放重演的是已录的派发决定、无法证明模型会不会派——那由真模型档
  [team-preflight](../../../checks/smoke/team-preflight.e2e.mjs) 承担。Team 机制行本身归 vendor
  `agent-team-profile` 层，本包 `cordis.patch.yml` 明确不声明。

## Alternatives considered

- **重录全部 5 份再令牌化**（卡片原文的假设）：令牌化不产生新信息，只会多烧一次真模型窗口并把
  `codeAnchor` 重新钉一遍；派生 + 反证（fixture 与侧车互为规范派生）已能证明同代。
- **只把 `tools` 抽出去、persona 保持内联**：persona 单行 9 KB，`B·persona` 的 diff 同样不可审——"可审"
  只解决一半等于没解决。
- **`system-prompt.expected.md`**（与 vendor 同名）：见决定第 6 条，落进文档门禁即 10 条假红。
- **让回放侧也读侧车**（先把令牌展开、再把展开后的日志喂给 llm-replay）：那是把 pin 变成回放的前提——
  侧车坏 = 回放跑不起来。现状是 vendor 回放不读侧车，只有入口的基线前置校验与 B 层比较依赖它。
- **在 fixture 里存令牌 + 摘要（digest）以"防篡改"**：能防的只是"改了侧车没改 fixture"，而同时改两处
  与直接改内联 fixture 等价；真正的防线是 B 层对着 live 逐字比 + 侧车 diff 可审，digest 只增一层会腐烂的副本。
- **把团队回放限定为"顺序委派"场景**：见决定 ② 第 3 条——为一条产品不走的形状建永久 CI 面与真模型录制。
- **用 `team-preflight.e2e` 顶替 keyless 证据**：它需凭据（dev-only），而"谁可以调"已 keyless 覆盖；
  两个问题各有 owner，不该互相冒充。
- **给 checkjs 棘轮上调 1 条**（新增测试件的类型诊断）：棘轮只降不升，诊断是行为修掉而不是放宽。

## 判据形状

- **权威输入**：`snapshot.json` 的 `cases[].pins`（声明）+ 盘上两份侧车（`tool-schemas.expected.json` /
  `system-prompt.expected.txt`）+ fixture 里的 `{{tools}}`/`{{system}}` 令牌。写入者 = 录制器的 `pinLog`；
  读取者 = `loadReplayScene`（形状/落点）与 `snapshot-replay.entry`（还原后才交给 B 层比较）。
- **缺**：令牌无对应 pin → `restoreEvents` throw（入口 exit 2，不留部分还原）；声明在而侧车缺件/不可读 →
  加载期 exit 2；`request/header` 缺 `reason` → 抽取期拒绝（无键无法声明）。
- **非法 / 互斥**：同一 `reason` 两份不同工具表、多条内容不同的 system-prompt、半令牌化日志、非数组工具表
  → `pinEvents`/`restoreEvents` 直接 throw；侧车声明了却没有令牌消费 → throw（"少比一块还能绿"的入口）。
- **反证**：fixture 手改一行 / 侧车换 compact JSON / persona 侧车缺尾换行 / 声明里删一个 pin → 各自红
  （[replay-pins.spec](../../../tests/run/harness/replay-pins.spec.mjs) 头注有逐条配方）；live B 层改侧车一个字 →
  `A` 仍 PASS、`B·headers` FAIL。
- **旧形态退场**：内联工具表不再是入库形态（无声明即被"fixture 与侧车互为规范派生"咬住）；没有"回退成内联"的
  合法路径——`case.pins` 在任何 case 上消失都会让该用例红。
- **边界**：本判据只证形状/同代/无孤儿与"还原无损"，**不**证侧车内容可信（见 §环境状态）。

## Verification

1. `pnpm verify` 全绿（含 `md-links` / `backlog-liveness` / `staged-change-pairing`）。
2. `pnpm test` 全绿：spec 车道 1848 / checks 车道 312（新增 [replay-pins.spec](../../../tests/run/harness/replay-pins.spec.mjs) 6 例 + 场景声明 pin 形状 1 例）。
3. 测试件 `checkJs` 棘轮：673（基线 673，**未升**）；新件零诊断。
4. 语料面：令牌化后的 5 份 fixture 仍被真 `parseSessionLog` 读通（[session-fixture-corpus](../../../tests/contracts/session-fixture-corpus.spec.mjs) 绿）——
   pin 只改存储形状，不改投影件世代。
5. **真回放 A/B**（`source tools/env.sh && node checks/smoke/snapshot-replay.entry.mjs --read-only --layers a,b`）：
   5 场景全 PASS，含 `B·headers`（还原后的 29 条工具表 vs 实得装配逐字全等）与 `B·settlements`（1/1；scout 5/5）。
6. 形态反证 4 条（实跑，先红后绿；配方逐条写在 [replay-pins.spec](../../../tests/run/harness/replay-pins.spec.mjs) 头注）：
   fixture 手改一行 / 侧车换 compact JSON / persona 侧车去掉尾换行 / 声明里删掉一个 pin。
7. **live B 层红证**：把 lead 的 `tool-schemas.expected.json` 里一个工具描述改一个字 →
   `A 回放通路` 仍 PASS、`B·headers` FAIL（点名首个差异 @484）→ 还原后复绿。证明"还原后逐字比"没有变松。
8. **C 渲染层同批实跑**（`--layers a,b,c`，真 Chromium）：scout 的 C0–C5 全 PASS（6/6 调用锚挂载、1 卡 · 2 行与 `ui.expected.md` 逐字一致；只读档未重写金标准）。未跑：无——A/B/C 三层均实跑。

## Consequences

- 体量：fixture 388 KB → 273 KB（−30%），侧车 +150 KB，合计 424 KB（+9%）。pin 换的是**可审性**，不是体积
  ——compact JSON 变 pretty-print 必然多出空白。
- Q1 的证据取自 dev home 的会话日志（`runtime/harness-home/sessions/`，gitignored、非长期证据）；重查方法 =
  按 `parentSession` 找 child、按 `tool/call.name === "spawn_teammate"` 统计同 step 派发数（卡上有实测数字）。

## Related

出处 = 推敲卡 [2026-11-30-team-replay-and-fixture-sidecar](../../../_backlog/_archived/settled_issues/2026-11-30-team-replay-and-fixture-sidecar.md)
（Q1 = 团队回放用什么键 / Q2 = 令牌化改谁）；承接 [DSH 测试策略 gap 收口](./2026-11-30-dsh-test-strategy-gap-closure.md) 的 R4 两项。
格式与判据的消费侧正本 = [snapshots/README](../../../snapshots/README.md) §请求面 pin；Q1 的重议条件 = [_backlog/triggers.md](../../../_backlog/triggers.md)。
场景证据层本身的选型理由仍在 [snapshots 落地](./2026-10-09-snapshots-adoption.md)（本 Note 不改它，只改 fixture 的存储形状）。
