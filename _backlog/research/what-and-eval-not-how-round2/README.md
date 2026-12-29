---
status: 已定性
opened: 2026-12-28
---

# what-and-eval-not-how-round2：剥洋葱二轮深挖——破除反减法机械锁、重构深模块与重建诚实 AI Eval

> 状态：已定性
> 问题：一轮采纳 `06-what-and-eval-not-how`（`bee8ba38` + `e210f35a`）落地后，为何仍出现净增 `+6,184 LOC`、治理减法 100% 延后、Prompt 仅瘦身 `0.99%`、43 分钟后即触发 31 文件修复提交，以及「玩具评测幻觉」？如何从反减法锁、深模块边界、双 OS 治理融合与真实 Layer-3 Eval 四层根本改观本仓？
> 消费者：用户 2026-12-28 二轮直派深挖（待拍板 G1–G6 后转 Wave 0–3 issue 卡与 `/goal` 驱动落地）
> 产出的卡：[2026-12-28-wave0-unlock-subtraction-and-host-boundary.md](../../_archived/settled_issues/2026-12-28-wave0-unlock-subtraction-and-host-boundary.md)（Wave 0–3 均已落地，Note 见章节链接）
> 结论：Wave 0–3 已落地；Wave 3 真模型 post-diet **24/24**（pre-diet 21/24）、`--compare-vanilla` **24 vs 4，delta +83.3 个百分点**。长期经验已沉淀于各 Wave Note 与 [Wave 3 Note](../../../notes/implemented/feature/2026-12-28-wave3-honest-eval-narrow-tools-and-prompt-diet.md)。

## 与一轮调研的分工（零重复红线）

一轮调研已定性并归档于 [what-and-eval-not-how](../../_archived/research/what-and-eval-not-how/README.md)，其已交付成果本轮不再重复论证或重复列项：

- **审查与规范分家**：`docs/contracts/review-standards.md`（RS1–RS6）、双轴隔离 `.agents/skills/reviewing-a-delivery/SKILL.md`、`docs/guides/dev-loop.md` §1.3 Behavioral What 与 2 秒必红环、`docs/reference/glossary.md` 双节领域词表。
- **跨树深缝与客户端收口**：`host/delivery-prereq.ts`、`receiptTargetPresenceOf`、`resolveReadinessWithFinalBinding`、MCP v3 冻结后哈希校验、3 处 `checks/lib` 影子解析器退役与部分源码正则测试替换。
- **窄工具与评测起步**：`protocol_commit`、`evidence_write_card`、离线冻结 `producer-fidelity-probe.ts`（6 题）与 `research-brief/SKILL.md` 脱离 `8,192 cp` 截断崖。

本轮站在 HEAD `e210f35a` 上**向下再剥 5 层洋葱**：① 一轮自身为何落回「治理自重反噬环」（净增 `+6,184 LOC` 与 43 分钟后 31 文件回补）；② 阻碍一切「先减后加」的 **8 重反减法机械锁**与 Top-8 官僚返工霸榜；③ 超越 12-27 的全历史 8 轮 `classics` 复发机理、零新依赖 AST 入口边界门、5 组一轮未做的深模块深化与 68 道 L0 门禁分层减重；④ `producer-fidelity` 提示词泄露/无基线/弱判分的逐行铁证，以及 DSH 只读前提下 SDK 风格具名 LLM Seam 与 35% Prompt 真减法；⑤ 双 OS 治理融合（全局 27 个 Matt Pocock 技能 vs 本地 138 KB 旧副本）与可由 `/goal` 驱动的 Wave 0–3 推进路线。

> **范围红线**：本研究只落盘调研材料与待拍板 Frontier（G1–G6），不修改任何生产代码、`docs/`、`checks/`、`tests/`、`notes/` 或 `vendor/dsh/`。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-28-round1-postmortem-and-anti-subtraction-ratchets.md](2026-12-28-round1-postmortem-and-anti-subtraction-ratchets.md) | 一轮 6 项北极星实测复盘、`e210f35a` 43 分钟回补解剖、全历史 Top-9 官僚返工霸榜与 8 重反减法机械锁清单 | 2026-12-28 |
| [2026-12-28-deep-modules-seam-boundaries-and-checks-diet.md](2026-12-28-deep-modules-seam-boundaries-and-checks-diet.md) | 全历史 8 轮 `classics` 根因族、零新依赖 AST 入口边界门、5 组一轮未做的深模块方案与 68 道 L0 门禁三层退役解剖 | 2026-12-28 |
| [2026-12-28-runtime-agent-architecture-and-honest-ai-eval.md](2026-12-28-runtime-agent-architecture-and-honest-ai-eval.md) | `producer-fidelity` 四大评测幻觉逐行铁证、DSH 具名 LLM Capability Seam 映射、诚实四件套 Eval 与 242 KB Prompt 减法方案 | 2026-12-28 |
| [2026-12-28-goal-driven-turnaround-waves-and-frontier.md](2026-12-28-goal-driven-turnaround-waves-and-frontier.md) | 双 OS 治理融合矩阵、先解锁后深化的 Wave 0–3 Goal 推进路线、红线/重议表与待拍板 Frontier（G1–G6） | 2026-12-28 |
| [2026-12-28-red-team-verification-and-wave0-blueprint.md](2026-12-28-red-team-verification-and-wave0-blueprint.md) | 二次源码红队核验 6 项发现（含 `manual.md` 阈值勘误、`receipt-fold.ts` 死代码与 Rank-#6 镜像锁）与 Wave 0 施工蓝图 | 2026-12-28 |
