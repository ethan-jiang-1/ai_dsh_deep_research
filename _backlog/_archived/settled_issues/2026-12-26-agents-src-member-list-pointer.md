---
status: 已结
opened: 2026-12-26
---

# 推敲：根 AGENTS 的 `src` 成员手抄清单改为目录指针

> 立卡：2026-12-26 ｜ 状态：已结（2026-12-26 已落地并通过全量回归） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：none — 既有 [docs/AGENTS.md](../../../docs/AGENTS.md) 的零缓存写作规则与本研究记录承载；机械文档清理，不另写 Note（业务验收 owner：用户）
> 审查：已自审 — 仅改一行文档指针；全量 verify/test 与真模型入口链探针通过，无代码、规则或发布面变化

**问题与期望结果：** `AGENTS.md:25` 的 `src/{…}` 成员枚举只有 14 项，而 `packages/deep-research-pack/src/` 顶层已有 18 项：漏了 `domain.ts`、`hitl.ts`、`research-tools.ts`、`review-readiness-tool.ts`。期望只把这段枚举换成 `src/` 加生成参考指针，不再维护第三份成员清单。
**当前情况：** 初筛曾把「最小命令表」也列为清理对象，二次核对已推翻（见研究材料实验 2：`docs/policy.md:17`、nvmrc 冷启动 Note 与三个门禁/测试都依赖它），故本卡只解 `src` 枚举，不动命令表。隔离 worktree 已对同一行补丁实测：`pnpm verify` 全绿、`pnpm test` 415 files / 3,606 tests passed；入口链探针基线 1/1 通过，补丁后先一次 Q2 被既有词面规则误拒（答案语义正确），重跑 3/3 全过。证据 = [deep-modules-and-layout 研究](../research/deep-modules-and-layout/README.md)。
**未决问题：** 无。
**下一步：** 已结案归档。

## 已知与未决

- **ADR / 否决边界：** `docs/AGENTS.md` 明确反手抄清单；`docs/policy.md:17` 将「最小命令表」归根 AGENTS，故本卡**不**删它；`notes/implemented/process/2026-12-13-nvmrc-and-bootstrap-node-floor.md` 只约束首跑命令表，保持原样。没有相反的 `notes/rejected/` 决定。
- **排除：** 不动布局表、`最小命令表`、`docs/policy.md`、测试门槛、包源、发布面；不新增门禁/依赖。`package-catalog.generated.md` 只代表公开导出面，不声称列出全部源码成员。

## 方案与取舍

1. 将 `AGENTS.md:25` 中的 `src/{…}` 枚举替换为 `src/` + 指向 `docs/reference/package-catalog.generated.md` 的 Markdown 链接（显示文本 `package-catalog.generated.md`），保留指向 `docs/contracts/client-ui.md` 的既有链接。
2. 保留该行必须含的 `content/`、`研究手册`、`模板` 与所有现有链接；不改行外的任何内容。
3. 备选是只补 4 个漏项——会继续维护会腐烂的第三份清单；备选是删除整个布局/命令表——与现行合同冲突，已在研究材料中否决。

## 判据形状

不适用（单行文档指针，不引入/修改机器判据）。

## 验收标准

1. `AGENTS.md` 不再含 `src/{…}` 成员枚举；该行改为 `src/` + 生成目录指针，保留原有 `content/`/研究手册/模板与 `client-ui` 链接，其他行零变化。
2. `pnpm verify` 全绿；`pnpm test` 全绿（参考实测 415 files / 3,606 tests）；因触及 AGENTS，再跑 `entry-chain-probe` 并记录实际结果。
3. `git diff --stat` 只涉及 `AGENTS.md`（及必要的机械文案校正，如果有则单列）；不新增门禁/依赖/Note。

## 关闭条件

上述验收满足，同变更归档本卡并更新研究题「产出的卡」；这是机械文档清理，按 notes 三问走 `none`，不人为造 Note。

## 实施记录

- 2026-12-26：`AGENTS.md:25` 的 `src/{…}` 枚举已替换为 `src/` + 公开导出面与驾驶舱参考链接；仅此一行。
- 主树实际运行：`pnpm verify` 全绿；`pnpm test` 415 files / 3,606 tests passed（95.07 s）；`node probes/behavior/entry-chain-probe.ts --port 3116 --runs 1` ALL PASS（Q1/Q2/Q3 与 transcript 审计）。
- 交付审查：已自审；无代码、依赖、测试门槛或发布物变化。研究题与本卡同变更归档。
