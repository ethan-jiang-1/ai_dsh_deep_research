---
status: 已修
severity: P2
opened: 2026-11-30
---

# BUG-491：lead 在静默自主区反复播报进度，违反本包自己的两点交互纪律

> 立卡：2026-11-30 ｜ 状态：已修 — 静默区播报零容忍：SKILL §5 改可执行禁令 + silent-zone-audit 入门禁；真实 bundle --require 红控 7 条逐字命中、17 例 spec + 四条变异红配方、L1/L4-lite/discipline-probe 六场景绿。判据③（下一场契约日后 run 播报=0）未发生，如实记为残余；存量 13/260 会话按契约日断代不追改（去向：none — 类级规则住 docs/testing.md 判据⑦ + 门禁头注，审查：agent — 交付自审七问 + 变异红证）（2026-12-01）
> 已修前置 = 下一场契约日后真实 run 的静默区播报为 0（2026-12-01；见 ## 修复判据）｜严重级：P2
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（会话 `session-71b2cce3-d57e-494f-8c1d-d6f36c8f0977`，
> research-workspace 组）——用户在 GUI 观察 lead 会话，原话反馈「反复颠颠倒倒地说了半天他才往前走」。

**症状：** HITL1 计划确认落地（23:06 CST）到 HITL2 交付审阅卡（次日 00:10）之间的**静默自主区**内，
lead 的**每个**回合末尾都带一条用户可见进度播报（立卡时记到 3 条；run 继续后 turn 4/5/6 又各添——
终局点数 **7 条**，含 turn 6 的两条）。后台 subagent 每完成一个就唤醒一个新回合、再播报一次收尾。
用户侧观感 = 聊天流被"还在等"刷屏而研究看似没动。

| 时间（CST） | 播报原文 |
|---|---|
| 23:19:16 | 「正在等三路 analyst 的证据卡回仓（T1/T2/T3 并行 + 前提校验）；回来后我直接进综合，**不再打断你**。」 |
| 23:23:43 | 「三路取证仍在回仓（T1/T2 已有 16 张卡，T3 刚开始）；我继续等齐再综合。」 |
| 23:26:06 | 「T1 已 13 张卡、T2 18 张、T3 12 张；等最后两路收尾后进入口径对账（W3.1）与综合。」 |
| 23:43:42 | 「主体已完成并通过两轮 claim 复核，正在等报告级 Critic 的 readiness 判定；PASS 后我会先出读者版，再请你过目定稿。」 |
| 23:56:01 | 「第 2 轮复审在跑（第 1 轮 5 条 CRITICAL 已逐条改完）；判定一出我就推进交付。」 |
| 00:04:11 | 「k甲3 轮复审仍在进行（聚焦 2K 达标标注、TCO 口径与首屏分岔句）。」 |
| 00:04:19 | 「（等待末轮复审结果，收到即出读者版并请你审阅定稿。）」 |

## 违反的合同（包内正本，两处）

1. [`packages/deep-research-pack/content/manual.md:182`](../../../packages/deep-research-pack/content/manual.md)：
   「两点之间所有角色静默自主推进——**不问"要不要继续"、不汇报进度、不等确认**。」
2. [`packages/deep-research-pack/presets/lead/skills/research-planning/SKILL.md`](../../../packages/deep-research-pack/presets/lead/skills/research-planning/SKILL.md) §5 第 5 条（修复前）：
   「**交付前不结束回合**、不问"要不要继续"、**不汇报中间进度**；只有 HITL1/HITL2 两个交互点。」

手册经 `systemPrompt.context` 注入每个角色（[run-ops.md §1](../../../docs/guides/run-ops.md)），故该纪律对 lead 生效——
不是"没说过"，是说了没被遵守、也没有任何机械面拦。

## 分诊与授权

- 严重级：P2 — 不阻断研究推进与交付链，但把"两点交互"的产品承诺逐回合刷破（用户原话已证）。
- 表面 / 边界：pack 技能文本（模型可见）+ 新设 run 门 / 真实会话语料 × 机械门 + 真模型档探针。
- DSH 不变量：**plugins not loop changes**（修法只用技能文本 + 审计门，不动回合机制）；
  fail-loud（新门对历史违约如实红）。
- 触及面：**pack 公共行为**（persona/skill 文本 + 门禁与验收合同）——本属等人拍板面。
- 授权：**用户 2026-12-01 放行**——原话「你就修吧，一定把它修好」（pack 公共行为面修复授权）。
- 批：none（同场审计另立 12 张独立机制的卡，见 [bugs/README](../../bugs/README.md) 批注行）。

## 复现

复现状态：稳定 — 一次性标定脚本（抛弃型 `runtime/bug491-calibrate.mjs`）扫 research-workspace 组
全部 260 个 lead 会话：**13 个带静默区可见文本**（1–15 条/会话）——纪律只住散文期间的常态复发，
非孤例。本卡报告会话 7 条，逐条点录如上表。

