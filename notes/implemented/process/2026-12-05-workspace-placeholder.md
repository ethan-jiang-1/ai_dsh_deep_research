# Agent Note: 研究工作区整树不入库（dev 实例 = 运行态占位）

Status: implemented

## Problem

`research-workspace/` 的 git 边界是增量长出来的：早期设计 track「工作区资产 + drafts/ 开发证据」，
D40 把资产（手册/NODES/判型库/run 模板）收进 pack `content/` 后，剩余 tracked 面只剩 `drafts/` 的
4 个文件（3 份开发证据草稿 + 其内 `.gitignore` 白名单）。这层残留跟踪暴露出三类问题：

- **类别错位**：按 git-boundary 三问判据，drafts 过程稿命中第③问——只对某台机器/某个人/某次
  开发现场为真；它不进安装包、不被任何门禁消费内容，docs-consistency 只断言"目录在场"。
- **库 ≠ 现场**：tracked drafts 让 CI fresh clone 绑上开发机工作区现场（docs-consistency
  2026-11-03 注释即为绕这一绑定的补丁）；`git status` 常年残留工作区未跟踪物，`git add -A`
  每次都有扫进工作区现场的风险。
- **机制死重**：`drafts/.gitignore` 白名单（`*` + 白名单）在白名单清空后只剩机制成本；
  blanket ignore 后无用武之地。

用户 2026-12-05 指令：research-workspace 不应该进 Git——这个目录本身只是个 placeholder。

## Decision

- **`research-workspace/` 整树 = 运行态占位（placeholder），一律不入库**：`.gitignore` ①段
  以一条 blanket 规则 `research-workspace/` 取代原 4 条分段规则（含 symlink 语义——原
  `drt_*` 无尾斜杠防桥接 symlink 误入的技巧随整树 ignore 一并覆盖）。
- **4 个 tracked 文件退场**（`git rm --cached`；内容仍可 `git show HEAD:research-workspace/drafts/<file>`
  从历史找回，不追溯改写）。
- **机械断言住 verify 门禁**：`secrets-untracked` 加宽「tracked 清单零 `research-workspace/` 项」
  （失败对象 + 规则 + 修正入口；红证 = 注入案例 `secrets-untracked-workspace-leak`）。
  初稿曾把断言写进 tests/checks/repo/docs-consistency.test.ts（git ls-files），被 layering
  守卫拦下（tests/ 层禁 spawnSync/child_process，BUG-010）——git 态断言归 judge 面，
  keyless 纯 fs 面只保布局枚举。
- **同变更同步**：边界正本 [git-boundary.md](../../../docs/contracts/git-boundary.md)
  （贡献者 bullet + 绝不进 git 段）、根 AGENTS.md 布局行。
- **取代声明**：本篇收回 `_backlog/_archived/settled_issues/2026-10-25-workspace-ownership-and-upgrade.md`
  中「drafts/ 开发证据 track」的设计面（冻结件不编辑，本篇为现在时正本）；
  [git-boundary-policy Note](../../archived/process/2026-10-25-git-boundary-policy.md) 的三问判据与 tracked 生成物
  三件齐规则不受影响，本篇是其第③问在工作区上的应用收口。

## Alternatives considered

- **把 3 份草稿迁进 `notes/`/`_backlog/` 再 track**：Notes 只收决定理由、_backlog 只收问题
  澄清与证据池；把工作区过程稿升格进去 = 类别错位，且每篇都要人守新鲜度。需要长期保存的
  内容应按其性质自觉升格，而非整目录连带。输。
- **保留 `drafts/.gitignore` 白名单机制**：白名单机制服务于"个别夹具要 track"的场景；本决定
  后该场景不存在（真夹具住 `tests/fixtures/`、`snapshots/`、`probes/`）。机制空转 = 死重。输。
- **放一个 `.gitkeep` 保住目录**：空目录没有 tracked 消费者——run 通道前置补登
  （run-kickoff `workspace/create`），用户工作区 = 任意目录（首屏/`DEEP_RESEARCH_WORKSPACE`）；
  track 占位文件本身违背"占位不进库"。输。

## Consequences

- **代价 = 工作区过程稿自此无版本史**：需要长期保存的内容必须在撰写时自觉升格到
  `notes/`（决定理由）/`_backlog/`（证据池）/`tests/`（回归语料）；换来 fresh clone、CI、
  `git status`、`git add -A` 四者不再绑开发机现场。
- **代价 = 历史补丁面退役**：docs-consistency 不再需要"只对 tracked drafts 校验"的特判注释；
  换来一条更简单的机械事实（tracked 清单为空）。
- **残留风险**：旧草稿只能从 git 历史找回（随仓库 clone 可得）；若有人在本机删了历史则不可
  恢复——长期价值内容应升格，此约束靠 review 把守，无门禁。

## Verification

- `git ls-files research-workspace/` = 空；`git check-ignore` 对 `method-library.md`、
  `drt_*`、`drafts/*` 全部命中 blanket 规则。
- 注入案例 `secrets-untracked-workspace-leak`：`gates.e2e --gate=secrets-untracked` 全红
  （含新案例）、对照组全绿——门禁对真实回归可红。
- `pnpm verify` + `pnpm test` 全绿（keyless 面；CI fresh clone 不再依赖任何 tracked 工作区文件）。

## Related

> 来源：用户 2026-12-05 指令——research-workspace 不应该进 Git，目录本身只是 placeholder。
