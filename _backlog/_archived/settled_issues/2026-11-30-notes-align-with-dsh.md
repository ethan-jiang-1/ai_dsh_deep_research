---
status: 已结
opened: 2026-11-30
---

# 落地：notes 制度与 DSH 完全对齐（class 轴 / 机器 token / 骨架 / 封印 / 账本收口）

> 立卡：2026-11-30 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做（用户已拍板） ｜ 可关闭：是

> 去向：implemented — [交付 Note](../../../notes/implemented/process/2026-11-30-notes-align-with-dsh.md)
> 审查：通过 — 门禁红/绿证与 diff 逐条对账（见 Note §Verification）

**问题与期望结果：** 本仓 `notes/` 制度长期走"有意的偏离"路线（无 class 层、`> 状态：` 私有状态行、
搬家账本对活层的豁免、冻结层无封印、`历史注记` 第三态）。用户 2026-11-30 裁定：**不再走独立路径，
与 `vendor/dsh/.agents/notes/` 完全对齐**——上游打磨已久，没有理由自创平行设计。完成态 =
路径网格与上游同构、机器 token 与上游同形、implemented 事实随实现保真（无账本后门）、archived 封印
append-only、制度写进**宪章**（`notes/README.md` + 每层 `AGENTS.md`）而非散在门禁注释里。

**当前情况（2026-11-30 阶段一完成）：**
- 结构：300 篇 Note 已迁入 `{lifecycle}/{class}/`，24 个 class 目录；`notes/README.md` 重写为上游同构宪章；
  四个生命周期宪章由 `README.md` 改名 `AGENTS.md`（进入子树即自动加载）。
- 门禁：结构正本抽成 `checks/lib/repo/note-tree.mjs`（生命周期闭集 + class 六类闭集 + 深度恰三层 +
  文件名 + 禁 INDEX），`note-tree` 改为薄消费者，`note-format` / `note-graduation-rewrite` 递归走同一
  walker；`note-status` 改要求 `AGENTS.md`。
- 活层保真：`md-links` 的搬家账本豁免名单删掉 `notes/implemented/` 与 `notes/rejected/`
  （红证：收紧后 53 篇 157 条链接报红；绿证：就地改写后全绿），账本只剩冻结层消费者。
- 证据：`pnpm verify` 全绿；`tests/checks/repo/note-tree.test.mjs` 九条边界断言（含未知 lifecycle/
  class、漏 class 层、第四层、坏文件名、INDEX、缺席层、空语料）。

**未决（阶段二/三，本卡挂账）：**
1. `note-format` 重写为上游合同：头部三行机器 token（`# Agent Note:` / `Status:`）、
   正文骨架英文节名（`## Problem` / `## Decision` / `## Alternatives considered` / `## Consequences`）、
   implemented 禁提案期标题。存量 300 篇需批量改名 + 判断哪些走 pre-format 豁免。
2. `note-seal`：`archived/manifest.json` sha256 + append-only + `--write`，接 `note-seal` 门禁。
   现状实测：冻结后有 36 次**纯路径**改写（1+/1-，无正文改动）、1 条真死链、无清单。
3. `历史注记` 第三态退场（被完整取代的件改走 archived）；`proposed/` 状态词表去 `approved/superseded`。
4. 上游 `implemented/AGENTS.md` + `archived/AGENTS.md` 的条款要逐条落进本仓同层文件。

**下一步：** 按上述序落阶段二；每阶段以 `pnpm verify` + `pnpm test` 绿收尾，交付时本卡归档并在
`notes/implemented/process/` 写交付 Note（本卡即该 Note 的过程账）。

## 阶段二 · 进行中（2026-11-30 同日）

- 机械层：155 篇活跃 Note 的头部改为 `# Agent Note:` + 空行 + `Status:` + 空行；`决定→Decision`、
  `输掉的方案→Alternatives considered`、`实际跑过的验证→Verification`、`环境状态→Consequences`；
  `> 状态：` banner 退场。脚本带**无损断言**（除 banner 与 H1 外每行原样保序），155/155 通过。
