---
topic: 双路独立红蓝对抗勘误、统计压力测试、事前验尸与本仓 EVOI 三轨实证体系适配
intent: 如实记录 Red Team A/B 抓出的蓝方初稿错误、优效/非劣效数学与耗时成本测算、10 个事前验尸场景、K1–K6 最终裁决，以及面向本仓架构改编的 EVOI 三轨证明框架
---

# 双路独立红蓝对抗、统计压力测试与本仓 EVOI 三轨适配

> 性质：研究原料（只读对抗记录）。
> **认识论披露**：Red Team A 与 Red Team B 为两支零作者辩护上下文的独立只读 `research` subagent，但仍属同家族模型静态+只读证伪（L0 排雷滤网）。它们擅长靠一手源码与数理推导证伪坏方案与假前提，**绝不能替代经验实测或人类对业务取舍的拍板**。

## 一、蓝方初稿被红队打穿的 9 项勘误

| # | 蓝方初稿表述 | 一手源码真值（二次抽核确认） | 影响 |
|---|---|---|---|
| 1 | `pack/src` 53,062 L / `mcp/src` 8,004 L | `split('\n').length` 多算尾换行 + 漏 CSS/JSON：实际 TS/TSX 为 **52,828 L / 7,987 L** | K1 |
| 2 | 77 处 `@silent-catch` 与 12 处 `oxlint-disable` 全合法 | 实锤 `mcp/src/sdk-client.ts:222` 脱钩孤儿 + 7 处非静默冗余；`BriefView.tsx:431` 理由失实藏 stale-callback 缺陷 | K1 |
| 3 | 64 条 `src/` 类型逃逸豁免洁净 | 20 条 `line` 过时、44 条复制 vendor 模板理由（含局部 `model.ts:65` `entry as never`），且 `type-escape-ledger.ts:44` 漏拦联合字面量强转（AST 实扫 `pack/src` 21 处 + `tests/` 43 处；棘轮禁增豁免/抬高 `seamCaps`） | K1 |
| 4 | `manual.md:71/:45` 与 `guards/index.ts:482` | 正确行号为 `manual.md:84-85`、`manual.md:40-44,86-88`、`guards/index.ts:587`；另漏挖 `manual.md:84` 与 `:34` 三方矛盾及 `research-worker.patch.yml:19` 死胡同 | K2 |
| 5 | `probe-playbook.md:155` 8/8 探针接齐 `transcript-audit`/`probe-runs` | 实为 **7/8**，`mcp-sdk-e2e-probe.ts` 两者均未接（被 `eval-stats.spec.ts:242-251` 排除） | K3 |
| 6 | 仅发现 3 处探针尺子缺陷 | 红队 B 额外挖出 7 处：幻影工具名 `lead_method_library_write`/`delete`、`spawn_teammate`、`eval_set_sha` 混入模型 ID、末轮掩盖 run 2 失败、`transcript-audit` `~/` 与 `multiedit` 盲区、`eval-stats.ts` 孤儿函数、`artifact-freshness.ts` 漏 3 项 | K3 |
| 7 | `doc-budgets` 紧缺列表只提 4 份 | 漏 **`_backlog/AGENTS.md`（5,770/6,144 B = 93.91%，仅余 66 B）**，比 `tests/AGENTS.md` 更紧 | K4 |
| 8 | `triggers.md` 陈旧行可直接批量删 | 仅确定 2 行已解决可删（`R46`/`R63`）；12 行活触发但事实陈旧须原地刷新（含 `R27` 448 行未超 500 行线、`R61` 553 行）；另 5 行历史观察项（`R09`/`R11`/`R15`/`R16`/`R17`）待人拍板去留 | K5 |
| 9 | 需新建通用反膨胀 `notes/rejected/process/` Note | 门禁冻结令（`冻结新增纯文档/元数据 L0 门禁`）早已在 `docs/testing.md` §2.6 #4 与 `notes/implemented/testing/2026-12-05-quality-architecture-v2.md` 确立；再写通用反膨胀 Note 属于以膨胀治膨胀 | K6 |

**二次可落地核查补正（落地前抽核）**：在红队 A/B 之后对 S1–S4 的每条未验假设补做源码直查，额外纠正 5 处执行陷阱——① S2b 真实 AST 爆炸半径为 `pack/src` 21 处（含 `src/host/dsh-seam.ts:67,80`）+ `tests/` 43 处，且棘轮 `type-escape-ratchet.ts` 禁增豁免与抬高 `seamCaps`；② `wave-execution-probe.ts:186` 的 `DSH_PERMISSION_MODE: 'danger-full-access'` 系嵌套 PTC 沙箱有意要求（`:13-15`），撤回删除建议；③ S4 的 `render-overlay`、`record-skill-golden --update`、`snapshot-replay.entry.ts --refresh-sidecars` 全程 100% keyless，无需因缺 key 暂缓；④ `tests/pack/contract/workers.spec.ts:69-71` 锁死了 `research-worker` 挂载 `critic` 技能目录（且 `research-wave.patch.yml:27` 亦挂）；⑤ `model.ts:65` 去掉 `entry as never` 必须同步修复 `library-fold.ts:374` 的严格相等空检查（`method-library-model.spec.ts:104-108` 不传 `legacyText`）。