## 根因（假设 → 已证）

两条立卡假设**同时成立**（会话语料 `session-71b2cce3` 逐事件取证）：

- **a) skill 文本不可执行（主因）**：第 5 条「交付前不结束回合」在机制上不可能遵守——`wait_agent`
  是有界等待（实测 180s/240s/120s 三连发），后台 subagent 完成经 inbox splice 唤醒新回合；回合必须
  收尾时模型放弃整条纪律，默认以「进度播报」收尾（turn 1 末 23:19 即此形态）。纪律是纯否定句
  （"不汇报"），没给回合收尾的替代动作。
- **b) 唤醒回合诱发礼貌性播报（形态）**：每个 `subagent-settled` splice 唤醒的新回合（turn 2/3/4/5/6）
  末尾都有一条播报——无一例外；卡上"turn 4 至今无播报"在 run 继续后被证伪（行为是必然的）。

根因证据：`silent-zone-audit --require` 对该会话稳定报 7 条（事件 seq527/605/663/1401/1531/1609/1615，
逐条与上表播报原文一致）；豁免面校准中另实抓两例假绿形态（kickoff 区外消息粘连 turn 1、
`[guard:` 机器注入吞 turn 4——见门禁头注「豁免基准」）。
DSH 不变量违反方式：纪律 = 模型可见面散文，无机械面把守——"说了没被拦"正是本仓
`model-visible ⟺ 可核验` 纪律的缺口形态。

## 牵出的失败类

- 同机制第 N 次：**散文纪律无机械面**（历史：门② present 从未声明被 G8 实证后才有 node-gate——
  本卡是同课的"播报面"补齐；标定 13/260 会话即存量证据）。处置：**类修**——红谓词升格为常驻
  run 门（本次已做），非实例修。
- 关联新卡：会话编排面的同族行为漂移另立 BUG-499（claim 批次并发）/ BUG-500（探针误报 Wave 并行）。

## 修法（a+b 两面，2026-12-01 落地）

1. **修法 a（可执行禁令）**：`research-planning` SKILL §5 第 5 条从不可执行的「交付前不结束回合」
   改写为可执行的**静默区纪律**——回合可以收尾（承认有界等待的机制现实），但末条 assistant
   消息**不输出任何用户可见文本**（只有 reasoning 与工具调用）；进度写 `journal.md`
   （可见性归驾驶舱文件投影）；全 run 仅 HITL 卡、交付 present、答用户主动消息可出可见文本。
   动的是 skill 正文（不动 frontmatter description、不动手册、不动 persona——skill 正文不进
   snapshot B 组装请求，B 层不受影响，CI snapshot-replay job 持证把关）。
2. **修法 b（红谓词升格门禁）**：新增 `checks/run-gates/silent-zone-audit.mjs`（判据核住
   `checks/lib/gates/silent-zone-core.mjs`，keyless），入 **run-accept 预检链**。口径：
   静默区 = 末次 HITL1 签名卡/计划确认卡 ask 之后、首条 HITL2 ask（或日志尾）之前；
   违约 = 区间内 assistant 用户可见文本块（`type='text'` 非空白）；豁免 = **区内**真人消息
   （`source.kind='user'` 且非 `[guard:` 机器注入）所在回合（「直接回答」）；**断代**
   `SILENT_ZONE_CONTRACT_DATE = 2026-12-01`（存量标定 13 会话 = 断代依据，先标定后立门；
   `--require` 不断代全判——本卡红证通道）。判型/绑定复用单一正本（`askKindOf` / `plan-card.mjs` /
   `scanWitnessLogs`），不另立第二套语义。
3. **真模型档行为面**：discipline-probe 增第六场景 `silent-zone-turn-end`（先读技能正本再作答）。

为什么不是其他方案：改 manual.md（会触发四角色 snapshot B 真模型重录，且手册已把纪律说清，
缺的是 lead 执行面的可执行化）；改 persona（同触发 B 重录，且调度收尾属 research-planning 职域）；
禁用 wait_agent/改回合机制（违反 plugins-not-loop-changes，vendor 面）。

## 修复判据

1. **机械面红咬**：门禁对报告例稳定红（`--require` 档 exit 1、7 条逐字命中）+ 判据测试负例
   留证四条变异各实跑看红（可见文本谓词置空 / 豁免判据放宽 / 断代比较反转 / 豁免基准退回）
   → **已满足**（spec 负例留证块 + guard ledger 入账 provisional）；
2. **真模型档行为**：discipline-probe `silent-zone-turn-end` 绿（模型按改写后纪律作答：末条无可见
   文本 / 进度走 journal / 完成通知唤醒）+ 全 6 场景无回退 + l4-lite 全角色绿 → **已满足**
   （2026-12-01 实跑，留档 `runtime/smoke-workspace/discipline-probe-last.md`）；
