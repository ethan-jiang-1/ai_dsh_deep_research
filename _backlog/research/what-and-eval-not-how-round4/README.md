---
status: 已定性
opened: 2026-12-30
---

# what-and-eval-not-how-round4：剥洋葱四轮深挖——拆穿第二软件产品悖论、回归研究智能本体与重塑写时硬功夫

> 状态：已定性（2026-12-30 用户拍板 F1–F6 全部推荐项并授权自主推进 Wave E–H）
> 问题：前三轮采纳 `06-what-and-eval-not-how`（Wave 0–3、Wave A–D 至 `HEAD eb66fdcd`）之后，为何 `1,243` 条历史缺陷中仍有 **33.9% 纯 / 40.5% 含混合**出自自造元工具与治理系统，为何 `tests + checks + probes + tools` 仍高达 `163,624` 纯代码行（`2.81×` 产品），为何 Round 3 自身 54 笔提交里仍有 **25.9%** 为波次后返工修复，以及智能体质量思路究竟在哪里从根子上想偏了？如何真正从硬功夫、流程、下笔改代码思路与智能体质量本体四条主线实现根本改观？
> 消费者：[Wave E](../../_archived/settled_issues/2026-12-30-round4-waveE-agent-intelligence-tools-and-eval-v4.md) · [Wave F](../../issues/2026-12-30-round4-waveF-deep-modules-mcp-hardening-and-client-store.md) · [Wave G](../../issues/2026-12-30-round4-waveG-differential-oracles-ci-and-verification-diet.md) · [Wave H](../../issues/2026-12-30-round4-waveH-control-plane-subtraction-and-matt-skills-fusion.md)
> 产出的卡：[Wave E](../../_archived/settled_issues/2026-12-30-round4-waveE-agent-intelligence-tools-and-eval-v4.md) · [Wave F](../../issues/2026-12-30-round4-waveF-deep-modules-mcp-hardening-and-client-store.md) · [Wave G](../../issues/2026-12-30-round4-waveG-differential-oracles-ci-and-verification-diet.md) · [Wave H](../../issues/2026-12-30-round4-waveH-control-plane-subtraction-and-matt-skills-fusion.md)
> 结论：Pass-2 四路红队核验已拆解 1 处事实勘误与 9 处施工暗雷，用户拍板 F1=A（双语门 C 软化 6 节硬锁）、F2=A（先升级 3 支窄工具再封裸写 + `plan.md` 6 列瘦身）、F3=A（`~10.5k` LOC 元资产与控制面安全减法）、F4=(a)A+(b)B1（薄化 3 支重叠技能并保持 `root-layout.json` 冻结 + `AGENTS.md` 净增 `<= 0 B`）、F5=A（Eval v4 7+1 硬题、遥测与精简盲审 A/B 简报）、F6=A（`research_calc`/`bundle_preflight`/`render_report_html` + PASS 前派生视图写守卫）；已 promote 为 Wave E–H 四张活跃 issue 卡并按顺序自主落地。

## 与一、二、三轮调研的分工（零重复红线）

前三轮已定性并归档于 [what-and-eval-not-how](../../_archived/research/what-and-eval-not-how/README.md)、[what-and-eval-not-how-round2](../../_archived/research/what-and-eval-not-how-round2/README.md) 与 [what-and-eval-not-how-round3](../../_archived/research/what-and-eval-not-how-round3/README.md)。其已站稳且经核验有效的成果本轮不再重复论证或重复列项：

- **一轮已站稳**：`docs/contracts/review-standards.md`（RS1–RS6）、双轴隔离审查 `.agents/skills/reviewing-a-delivery/SKILL.md`、`docs/guides/dev-loop.md` §1.3 Behavioral What 与 2 秒必红环、`docs/reference/glossary.md` 双节领域词表、`host/delivery-prereq.ts`、`receiptTargetPresenceOf`、`resolveReadinessWithFinalBinding`。
- **二轮已站稳**：`HostToolBoundary`（`src/host/tool-tx.ts`）、L0 门禁 `68 → 45`、退役三套失修旧台账、`OwnSessionJournal`、`ArtifactCodec` 框架、`src/lib/run/internal/`、`status-scan.ts` 拆分、`tests/cockpit/` `stubAs` 清零。
- **三轮已站稳（Wave A–D 至 `eb66fdcd`）**：零冲突 `git revert 20375df4` 恢复 619 文件与 697 处 `负例留证`、删伪桶 `public-api.ts`、RS7 反 Goodhart、`content-integrity` L0 门禁、8 工具 v1+v2 全链路死锁打通、`mcp/src/bootstrap.ts` 单源同步、7 组跨面影子解析收敛、3 座巨石初拆（`research-tools.ts` / `index.ts` / `mcp/service.ts` 一期）、Layer-0 `RunSessionStore` 与 `method-library-reducer.ts`、`module-entrypoint-graph` 门禁 #45、`stubAs<T>` 全仓 `15 → 0`、`checks/type-escape-baseline.json` 豁免 `243 → 156`、26 份脆 `readFileSync(pack/src)` 正则测试退役、`probes/behavior/` `10 → 5`、`artifact-codec.ts` `11 → 7`、`eval-ai` 沙箱禁用 `harness-dev-context`（仓根路径越界 `4/12 → 0/12`）。