## 二、统计压力测试（K3 / Track C 核心数学约束）

### 2.1 优效门死锁（双侧 95% Newcombe-Wilson，`compareRatesWithNoiseFloor`）
当候选臂达 `n/n`（100%）时，基线最多允许通过多少次才可能判 `IMPROVED`：
- `n = 3`（6 跑）：最多 **`0/3 → 3/3`**（`CI=[+20.6%, +100.0%]`）；`1/3 → 3/3` 为 `[-5.9%, +93.9%]` = `INCONCLUSIVE`！
- `n = 5`（10 跑）：`2/5 → 5/5`（40% 天花板）；
- `n = 10`（20 跑）：`6/10 → 10/10`（60%）；
- `n = 15`（30 跑）：`11/15 → 15/15`（73.3%）。

### 2.2 非劣效门（删文/瘦身）可行边界
检验 $H_0: p_{\text{cand}} - p_{\text{base}} \le -\delta$（两独立比例差值下界 $L > -\delta$）：

| 每臂 $n$（双臂总跑） | NW90（单侧 $\alpha=0.05$）`n/n→n/n` 下界 $L$ | NW95（双侧 95%）`n/n→n/n` 下界 $L$ | 80% 退化假绿率 $0.8^n$ | 单侧 $\alpha=0.05$、$p=0.95$、$\delta=0.20$ 功效 |
|---:|---:|---:|---:|---:|
| `n = 3`（6） | `-47.4%` | `-56.1%` | **51.2%** | 0.0% |
| `n = 5`（10） | `-35.1%` | `-43.4%` | 32.8% | 17.5%* |
| `n = 8`（16） | `-25.3%` | `-32.4%` | 16.8% | 22.5%* |
| `n = 10`（20） | `-21.3%` | `-27.8%` | 10.7% | **26.7%***（`10/10→10/10` 仍判 FAIL！） |
| `n = 12`（24） | `-18.4%` | `-24.2%` | 6.9% | 58.3% |
| `n = 15`（30） | `-15.3%` | `-20.4%` | 3.5% | 66.5% |
| `n = 20`（40） | `-11.9%` | `-16.1%` | 1.2% | 79.0% |

*离散病理：`n=10, δ=0.20`（单侧 5%）时 `10/10→10/10` 下界 `-21.3% < -20%` 反判 FAIL，而 `9/10→10/10` 反判 PASS。单就 `n/n→n/n` 过关所需最小 `n`：$\delta=0.15$ 需 $n \ge 16$（单侧）/ $22$（双侧）；$\delta=0.20$ 需 $n \ge 11$ / $16$；$\delta=0.25$ 需 $n \ge 9$ / $12$。*

### 2.3 运行成本与“试验级布尔坍缩”根因
实测每轮独立起停 `dsh web` 开销 ~10–20s：`entry-chain-probe` ~15s/轮；`critic-calibration-probe --rubric-inversion` ~80s/轮（`n=12 × 2` 臂 ≈ 32 分钟）；`discipline-probe` 与 `wave-execution-probe` 更长达 25–60 分钟。更关键的是 `runMultiTrialProbe` 把 `critic-calibration` 的 **24 题**、`discipline` 的 **6 场景**压扁成 **1 个布尔值**，丢掉了 6×–24× 的统计效能！因此不能照搬兄弟仓 `repeat=15` 的统一 YAML 配方。

## 三、本仓专属 EVOI 三轨证明体系

| 轨道 | 适用对象 | 最低合格“动手门票” |
|---|---|---|
| **轨道 A · 语义守恒纯减法** | Plane C 常驻文档压缩、重复消除、过期触发器清理与参考层勘误（1 commit 可回滚） | 逐条语义守恒对账表 + 全套现有门禁/契约测试绿 + 单原子 commit 净字节 ≤ 0 + `AGENTS.md`/入口链改动按需过 `entry-chain-probe` |
| **轨道 B · 真实历史 Diff 盲标回测** | 任何拟新增的注释/代码语义审查启发式（禁止直接混入 `reviewing-a-delivery`） | 20–30 个真实历史生产 commit 盲标集：0 误杀高价值不变量 + 真坏注释精确率 ≥80% 且不稀释安全复核，否则不做 |
| **轨道 C · 本仓三层适配** | Plane B 运行态内容与行为面 | **C0 机械等价（keyless 0 费）**：散文迁 `src/guards`/窄工具走单测 + `snapshot-replay`；**C1 多题探针逐题配对**：`critic-calibration`（24 题）/ `discipline`（6 场景）按题合并 + `computeConditionalNfr` 锁 `M_old` + 同进程复启；**C2 单场景真删除非劣效门**：单侧 $\alpha=0.05$、`δ=0.20–0.25`、$n \ge 10\text{–}12$，由真实 CLI 对比器验证三元组（同 `model_snapshot_id` 与 `eval_set_sha`，异 `pack_content_sha`） |