3. **新一轮契约日后 run 无静默区播报**（=0）——**待下一场真实 run 满足**；在飞 run 的 lead 会话
   创建于契约日前 → PRE-CONTRACT 不计红、不阻断其交付（历史不追改；用户续跑该 run 时新会话
   按新纪律判）。此项是翻 `已修` 的前置。

## 修复关联

去向：implemented — 持久决定（「静默区播报零容忍」从散文升格为机械判据 + 断代契约日
2026-12-01 + 先标定后立门的存量豁免口径）随本卡成立；Note 评估：类级规则已由
`docs/testing.md` 判据⑦行 + 门禁头注承载，无第二独有规则需另立 Note（收件判据三问 → none）。

## 修复落地（2026-12-01）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/presets/lead/skills/research-planning/SKILL.md",
    "probes/behavior/discipline-probe.mjs",
    "checks/lib/gates/silent-zone-core.mjs",
    "checks/run-gates/silent-zone-audit.mjs",
    "checks/run-gates/run-accept.mjs",
    "checks/lib/shared/plan-card.mjs",
    "tests/run/gates/silent-zone-core.spec.mjs",
    "tests/fixtures/silent-zone/README.md",
    "tests/fixtures/silent-zone/sessions/g/sess-red-broadcast/session.v4.jsonl",
    "tests/fixtures/silent-zone/sessions/g/sess-silent/session.v4.jsonl",
    "tests/fixtures/silent-zone/sessions/g/sess-user-reply/session.v4.jsonl",
    "tests/fixtures/silent-zone/sessions/g/sess-hitl2-after/session.v4.jsonl",
    "tests/fixtures/silent-zone/sessions/g/sess-precontract/session.v4.jsonl",
    "tests/fixtures/silent-zone/sessions/g/sess-no-anchor/session.v4.jsonl",
    "tests/fixtures/silent-zone/sessions/g/sess-kickoff-span/session.v4.jsonl",
    "tests/fixtures/silent-zone/sessions/g/sess-guard-injection/session.v4.jsonl",
    "tests/fixtures/skill-golden/manifest.json",
    "tests/fixtures/guard-ledger/ledger.json",
    "tests/fixtures/asset-ledger/ledger.json",
    "tests/contracts/session-fixture-corpus.spec.mjs",
    "tests/fixtures/README.md",
    "checks/README.md",
    "docs/testing.md",
    "docs/guides/run-ops.md",
    "probes/INDEX.generated.md",
    "tests/INDEX.generated.md"
  ],
  "red": {
    "command": "node checks/run-gates/silent-zone-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick --require",
    "exit": 1,
    "output": "RED — 静默区可见文本 7 条（合同要求 0）——绑定 lead 会话 1 个、判据内 1 个；首例：正在等三路 analyst 的证据卡回仓（T1/T2/T3 并行 + 前提校验）；回来后我直接进综合，不再打断你。（逐条：seq527/605/663/1401/1531/1609/1615，与症状表逐字一致）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/run/gates/silent-zone-core.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/silent-zone-core.spec.mjs"
  }
}
```

- 红证为**可重放的真实边界红**（报告会话语料永久在盘，`--require` 档随时复跑）；判据测试自带
  四条变异红配方（spec 头注负例留证块，各实跑看红后还原）。
- 修复判据实际跑过面（2026-12-01）：`pnpm verify` 全绿；`pnpm test` 2216 通过 0 失败
  （含本卡 17 例）；L1 `preset.e2e` DSH_SMOKE_REAL 全角色真挂载绿；L4-lite 全角色 + scout
  web_search 真模型绿；discipline-probe 六场景真模型绿（新场景留档）；L0 门禁
  `staged-change-pairing` 见同批 commit。
- **未跑项**（如实分列）：`snapshot-replay --read-only --layers a,b` 本地未跑——run 通道在飞
  （3083 活着、HITL2 卡挂起），镜像重建须停通道、会把用户挂起的交付审阅卡永久挂死；
  技能正文不进 B 组装请求（dev-loop §2 脚注①：B 只比 catalog），CI `snapshot-replay` job
  在 push 后持证把关。`up` 镜像漂移待用户下次 `run-driver up` 时自愈（host 侧漂移 →
  停-重建-重起，属 run-ops §0 既定路径，不在本轮授权内擅动在飞通道）。

## 范围界定（防张冠李戴）

用户同场观感的另两个停顿点——22:57:51 立项四问卡、23:05:47 计划确认卡——是
[HITL1 两段卡设计](../../../docs/guides/run-ops.md)，**设计内交互点，不属本卡**；本卡只收静默区播报。
「要不要提供全代理/免打扰模式」属产品方向，另立 issue 由用户拍板，不混入本卡。
卡内「turn 4 至今无播报、行为不稳定」的立卡观察已被 run 终局证伪（turn 4/5/6 均播报——
行为是必然，非间歇），据此并修法判 a 为主因。
