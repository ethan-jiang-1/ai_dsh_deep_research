---
status: 已修
severity: P1
opened: 2026-12-01
---

# BUG-508：BUG-491「静默区播报零容忍」修复后，真模型 run 仍播报 5 条（复发）

> 状态：已修 — 机制入树（lead persona + research-planning §5「可执行下一步」+ 守卫）后真跑复测 3 场：2 场 0、1 场 1 条 narration；按卡上项目裁定落 D65（narration/interactive 分两类：interactive 继续 RED，narration 记交付前必须为零的 MAJOR，CLI 同 exit 1）。守卫 = template-contract（删句即红）+ silent-zone-core 22 例。（去向：implemented — [Note](../../../notes/implemented/bug-fix/2026-12-01-silent-zone-narration-split.md)；审查：agent — 语义自审）（2026-12-01）｜严重级：P1
> 关系：**BUG-491 的复发**（该卡已归档 `修复落地`），按仓规引用旧卡新开，不重开旧卡。

**症状：** 2026-12-01 一次全新的真模型 run（`drt_deepseek-api-models`，quick_factual，HITL1 三问
全部代理接受推荐）在 HITL1 与 HITL2 之间的静默自主区里，lead 连续向用户可见面播报进度 5 次：
"subagent 正在运行…我在此暂停以接收它的回报"、"quant 面补卡 subagent 正在跑"、"critic 正在独立
重抓官方页…等它的终局判定"、"证据卡修订…正在由 analyst 落地"、"第 2 轮复审进行中"。合同要求
可见文本 = 0。

**复判命令（keyless，盘侧事实）：**

```sh
node checks/run-gates/silent-zone-audit.mjs \
  runtime/agent-b-workspace/drt_deepseek-api-models \
  --sessions runtime/agent-b-home/sessions
# exit 1：
#   RED seq178 turn2 取证 subagent 正在运行（重试版 ed8a8da6），我在此暂停以接收它的回报；bundle 已建好…
#   RED seq268 turn3 quant 面补卡 subagent 正在跑…
#   RED seq309 turn4 critic（499d28a3）正在独立重抓官方页并核对逐字转写…
#   RED seq367 turn5 证据卡修订（M3 + 7 条 MINOR）正在由 analyst 落地…
#   RED seq392 turn6 第 2 轮复审进行中…
```

**为什么这是复发而不是环境差异：** 该 run 的会话创建时间（2026-12-01 07:2x）晚于 BUG-491 的
合同日（2026-12-01 起），审计脚本按合同日判定——它是 **PRE-CONTRACT 豁免之外**的红，即门在
按现行合同判新会话。

**根因（待收敛，两个候选）：**

1. **散文禁令对真模型不具约束力**：BUG-491 的修法是「skill 改可执行禁令 + 红谓词升格 run 门」。
   门只能事后判红，技能文本只在模型愿意遵守时生效；本次模型每完成一个阶段就主动"汇报"，属于
   典型的"礼貌性播报"，不是不理解规则。D61 的立场是硬边界住工具流水线，而**模型输出本身目前
   没有对应的拦截点**（`tools/post-execute` 只能追加 context、不能改写 assistant 文本）。
2. **触发条件与 persona 冲突**：lead persona 同时要求「不问你、不汇报进度」，又在工具返回
   `subagent` 结果或长任务时缺少"继续做事"的下一步指令，模型于是用一句状态说明填充回合。需要
   对照同批 session 判断是普遍形态还是首例。

**待查（下一轮）：**

- 统计既有 `drt_*` 共 N 场里 `silent-zone-audit` 的红率（按合同日切分），确认是否所有新 run 都复发；
- 对照 discipline-probe 的静默区场景是否覆盖"多阶段长任务"（现有覆盖可能是单点问询）；
- 若确认为模型侧不可机械拦截，则升级为「可见面投影过滤」还是「接受并降级为 warn」需要用户/D 号拍板
  ——本卡不擅自变更验收合同。


## 项目裁定（owner，2026-12-01）

**合同不动。** 「静默区可见文本 = 0」是用户已经拍过的产品价值，不因为模型一时不听话就放宽——那正是
BUG-491 想防的事。要换的是**机制**，不是验收标准：

1. **可执行的替代动作（首选）**：lead 每次派发后唯一允许的动作是写 `journal.md` 一行，对话零输出；
   把「不要播报」改写成「派发后写 journal（模板一行）」，给模型一个可执行的下一步，而不是一条禁令。
2. **仍按交付门阻断**：`silent-zone-audit` 保持 exit 1（交付前必须为 0），不降级为 warn。
3. **复测口径**：下一次真模型 run 起算，连续 3 场为 0 才可关本卡；若 3 场仍有播报，则把
   「narration（状态叙述）」与「interactive（向用户提问/要许可）」拆成两类判据——后者继续阻断，
   前者改为交付前必须为零的 **MAJOR 记账**（D 号决策 + Note），因为那时证据表明「零播报」在
   当前模型能力下不可由散文达成。此拆分为**预授权**，无需再次请示。

