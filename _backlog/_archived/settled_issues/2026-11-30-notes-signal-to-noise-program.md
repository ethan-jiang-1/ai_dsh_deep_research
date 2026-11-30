---
status: 已结
opened: 2026-11-30
---

# 推敲：notes 信噪比两条轨道——当前打扫 + 今后防线（Goal-Driven 实施卡）

> 立卡：2026-11-30 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：none — 政策层 = [RFC](../../../notes/proposed/process/2026-11-30-notes-rule-surface-contract.md)（保持 `proposed`，评审归用户）；机械面 = `note-format` / `note-owner` / `note-seal`；残余 = C6
> 调研依据：[notes 信噪比体检](../../research/notes-signal-to-noise/README.md)（[材料](../../research/notes-signal-to-noise/2026-11-30-notes-signal-to-noise.md)）

**问题与期望结果：** `notes/` 同时出现三类症状：① 与代码/prompt 不一致（4 道事实门禁整树排除 notes，11 篇引已删除的 `docs/evaluation.md`，13 篇仍带已退役的 `> 历史注记`）；② 收件随 agent 波动（59 篇轮次框架、39 篇 fix 标题、23 篇逐文件清单，Note 变成 bug 卡的交付报告副本）；③ 废弃件变噪声（19 篇零入链，本仓 2026-10-08 体重检已实证归档判据 8/8 被对抗证伪）。期望结果：把「当前打扫」与「今后防线」分成两条轨道——打扫清掉已知为假/已退役/无主的件，防线让新漂移、无主、空承诺很快变红，并把「Note = 规则 + 表面 + 时间戳证据」固化进收件、门禁与 review。

**当前情况：** 体检已定性（[材料](../../research/notes-signal-to-noise/2026-11-30-notes-signal-to-noise.md)）；`issue → note` 的载体判定已按「bug 默认 `none`、批量共享根因不是 Note 触发器」改毕（见 §四）；**Wave 0 与 Wave 1 已完成**：C1（13 篇第三态 → 0、token 红集、9 篇死引用）、C2（收件三问 + 3 篇校准样例 + 五个消费面）、C3（`note-owner` 门禁 + 13 篇零承接边清零 + 38 篇阶段二残余）；政策 RFC 已建待评审。**Wave 2 进行中**：C4 已结（5 篇 Oracle 试点；门禁不加）；C5 归档体检待开工（候选清单 + 逐篇判定 + 报告对账）。

**已定（owner，2026-11-30）：** 三处按长期正确取：① C3 用**双向** owner 边（出链或现行面入链都算）——D 台账从反向拥有 45 篇，只求出链会逼出伪链接；红 corpus = 13 篇，严格 67 篇清单留作 C5 残余。② C3/C5 切分按「13 无主件归 C3、文体型归 C5」执行；若 C3 已归档某篇，从 C5 名单去重。③ 政策层走 `notes/proposed/process/` RFC，C3 设计稳定后同变更建，不直接改宪章。

**下一步：** Wave 0 开工（本卡已翻 `待落地`）：C1 先清死引用与第三态并加 token 红集，C2 补三篇校准样例；每张子卡独立红→绿并回写本卡。

## 一、两条轨道

| 轨道 | 目标 | 卡 | 性质 |
|---|---|---|---|
| **A 当前打扫** | 把已知为假、已退役、无主的件清掉 | C1、C3 的无主件处置、C5 | 一次性，判断重，产出是语料 |
| **B 今后防线** | 让新漂移、无主、空承诺很快变红 | C2、C3 的门禁、C4、M0 的 token 红集 | 持久，机械优先，产出是门禁与判据 |
| **M 政策** | 把「Note = 规则 + 表面 + 时间戳证据」写进宪章 | Wave 1 的 RFC | 决定，需显式评审 |

两条轨道的交点是 C3：它的门禁需要先有绿基线（C1），它的红 corpus 又正是 A 轨要打扫的那批件。所以顺序不是「先防线后打扫」或反过来，而是**先清出真基线，再用基线做红证，最后用判据打扫剩下的**。

## 二、波次与依赖

### Wave 0 · 真基线 + 收件单点化

