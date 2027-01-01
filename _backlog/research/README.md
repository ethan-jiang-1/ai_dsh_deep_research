# research/ · 研究题（名头）与活跃材料

研究按**研究题**组织：一个研究题 = 一个目录 + 一张题名页（`README.md`）。题名页是这轮研究的
**名头**：它回答「研究什么、服务谁、长出了哪些卡、有哪些材料」。研究材料住在题名目录内；研究
收结、委托它的消费者离开后，整个目录原样迁入 [`_archived/research/`](../_archived/research/README.md)。

总流程见 [_backlog 入口](../README.md)；与 issue / bug 的边界见 [AGENTS.md](../AGENTS.md)。

需要预研、调研或实验才有数的问题，缺省先在本区起研究题；`已定性` 且 `产出的卡` 明确后，才 promote 成显性 issue 并双向链接。清楚的小问题可直接开 issue（[默认闭环](../README.md#默认闭环)）。

## 一个研究题长什么样

```
research/
  README.md              ← 本页：活跃题名索引
  <slug>/                ← 研究题（目录名 = 稳定 slug）
    README.md            ← 题名页（不是研究正文）
    2026-..-<slug>.md    ← 研究正文
    ux/...               ← 同题资产
```

题名页模板（`> 归档：` 行只在归档后填）：

```markdown
---
status: 调研中
opened: YYYY-MM-DD
---

# <名头>：<一句话>

> 状态：调研中
> 问题：这轮研究要回答什么
> 消费者：<发起 / 使用它的卡、bug、Note 或授权工作；写链接>
> 产出的卡：<研究结论落地后新立的卡；没有写 —>
> 结论：—（已定性时写一句话或链接）
> 归档：YYYY-MM-DD（归档后补）

## 材料
| 文件 | 作用 | 日期 |
|---|---|---|
| [YYYY-MM-DD-<slug>.md](YYYY-MM-DD-<slug>.md) | 一句话作用 | YYYY-MM-DD |
```

## 状态

题名页 `status` 是研究题当前阶段的唯一家：`调研中 → 已定性`。`已定性` = 结论写进 `> 结论：` +
证据评审 + `产出的卡` 已链；归档靠目录 + `> 归档：` 行，**不设** `待定性/已归档` 状态。材料不设
status——材料的状态就是题的状态。

## 约定

- **slug**：小写 kebab-case，不带日期；归档不改名。已有目录名保持原名，题名页给可读名头。
- **研究正文**：`YYYY-MM-DD-<slug>.md`，frontmatter 首字段 `topic`、第二字段 `intent`，不写 `status`。
  文件名日期 = 材料首写日期；`topic` / `intent` 说这份材料自己，不替代题名页。题名页另有
  `status` + `opened`（初始 `调研中`），状态行 `> 状态：` 镜像；材料与题名页分工不混。
- **材料**：题名页必须逐份点名 `.md` 材料；资产
  （图片、原型）在题名页里按目录或文件点名即可。题名页的 `> 状态` / `> 问题` / `> 消费者` /
  `> 产出的卡` 四行由门禁检查；`已定性` 另查 `> 结论：` 非空——缺一行就是名头没交代清楚。
- **消费者与产出的卡**：消费者 = 谁委托 / 使用这轮研究；产出的卡 = 研究结束后由它长出来的
  issue / bug 卡。两者都写相对链接，没有就写 `—`。「产出的卡」是研究 → 卡的反向线索；卡正文里
  再链回题名页，形成双向可回溯。
- **归档**：最后一个活跃消费者离开后，`git mv` 整个题名目录到 `_archived/research/<slug>/`；
  题名页补 `> 归档：YYYY-MM-DD`，`status` 保持 `已定性`（归档靠目录，不设 `已归档`），归档索引只加
  题名一行。材料正文不重写，只修搬迁所需的相对链接。归档后仍可被活跃卡引用；引用不等于让研究「复活」。

## 索引

最近归档 = [dsh-040-application-leverage](../_archived/research/dsh-040-application-leverage/README.md)（2027-01-01，DSH 0.4 应用层借力复核；用户决定暂不推进，保留判断门与触发条件）· [dsh-vendor-040rc2-migration](../_archived/research/dsh-vendor-040rc2-migration/README.md)（2027-01-01，DSH 0.4.0-rc.2 迁移：先保挂载、workflow 退场、Workspace v3/客户端适配；实施卡已结）· [defaults-and-methods-ux-polish](../_archived/research/defaults-and-methods-ux-polish/README.md)（2026-12-31，开题默认弹窗与方法库局部 UX/UI 精细化调优：红蓝对抗排雷 + 二次压榨收敛 17 项并全量落地归档）· [post-05-live-ui-audit](../_archived/research/post-05-live-ui-audit/README.md)（2026-12-31，0.5.0 后真 e2e 逐页巡检；12 项发现归 4 类根因，实验后已修 6 项并验证）· [non-dsh-ux-polish](../_archived/research/non-dsh-ux-polish/README.md)（2026-12-31，实机 12 项巡检经红蓝对抗排雷收敛为 3 项 Wave 1 已全量落地并同步归档）· [sidebar-hub-navigation-reorg](../_archived/research/sidebar-hub-navigation-reorg/README.md)（2026-12-30，Sousa 品牌更名与方案 A 侧栏/全局工作台导航腾挪已全量落地并同步归档）· [cockpit-ui-ux-full-audit](../_archived/research/cockpit-ui-ux-full-audit/README.md)（2026-12-30，Round 1+2 共 53 项发现已由修复卡 Wave 1–4 落地并同步归档）· [what-and-eval-not-how-round4](../_archived/research/what-and-eval-not-how-round4/README.md)（2026-12-30，Wave E–H 四波全部已结归档，跨厂商 `exit 2` 与人工盲审留存 Wave D 后续活跃卡）· [what-and-eval-not-how-round3](../_archived/research/what-and-eval-not-how-round3/README.md)（2026-12-29，Wave A–D 已阶段性收口并归档，跨厂商 `exit 2` / 人工盲审 / 真实失败余项转入活跃跟进卡）· [what-and-eval-not-how-round2](../_archived/research/what-and-eval-not-how-round2/README.md)（2026-12-29，Wave 0–3 已全部落地并归档）· [what-and-eval-not-how](../_archived/research/what-and-eval-not-how/README.md)（2026-12-28，已定性并随 `0.4.28` dev 交付 3 张卡全部已结归档，支柱 4 治理减负延后 `triggers.md`）· [sidebar-cold-projection-and-click-stability](../_archived/research/sidebar-cold-projection-and-click-stability/README.md)（2026-12-28，已定性并随 `0.4.27` 通过 issue 卡落地 S1–S4 归档）· [public-readme-and-brand-showcase](../_archived/research/public-readme-and-brand-showcase/README.md)（2026-12-28，已定性并随 `0.4.26` 落地归档）· [three-plane-prose-and-agent-control](../_archived/research/three-plane-prose-and-agent-control/README.md)（2026-12-27，S1/S2a/S3/S4 已结落地，S2b 延后登记 `triggers.md`）· [story-e2e-round2](../_archived/research/story-e2e-round2/README.md)（2026-12-27，29 张 P0/P1/P2 已修）· [deep-modules-and-layout](../_archived/research/deep-modules-and-layout/README.md)（2026-12-26，二次深查后的窄卡已落地）· [shape-data-and-evals-adoption](../_archived/research/shape-data-and-evals-adoption/README.md)（2026-12-26，9 张卡全部已结落地）· [story-e2e-round1](../_archived/research/story-e2e-round1/README.md)（2026-12-25，BUG-1235/1236/1237 已修）· [classics-round8](../_archived/research/classics-round8/README.md)（2026-12-25，38 张 P1 已修）· [cross-plugin-service-architecture](../_archived/research/cross-plugin-service-architecture/README.md)（2026-12-25，Phase 0/1 已结）；更早 = [agentic-bug-prevention](../_archived/research/agentic-bug-prevention/README.md)（2026-12-24，缺陷预防链试点与边界落地）；更早 = [classics-round7](../_archived/research/classics-round7/README.md)（2026-12-23，62 张已修入库）；同日归档 = [classics-round6](../_archived/research/classics-round6/README.md)（2026-12-23，56 张已修入库）· [classics-round5](../_archived/research/classics-round5/README.md)（2026-12-23，83 张已修入库）；更早 = [classics-round4](../_archived/research/classics-round4/README.md)（2026-12-22，51 张已修入库）；更早 = [quality-at-commit](../_archived/research/quality-at-commit/README.md)（2026-12-21，深缝层与提交期防线 Note 已落地）；更早 = [classics 探索批复盘](../_archived/research/classics-batch-retro/README.md)（2026-12-20，预防资产 Issue 已结）；更早 = [DSH 0.3.0 升 pin 迁移适配](../_archived/research/dsh-vendor-030-migration/README.md)（2026-12-15，Issue 卡已结）；更早 2026-12-15：[V7 方法与档案](../_archived/research/preference-entry-and-hub/README.md)；2026-12-14：[单代理 Harness 双系统借调研](../_archived/research/single-agent-harness-borrowing/README.md)。

归档题名见 [_archived/research/README.md](../_archived/research/README.md)；本页只列活跃题名，不重复逐文件清单，也不抄状态（状态正本 = 题名页）。

## 收什么 / 不收什么

- **收**：服务活跃卡、值得保留的调研材料——推敲时攒的、被卡引用的、喂毕业判断的；半成品合法。
- **不收**：抛弃型草稿（按 [AGENTS.md](../../AGENTS.md) 留在树外）；价值越过所有卡的留存型参考
  （留存语义归 docs 索引——[docs/README.md](../../docs/README.md) 与 [reference/external.md](../../docs/reference/external.md)）。

## 维护

- 新研究先建题名目录与题名页，再写材料；不要先在 shelf 根落文件。
- 题名页的「消费者 / 产出的卡」随卡的生命周期更新；卡片归档时，若研究已无活跃消费者，整目录迁走。
- 本页只列活跃题名一行；归档索引一题一行。逐文件清单不在两个索引里重复。