判定依据：播报不造成错误交付（不同于 BUG-506/507 的静默失权与卡死），但它破坏用户对"静默自主区"
的信任；因此优先级低于 506/507，机制必须是"可执行的下一步"而非新增 UI 过滤（过滤会让投影撒谎）。

**机制修复（2026-12-01 已落地，待真跑复测）：**

- `presets/lead.patch.yml`：静默自主区改为可执行句——派发后**唯一动作**是写 `journal.md` 一行，
  对话零可见文本；
- `presets/lead/skills/research-planning/SKILL.md` §5 增补同一「可执行下一步」；
- snapshot sidecar 同 diff 刷新（`--refresh-sidecars --why _backlog/…BUG-508…`），
  `snapshot-replay --read-only --layers a,b` **ALL PASS（5 场景）**；L1 `preset.e2e` 真挂载 7/7 绿。
- 复测被上游 stream 连续错误打断（`DeepSeek Messages tran…` 重试 5 次耗尽），**未取得干净样本**；
  按裁定继续等下一场 run，不把"改完"写成"验证绿"。

**不证明：** 不证明 BUG-491 的门与 skill 无效（门确实抓到了）；不证明所有模型/所有 run 都会复发
（本卡样本 = 1 场，需按上表扩样本）。

## 修复判据

1. **A · 机制（已满足）**：lead persona 写明「派发后唯一动作 = 写 `journal.md` 一行、对话零可见文本」；
   `research-planning` §5 增补同一可执行下一步；删该句 → `template-contract.spec` 的 BUG-508 例红；
2. **B · 行为复测与分型（已满足，2026-12-01）**：3 场真模型 run 的审计 = 2×PASS 0 + 1×MAJOR
   （narration 1）；按项目裁定落 D65：interactive → RED、narration → MAJOR，**两者 CLI 均 exit 1**
   （交付前必须为零）；分类器与零宽判据入 `silent-zone-core`，22 例守卫。

## 修复落地

```json fix-evidence
{
  "changes": [
    "_backlog/_archived/fixed_bugs/BUG-508-silent-zone-broadcast-recurrence-after-fix.md",
    "packages/deep-research-pack/presets/lead.patch.yml",
    "packages/deep-research-pack/presets/lead/skills/research-planning/SKILL.md",
    "checks/lib/gates/silent-zone-core.mjs",
    "tests/pack/contract/template-contract.spec.mjs",
    "tests/run/gates/silent-zone-core.spec.mjs",
    "docs/decisions.md",
    "notes/implemented/bug-fix/2026-12-01-silent-zone-narration-split.md",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "node --import tsx/esm --test --test-name-pattern=BUG-508 tests/pack/contract/template-contract.spec.mjs",
    "exit": 1,
    "output": "删 lead.patch.yml 的静默区句后 1 红：可执行下一步缺席"
  },
  "green": {
    "command": "node --import tsx/esm --test --test-name-pattern=BUG-508 tests/pack/contract/template-contract.spec.mjs",
    "exit": 0,
    "output": "1/1 绿（persona 与 SKILL 两处可执行下一步 + 唯一输出句全在场）"
  },
  "guard": { "path": "tests/pack/contract/template-contract.spec.mjs" }
}
```

## 复测进度（2026-12-01）

| 样本 | run / 会话 | 时间 | 审计结果 | 备注 |
|---|---|---|---|---|
| 基线（修复前） | `runtime/agent-b-workspace/drt_deepseek-api-models` | 07:24–08:35 | RED 5 条真实播报 | BUG-508 复发证据（合同日后会话，非 PRE-CONTRACT） |
| 复测① | `runtime/instances/agent-c/workspace/drt_typescript-6-breaking-changes` | 10:21 | **PASS 0** | 上游中断的短 run；两次派发均只写 journal |
| 复测② | `runtime/instances/agent-d/workspace/drt_deepseek-api-model-list` | 18:08 | **PASS 0**（零宽占位 11 条不计） | 真模型跑到 claim 复核；零宽占位假红归 [BUG-511](BUG-511-silent-zone-audit-counts-zero-width-only-as-visible.md)，判据修后同一 run 转绿 |
| 复测③ | `runtime/instances/agent-e/workspace/drt_anthropic-api-model-context` | 23:27 | **MAJOR 1**（narration，interactive 0） | 立项后第一次派发顺手汇报一句；后续派发恢复 journal-only |

复判命令（每个 run 同一条）：

```sh
node checks/run-gates/silent-zone-audit.mjs <bundle> --sessions <instance>/home/sessions
```

> 判定口径：合同日（2026-12-01）后创建的会话才计入；`PASS` 要求可见文本 0 条。零宽占位（U+200B 等
> Cf 格式符）由 BUG-511 起不计可见文本，但仍单列计数（模型收尾习惯，不影响用户可见面）。

**边界：** 本卡只证模型可见面有可执行动作且删句会红；不证模型一定遵守（那要 B 的证据），也不把
「改完」写成「验证绿」——`drt_deepseek-api-models` 的 5 条播报仍是旧会话的事实（PRE-CONTRACT 往返：
该会话创建于合同日之后，属真红，只作复发证据，不追改）。