- **C1** [语料清账（已结）](2026-11-30-notes-corpus-fact-cleanup.md)：11 篇死引用、13 篇第三态、`note-format` 的 token 红集。退出 = 0 死引用、0 第三态、红案例绿。
- **C2** [收件单点化（已结）](2026-11-30-notes-intake-single-home.md)：一个准入 owner、分类表澄清、review skill 的 rule/inventory 检查、3 篇校准样例。退出 = 一处可 grep 的判据、四处消费面全部指回它。
- 为什么先做：C1 给出真实绿基线；C2 给出后面所有判断的同一把尺。二者都不改 Note 的决定内容。

### Wave 1 · owner 边 + 政策

- **C3** [owner 边门禁（已结）](2026-11-30-notes-owner-edge-gate.md)：`note-owner` 门禁 + 13 篇零承接边逐篇补 owner；阶段二残余 38 篇（只有卡/Note 入链）留 C5 后收紧。
- **RFC**：[2026-11-30-notes-rule-surface-contract](../../../notes/proposed/process/2026-11-30-notes-rule-surface-contract.md)（已建，待显式评审）：四存储、规则执行等级、owner 边、收件三问与忘记纪律。C3 的设计与它同变更稳定。
- 为什么 C3 在 C5 前：无主件是「机制性」的，先用门禁逼出处置；文体型是「判断性」的，留到 C5 用同一把尺。

### Wave 2 · prompt oracle + 归档体检

- **C4** [prompt oracle 绑定（已结）](2026-11-30-notes-prompt-oracle-binding.md)：5 篇模型可见面 Note 各指一个可解析 oracle；约定 = `## Related` 一行 `Oracle:`；门禁决定 = 不加（`md-links` 已证可解析，模型可见分类器不稳）。
- **C5** [归档体检](2026-11-30-notes-archive-triage.md)：按 `archiving-a-note` 处理轮次框架 / fix 标题 / 逐文件清单 / observation 系列；报告与 `git diff --name-status` 逐条对账，封印。退出 = 批报告对账 + 0 未登记指针 + `pnpm verify && pnpm test` 绿。

### Wave 3 · 复盘与收紧

- 复盘：哪些红证真的咬住了、哪些只是形状；是否需要把「空间清单」也做成门禁（默认不做，先看 C5 后的语料）。
- 度量：median 体量、轮次框架占比、无主件数、oracle 覆盖率；只作观察，不作归档判据。

## 三、Goal 驱动协议

**Objective（可直接作为 `/goal` 目标）：**

> 按 `_backlog/issues/2026-11-30-notes-signal-to-noise-program.md` 的 Wave 0→3 推进 notes 信噪比：Wave 0 清账 + 收件单点化，Wave 1 owner 边门禁 + 政策 RFC，Wave 2 prompt oracle + 归档体检；每波先红后绿，收尾跑 `pnpm verify && pnpm test`，批报告与 `git diff --name-status` 逐条对账。

**每轮协议：**

1. 先立红证（案例、红 corpus、或一条可复跑的检查），再动实现；
2. 只做当前波次，不跨波预做；跨波依赖写在卡上，不靠记忆；
3. 收尾五件：`pnpm verify && pnpm test`、受影响面加跑、卡的状态行与 `去向` 同步、报告写「红 / 绿 / 未跑 / 残余」、commit 只带本波改动；
4. 下一位读者只读卡与材料就能复述问题、判据与未决项。

**停止条件：**

- 同一阻塞连续三轮不转绿 → 卡标 `blocked` 并写精确阻塞因；
- 出现需要删「独有理由」的归档判定而 owner 尚未吸收 → 停，转 `等人拍板`；
- 需要新增一条上游格式差异 → 停，先登记差异与理由；
- 用户叫停或改范围 → 只按用户答复移动。

## 四、已同 diff 落地的载体规则

`issue → note` 的判定已按「bug 默认 `none`」改写，避免计划与现行流程互相矛盾：

- [issue-to-note](../../methods/issue-to-note.md)：新增三问准入（边际价值 / 规则而非清单 / 表面 owner）；bug 默认 `none`；批量共享根因不再是 Note 触发器；Note 不得是交付报告。
- [_backlog/README](../../README.md) 与 [bug-to-fix](../../methods/bug-to-fix.md)：批修复的 Note 只在产出类级规则/守卫时存在，否则卡即批索引。
- [dev-loop](../../../docs/guides/dev-loop.md) §4：先按收件判据选载体，`implemented` 才写 Note。
- [notes/README](../../../notes/README.md)：分类表加一句「class 回答放哪，不回答写不写」。