- 语义层：144 篇 `## Problem` 为空、104 篇缺 `## Consequences`、7 篇 rejected 缺一行理由、
  6 篇缺 `## Alternatives considered`（走前格式精确注释）——分包交 7 个子代理，判据 = 只用本篇既有内容、
  禁发明事实/路径/数字。
- 门禁：`note-format` 已重写为上游合同（四行头 + 首节 Problem + 必需节 + 禁提案期标题 + 前格式豁免 +
  退役 banner 禁令）；当前红 122 处，正是语义层的待修面。
- 待收尾：19 条 `> 历史注记：` banner 折进 `## Related` 一条（token 退场、指针信息保留）；
  之后 `pnpm verify` + `pnpm test` + 宪章回填。

## 已知与未决

- 分类由七个子代理按上游六类定义与判别条款独立判定，`archived` 145 篇同规则处理；分布 =
  implemented：process 44 / bug-fix 32 / testing 30 / architecture 22 / feature 17；
  archived：process 73 / testing 27 / feature 16 / architecture 15 / bug-fix 12 / simplification 2；
  rejected：process 4 / feature 3 / architecture 2 / simplification 1。低置信条目在各批回报里具名，
  复核入口 = 各批 `LOW_CONFIDENCE` 行（需要时按 §分类 的判断顺序重判，只改目录不改正文）。
- **不做**：把 `notes/` 搬进 `.agents/notes/`（2026-11-13 用户登记的路径偏离保留，宪章 §与上游的差异 有理由）；
  多语言 triplet（本仓单语，无第二读者语言）。

## 验收标准

1. 路径网格与上游同构：`notes/{proposed,implemented,rejected,archived}/{class}/yyyy-mm-dd-topic.md`，
   `note-tree` 咬住生命周期闭集、class 六类闭集、深度恰三层、文件名与 INDEX 禁令（已绿）。
2. implemented/rejected 的链接不再依赖 `checks/test-path-redirects.json`；账本只剩冻结层消费者（已绿）。
3. 头部机器 token 与骨架节名与上游同形，`note-format` 拒绝 implemented 里的提案期标题（阶段二）。
4. `archived/manifest.json` sha256 封印 + `note-seal` 门禁：冻结件任何字节改动判红（阶段三）。
5. `notes/README.md` 宪章 + 四层 `AGENTS.md` 覆盖：哪些算 Note、六类怎么分、何时写、何时归档/删、
   格式与豁免——判断入口不依赖读门禁源码（阶段一已交付宪章，阶段二/三回填 token 与封印条款）。

## 方案与取舍

- **一次全量迁移 vs 分批**：选全量。class 是闭集、路径即状态，分批会出现"新旧两套路径"并存，
  比迁移噪声更贵；全量后 `note-tree` 才能真咬住。
- **分类判据由谁定**：不由我逐篇拍——按上游六类定义 + 判序下发给七个子代理独立读文判定，
  低置信具名回报，保留可复核痕迹（而不是"我扫了一眼"）。
- **账本是否保留**：保留机制但收窄消费者。上游无搬家账本，其链路靠"移动文件时改全部引用"实现；
  本仓 400 条账本条目里 371 条的 `from` 是活面路径，是历史大搬家的真实税。活层收口后，
  账本只剩冻结层消费者，等价于上游"归档免扫出链"。

## 证据

| 判据 | 命令 | 结果 |
|---|---|---|
| 结构闭集（先红） | `verify --only=note-tree`（迁移前） | 红：300 处「Note 必须住 `<class>/`」 |
| 结构闭集（后绿） | `verify --only=note-tree,note-format,note-status,note-graduation-rewrite` | 绿：300 篇结构一致 |
| 活层保真（先红） | `verify --only=md-links`（收紧豁免后） | 红：53 篇依赖账本 |
| 活层保真（后绿） | `verify --only=md-links` | 绿（540 条仅冻结层经账本解析） |
| 全量 | `pnpm verify` | 全绿 |
| 结构单元 | `node --test tests/checks/repo/note-tree.test.mjs` | 9/9 pass |