## 四、10 大事前验尸场景（合并红队 A 6 项 + B 4 项）

1. **`docs/README.md` 1 字节引爆**：0 B 余量下任何顺手增字直接打红 `doc-budgets`；删 `已注册`/`端口空闲` 打红 `docs-consistency.test.ts`。
2. **`triggers.md` ↔ `archived-note-pointers.json` 联动爆雷**：只删行不清登记簿必触发 `archived-note-pointer` 红；误删活触发 `R18`/`R29`/`R47` 静默丢失防线。
3. **`docs/testing.md` 锚点大屠杀**：改标题/删句破坏 13 个 `#anchor`（30 条入链）、2 条 `notes/rejected/` 入链（`note-owner`）与 `evaluation-contract.test.ts`。
4. **`escape-ledger` 半截修**：改 `ledger.json` 忘 `pnpm docs:gen` 同步 `escape-rate-ledger.md` 触发三门联红。
5. **配额驱动 `notes/implemented/` 归档事故**：误动 3 篇 `root-layout.json` 批准 Note 或 `run-bundle-charter.spec.ts` 直读件、破坏 `R` rename 检测或忘 `record-archive-seal.ts --write`。
6. **新建孤儿 `notes/rejected/process/` Note**：仅从 `AGENTS.md`/`docs/README.md` 链入无法通过 `note-owner`（只认 `docs/{architecture,testing,policy}.md` 与 `docs/{contracts,guides}/*.md`）。
7. **改 `manual.md` / `SKILL.md` 四门联红**：同时触发 `skill-golden`、`snapshot-replay` B 层（全 5 角色）、`overlay-fresh` 及 `presets.spec.ts`/`method-presets-contract.spec.ts` 正则。
8. **`resolvePackGitSha` 调 `git status` 撞 `layering.test.ts`**：`eval-stats.spec.ts` 传递引入 `node:child_process` 立即打红 keyless 隔离守卫。
9. **抽 `overlay-freshness` 纯函数漏更 `checks/README.md` 与测试**：同时打红 `navigability-contract.test.ts` 双向 import 表与 `test-surface.test.ts`。
10. **照搬兄弟仓 `repeat=15` 造成分析瘫痪**：单次删文烧 30–60 分钟且在 `n=10, δ=0.20` 上连 `10/10→10/10` 都判 FAIL，诱发绕过评测。

## 五、K1–K6 最终裁决与残余盲区

| 主张 | 裁决 | 核心边界 |
|---|---|---|
| K1（Plane A 代码/注释/豁免） | **收窄（Keep+Surgical）** | 禁剥 `BUG-NNN`、禁抽 `@silent-catch` helper；精准修 `BriefView.tsx:431`、1 孤儿 + 7 非静默 `@silent-catch` 去假标、`model.ts:65` + `library-fold.ts:374` 与账本行号；联合强转扩面（`pack/src` 21 + `tests/` 43，棘轮零豁免收口）单列可选 S2b |
| K2（Plane B 运行态内容） | **保留并扩面（S4）** | 保 Tool Honesty；修 `research-worker.patch.yml:19` 死胡同、`manual.md:84` 三方矛盾、窄工具与 6 字段对齐、`research-planning`/`question-patterns` 下放，单批合并重录 |
| K3（Plane B 探针与尺子） | **保留并扩面（S1，最高优先）** | 全修 10 处确定性尺子缺陷，纯 fs 守住 `layering.test.ts`，孤儿统计核接入真实 CLI 对比器 |
| K4（Plane C 预算崖边文档） | **保留（含 `_backlog/AGENTS.md`）** | 严守硬锁表与 4 条 L2 盲区红线做纯减法压缩 |
| K5（Plane C 过期面） | **收窄并解耦** | 清 `_backlog/research/README.md` L65–183；分桶治理 `triggers.md`（确定删 `R46`/`R63` 2 行 + 刷新 12 行含 `R27`/`R61` + 5 行旧观察待拍板）；修 `discipline-matrix.md`/`testing.md`/`escape-ledger`；`notes/implemented/` 175 篇拆出另批 |
| K6（反膨胀与 EVOI 框架） | **否决空壳 Note，适配三轨** | 不新建通用反膨胀 `notes/rejected/`；Track C 改为本仓 C0/C1/C2 三层 |

**残余盲区**：① 同家族模型红队仍可能存在共享认知盲区；② `docs/testing.md` 压缩与 `AGENTS.md` 去重对 fresh Coding Agent 的真实 token 节省尚未做对照实测；③ `critic-calibration-probe` 的 run 2 抖动（`cal-09` 反转翻转）反映模型概率边界，修报告去掩盖后仍需结合多次 `pass^k` 与异源盲评解读。