## 五、判据形状

- **权威事实**：Note 正文的 Markdown 链接、`notes/implemented/AGENTS.md` 的维护义务、`docs/decisions.md` 的 D 行、`checks/verify/gates/c-notes.mjs` 的 token 集。
- **读取方**：`note-format`（第三态 token）、`note-owner`（新）、`gates.e2e`（红案例）、`pnpm verify`。
- **坏输入**：无 owner 链接 → 红；链接不可解析 → `md-links` 红；只有 Note→Note 链接 → 不计 owner；第三态 banner → 红；未登记冻结指针 → `archived-note-pointer` 红。
- **旧形态**：13 篇无主件在 C3 内逐篇处置，不设 grandfather；否则门禁空转。
- **反证**：每个新门禁带一个 `gates.e2e` 案例（注入 → 红 → 还原 → 绿），案例表与 `gates-cases.mjs` 同 diff。

## 验收标准

1. `notes/implemented/` 零 `> 历史注记` banner；零处指向 `docs/evaluation.md`；`note-format` 有对应红案例。
2. `notes/README` 有一处可 grep 的收件判据；`dev-loop`、`issue-to-note`、review skill 全部指回它；3 篇校准样例各带一行「为什么是它」。
3. `note-owner` 上线：13 篇无主件逐篇有 owner 边或已归档；`gates.e2e --gate=note-owner` 绿；台账同 diff。
4. 5 篇模型可见面 Note 指名可解析 oracle；C4 记录「是否加门禁」的决定与理由。
5. C5 批报告与 `git diff --name-status` 逐条对账；零未登记 live→archived 链接；`pnpm verify && pnpm test` 绿。
6. 无新增上游格式差异；若有，登记在 `notes/README` 的差异表并写明边界。

## 七、风险与不做

- **判断仍是软的**：G2（无质量门禁）与 G4（归档判断只有入链可见性）不会消失；本计划只把可机械的边补齐，不假装质量可机检。
- **归档误杀**：C5 对归档决定做 ≥20% 对抗抽样；owner 必须吸收旧篇独有的理由、备选、后果、验证、缺口；对不上就留活跃。
- **门禁假信心**：owner 边只证「有承接」，不证「承接得对」；review 抽样复核语义。
- **不改**：第四层目录、`INDEX.md`、年龄/字数/配额归档、自动从卡生成 Note、`note-format` 的骨架（与上游同构）。
- **不做全量重写**：只处理被新判据判为「现在时结论为假」或「无主」的件；其余按 write-time 触达收敛。

## 九、复盘（Wave 3）

- **真的咬住的红证**：`note-format` 的第三态 token（13 → 0，注入案例先红后绿）；`note-owner` 的零承接边（13 → 0，`note-owner-orphan` 案例）；C1 的 9 篇死引用（`md-links` / 逐篇改写）；C5 的封印（8 篇归档 + 58 条指针 + 153 篇重录，`note-seal` 逐篇复算）。
- **只有形状、没有红证**：C2 的收件三问与消费面指回（`md-links` 只证链接）；C4 的 Oracle 试点（门禁决定是不加，靠 review）。这两块不要在报告里写成「已验证」。
- **度量**：活跃 Note 146 → 138；冻结 145 → 153；第三态 0；`note-owner` 阶段一 138/138；5 行 `Oracle:`；8 篇归档、5 篇 observation 判保留。`docs/evaluation.md` 保留 2 处历史/退役清单提及（已标 C5 候选，非现行引用）。
- **最重要的反证**：genre 指标（轮次框架 / fix 标题 / 逐文件清单）会把 observation 5 篇判成噪声，但逐篇读 Decision 后它们是观察契约的规则（artifact 五态、review verdict 五态、内容谓词）。**先读 Decision，再看指标**；8/8 的教训在本轮重演了一次。
- **残余（C6 承接）**：38 篇只有卡/Note 入链、无现行 owner；74 篇候选未逐篇判；`note-owner` 阶段二收紧；RFC 保持 `proposed` 待评审。触发 = 下次 notes 审计或出现模型可见漂移。

## 八、关闭条件

六条验收全部有证据；Wave 3 复盘写入本卡；政策 RFC 已毕业或明确不毕业；残余候选（未处理的文体型 Note、待观察的门禁）逐条列出并指向下一张卡；`pnpm verify && pnpm test` 绿。