本轮站在 `HEAD eb66fdcd` 上**继续向下剥第 4 层洋葱**，直击用户点名的四个根问题（不重复前三轮已修项）：

1. **智能体质量本体错位**：5 行 `schema-only` 提示词在 Run 3 已全过 `synthesis 5/5`、`reader 4/4`、`scout 4/4`、`method 3/3`；僵化门 C 扼杀英文交付与 `table-tennis` 最佳真实读者版；`169 KB` 运行态提示词仍残留大量过程 HOW、未过滤 `manual.md`、粉红大象禁令、坏指针与内部开发代号；`critic-calibration`（`J=1.00`）仍经 `evidence_excerpt` 泄题并掩盖 50% 四分类误判；`eval-ai` 存在正则假绿、零成本/轮次遥测与不可用的 336 KB / 568 复选框盲审包。
2. **硬功夫与架构深缝**：Gate #45 仅保护 2 个 `internal/` 子目录，`tests/` 仍 `91.8%` 穿透内部实现、`checks/` 仍 `95.7%` 穿透；`packages/deep-research-pack/src/` 仅 `method-library-commands.ts:3` 用了 1 份 Zod，其余却养着 `~3,500+` 行正则/手写校验造虫厂；`method-library/` 仍挂 `46` 个 `useRef` 未接 `useReducer`；`mcp/src/bootstrap.ts:108` 存在含空格路径穿越绕过，`mcp/` 热路径每秒同步全盘扫描；`type-escape-ledger.ts` 漏拦 `unknown → NamedInterface` 单 `as`（110 + 18 处）。
3. **流程与「第二软件产品悖论」**：`1,243` 张历史缺陷卡中 **33.9% 纯 / 40.5% 含混合**是自造元工具与治理系统 bug；`2.81×` 代码比真实构成是 **健康的产品测试（`1.18×` / `68.8k`）+ `94.8k` LOC 第二软件产品与 `208` 份元测试**；`tests/checks/` 仍藏着 `74` 道活仓静态门禁；`test-path-redirects.json`（198 条）97% 是死重；活跃控制面膨胀至 `1.95 MB`（`149` 篇 `notes/implemented/`、`65` 行中 `42` 行腐烂的 `triggers.md`、与全局 `~/mattpocock-skills/` / `~/.gemini/config/skills/` 碰撞的仓级技能）。
4. **下笔改代码与写时防漏纪律**：Round 3 自身 `54` 笔提交中 `14` 笔（`25.9%`）为波次后返工修复；解剖 `BUG-1235..1268` 与四波返工，提炼孤岛改生产者、补丁堆叠单测（`38.1%` 用例为 `BUG-xxx` 命名）、非原子多写、正则盲区、评测自污染与 JSDOM CSS Modules 盲区六大失效模式。

> **本阶段范围红线**：本研究只在 `_backlog/research/what-and-eval-not-how-round4/` 落盘证据、诊断、四波路线（Wave E–H）与待拍板 Frontier（F1–F6），并登记 `_backlog/research/README.md` 索引；不修改任何生产代码、`docs/`、`checks/`、`tests/`、`probes/`、`tools/`、`notes/`、`_backlog/issues/` 或 `vendor/dsh/`。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-30-bug-forensics-and-second-product-paradox.md](2026-12-30-bug-forensics-and-second-product-paradox.md) | `1,243` 历史缺陷法医分账、拆穿 `2.81×`「第二软件产品悖论」、`74` 道隐藏门禁/死账本与 Round 3 `25.9%` 返工失效模式 | 2026-12-30 |
| [2026-12-30-architecture-seams-and-regex-bug-factories.md](2026-12-30-architecture-seams-and-regex-bug-factories.md) | `91.8%` 内部穿透解剖、正则/手写校验造虫厂、残余巨石与 `method-library/` 46-Ref、`mcp/` 安全/性能隐患及单 `as` 逃逸盲区 | 2026-12-30 |
| [2026-12-30-runtime-agent-intelligence-and-honest-eval-v4.md](2026-12-30-runtime-agent-intelligence-and-honest-eval-v4.md) | 智能体质量四大错位、门 C 扼杀英文与真佳作、`169 KB` 提示词 HOW 残留、Eval v3 隐蔽泄题/假绿/不可用盲审包与 5 场真实 run 取证 | 2026-12-30 |
| [2026-12-30-control-plane-matt-skills-fusion-and-frontier.md](2026-12-30-control-plane-matt-skills-fusion-and-frontier.md) | `1.95 MB` 控制面腐烂审计、Matt Pocock 全局技能双 OS 融合、Wave E–H 四波改观蓝图、红线与待拍板 Frontier（F1–F6） | 2026-12-30 |
| [2026-12-30-red-team-verification-and-deep-blueprint.md](2026-12-30-red-team-verification-and-deep-blueprint.md) | **Pass-2 四路红队核验与可执行蓝图**：1 处事实勘误 + 9 处施工暗雷拆雷、真大 run 80 项认知根因与 3 支缺失工具、真 6 大深模块与 `~10.5k` LOC / `~85–100` Note 精确切割表 | 2026-12-30 |
