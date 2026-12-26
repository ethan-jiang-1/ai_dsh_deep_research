---
topic: 2026-12-26 deep-modules-and-layout：深模块、静态边界与零缓存导航能否被本仓吸收
intent: 初筛后按用户要求做隔离实测与合同反查；把候选压到一条可证明安全的文档指针改动，其余明确否决或留触发条件。
---

# Deep Modules & Layout：二次深查后的吸收边界

## 结论（当前）

**只有一条可安全落地的窄候选，已经重新 induce 为 issue；不推动任何代码移动或目录重构。**

1. [根 AGENTS 的 `src` 成员手抄清单改为目录指针](../../settled_issues/2026-12-26-agents-src-member-list-pointer.md)：`AGENTS.md:25` 的 `src/{…}` 枚举只有 14 项，盘面已有 18 项（漏 `domain.ts`、`hitl.ts`、`research-tools.ts`、`review-readiness-tool.ts`）。仅把这段枚举换成 `src/` + 公开导出面链接，**不动命令表、布局表或代码**。已在隔离 worktree 实际打出该 diff：全量 `pnpm verify` 绿、全量 `pnpm test` 415 files / 3,606 tests 绿。
2. **不推动「删掉根最小命令表」**：它与 `docs/policy.md:17` 的载体分工、`nvmrc` 首跑 Note、`prereq-sync` / `docs-consistency` / `run-driver-contract` 的既有合同相撞。把它压成指针在现有测试上也能绿，但测试空白不足以保证模型冷启动时不丢命令，不能拿绿灯冒充高置信。
3. **不搬路径深度/Barrel/dependency-cruiser 规范**：客户端已有带负控的三层域边界，`src/lib` 与测试以导出的文件级 interface 取证；全仓 246 个 `.ts/.tsx` 的 895 条相对模块引用（另 49 条 `.css` 跳过）静态扫描零循环。没有该改动要解决的实证问题。
4. **深模块词表与 `design-it-twice` / `hotspot-architecture-scan` 已在可达基线里；本轮没有 `Strong` 重构候选**。近期热点 `src/client/research-final/` 的 fresh-context 扫描只有两处 `Worth exploring`，不创建重构 issue；以复发为触发条件。

## 来源与本仓现状

来源为 `/Users/bowhead/mattpocock-skills/_for_coding_agents/02-deep-modules-and-layout`（`INDEX.md` 与五份兄弟材料）。其中 `codebase-design`、`deepening`、`design-it-twice` 对应能力已见于 `_backlog/methods/README.md:49-58` 的固定基线 `fad9000`；不把本地 digest 当新的权威正本。

| 来源主题 | 本仓已有什么 / 实测 | 本轮处置 |
|---|---|---|
| 深模块词表、deletion test、interface 即测试面 | `_backlog/methods/requirements-synthesis.md:22` 已指向 `codebase-design`；`.agents/skills/reviewing-a-delivery/SKILL.md` 的「双编辑抗脆标尺」要求改行为必红、等价内部重构不红 | 已在技能挂链中；无实际摩擦证明还要复制一份词表 |
| `deepening` 的 4 类依赖 + SDK-style port + old unit tests 替换 | 没有同时通过 deletion / surface reduction 测试的当前目标簇；`fetch-fallback/config.ts` 与 `research-final` 已有按需抽出的 seam | 不新造 port，不为未发生的换实现预留 seam |
| `design-it-twice` 并行互斥探索 | `docs/guides/dev-loop.md §1.3` 已有高风险独立探索与「5 放 3 删」；来源也定为高杠杆条件流 | 当前无待定核心 interface，不新增流程 |
| 目录深度定公私、依赖检查器、tests only via entrypoints | `checks/lib/repo/client-domain-graph.ts` 机械把守 contract/domain/assembly；`tests/checks/repo/client-domain-graph.test.ts` 正控 + 7 条注入违例负控；本轮跑该测试 2/2 passed（405 ms）。`tests/` 中 548 条相对 import 行直接指向 pack 源文件，文件导出就是这些纯模块的 interface | 不全局上 `dependency-cruiser`，不把「所有子目录默认私有」当通用规则 |
| `hotspot-architecture-scan` | 对近期热点 `src/client/research-final/` 做了一次 fresh-context 只读扫描（见下） | 无 `Strong` 候选，不创建重构 issue |
| 规则按语境分层、零缓存、1 跳强指针 | docs 预算、生成参考、`entry-chain`、一屏入口链已生效且由门禁把守；根 AGENTS 的 `src` 枚举已实锤漂移，而「最小命令表」是明文合同，不能当缓存删掉 | 只删 `src` 枚举并挂指针；命令表保留 |

## 实验 1：手抄 `src` 枚举确实漂移

在 commit `6dfda336` 的盘面上做只读比对（未改生产文档）：

- `packages/deep-research-pack/src/` 顶层 18 项；`AGENTS.md:25` 的 `src/{…}` 清单只有 14 项，漏 `domain.ts`、`hitl.ts`、`research-tools.ts`、`review-readiness-tool.ts`（都是现存入口）。
- `AGENTS.md` 14,838 B，预算 16,384 B；`src/{…}` 枚举本身 180 B。用「`src/` + 公开导出面链接」替换后为 14,760 B，只省 78 B。**这不是预算改造，是清除会继续腐烂的第二个家。**
- 全仓仅该行出现这串枚举（快照、fixture、测试无副本）；没有引用它的测试字面量。包发布面不包含仓根 `AGENTS.md`，所以没有发布包 API/安装形态影响。

## 实验 2：深查「删最小命令表」，它其实不是缓存清理

初筛曾把「根最小命令表」当作零缓存候选；二次核对发现它承担现行合同，不能顺手删：

- `docs/policy.md:17` 明定 `AGENTS.md` 的载体范围含「最小命令表」。
- `notes/implemented/process/2026-12-13-nvmrc-and-bootstrap-node-floor.md` 要求根 AGENTS 的首跑表写清 `nvm use`、`source tools/env.sh`、Node 门槛与 `pnpm typecheck:noemit`（修补过真实冷启动失败）。
- `checks/verify/gates/b-pack.ts:184-210` 的 `prereq-sync` 要求根 AGENTS 包含 `engines.node`；`tests/checks/repo/docs-consistency.test.ts:160` 要求字面 `口径 = guides/dev-loop.md §2`；`tests/run/channel/run-driver-contract.spec.ts:231-232` 要求根 AGENTS 保留 `danger-full-access` 警告。
- 我在隔离 worktree 里试过一版压成一段的「命令入口」替代文案：12 道相关 verify 门禁 + 3 个测试文件 47 tests 全绿；但这是把政策/Note 的约束绕开，不是证明冷启动导航仍成立。故**不 promote 这条**，也不改 `docs/policy.md`。若未来要重开，须作为独立架构决定，带着全量验证与模型行为证据，不能混在这次吸收里。

## 实验 3：仅删 `src` 枚举的隔离实测

在 `runtime/deep-modules-layout-exp` 的 detached worktree 中只改 `AGENTS.md:25`，把枚举替换为 `src/` + 指向 `docs/reference/package-catalog.generated.md` 的 Markdown 链接（显示文本 `package-catalog.generated.md`），并保留指向 `docs/contracts/client-ui.md` 的既有链接。测试结束已还原主树内容并移除 worktree。

- 相关 12 道 verify：全 PASS（`md-links`、`md-anchors`、`doc-paths`、`doc-budgets`、`entry-chain`、`call-surface`、`prereq-sync`、`count-free`、`doc-now-only`、`surface-claims`、`docs-reference-fresh`、`backlog-liveness`）。
- 3 个直接消费者测试：`docs-consistency.test.ts`、`navigability-contract.test.ts`、`run-driver-contract.spec.ts` 共 47/47 PASS。
- 主树带该一行补丁跑全量：`pnpm verify` 全绿；`pnpm test` **415 files / 3,606 tests passed**（102.12 s）。主树 `AGENTS.md` 已自动还原。
- `entry-chain-probe`（真模型，1 run）：未补丁基线 1/1 PASS；补丁后第一轮 Q2 语义正确（「只有决定需要显式评审、需要持久保留理由时，才…建 RFC」）但被既有词面规则漏接（要求短语「持久决定 + 显式评审」相邻），Q1/Q3/transcript 审计 PASS；补丁后重跑 `--runs 3` 为 3/3 PASS（pass@1=100%，CI95 43.9–100%）。结论是词面召回有波动、未见补丁导致的确定性退化；**不把 0/1 的原始结果藏掉**。
- 额外只读静态图：全仓 `packages/deep-research-pack/src` + `mcp/src` 共 246 个 `.ts/.tsx`，895 条相对 import/export/动态 import（49 条 `.css` 按非脚本跳过）——**0 个循环 SCC**。这是自写临时检查，不是新门禁；它支持「现在没有必要再加无循环依赖门禁」。

替换后的 `src/` 不声称完整列出成员；盘面是文件成员的正本，[package-catalog.generated.md](../../../../docs/reference/package-catalog.generated.md) 是公开导出的生成正本。只保留这两个方向，不再维护第三份列表。

## 实验 4：边界已有机械咬合；热点扫描没有 `Strong`

`checks/lib/repo/client-domain-graph.ts` 的 Layer 0（`contract/` + `locales/`）、目录自动发现的 Layer 1 域、仅 `apply.ts` / `index.ts` 的 Layer 2 边界已覆盖兄弟互调、倒灌、动态绕入、跨父目录绕回；不加逐包手抄配置。没有必要为了形式照搬 `dependency-cruiser`、重排 `src/lib` 或增加 `index.ts` 桶。

热点限定 `src/client/research-final/`：`git rev-list --count --since='2026-12-15'` = 13 个提交（同期 `src` 相关 38 个），所以值得扫描、不是冷代码。fresh-context 只读子代理（未看本轮结论）判定：

- 新抽出的 `final-bundle-state.ts` / `useFinalBundleLoader.ts` 通过 deletion test：删掉 union/epoch/loader 会把加载组合与迟到响应处理散回页签，不是 pass-through；不必重切。
- 两处 `Worth exploring`：`ResearchFinalTab.tsx:232-246` + `FinalToolbar.tsx:38-57,133-143` 多次组合视图可用性/展示 flag（`final-studio-sub.spec.ts:478-491` 穿过一个生产不可达 flag 组合）；证据预览的请求代际/去重在 hover 与 inspector 重复。
- 均未到 `Strong`，继续拆可能只是把同一组 flag 改名；**重开条件**：视图可用性/提示再次出现 bug，或证据预览并发问题复发。本轮不代码重构。

## 不采纳 / 暂不处理

- **不新增通用深模块技能或 `CODING_STANDARDS.md`**：已有 codebase-design 方法入口与分领域合同；「实现/审查上下文压力分家」是未在本仓实测的流程建议，补并行 owner 成本无证据。
- **不装 `dependency-cruiser`、不全局强制 path-depth 私有目录 / tests-only-through-entrypoints**：当前无违例要解；文件级纯函数测试是本仓 keyless 取证方式。
- **不再提出「删根命令表」**：见实验 2；这是现行 `docs/policy.md` 明文合同 + nvmrc harness 的冷启动修补，删它需要独立架构决定，不是本次吸收的碎片。
- **不把 `Design It Twice` 常规化**：只对高杠杆、interface 未定的核心 module 用；当前没有这样的目标。
- **不因零循环扫描而马上加新门禁**：一次全仓 0 违例只是读数，没有复发证据；临时扫描不是门禁替代品。

## 证据边界

- 只研究本地来源与本仓 `6dfda336` 盘面；未联网核对来源上游当前版本，不把 digest 的「上游 beta」当已核实的上游合同。
- 运行的验证：`node` 只读比对清单/字节；`client-domain-graph` 测试；隔离 worktree 的 12 道 verify + 3 个测试文件 + `entry-chain-probe`；主树补丁下的全量 `pnpm verify` + 全量 `pnpm test`；一次性 import 图扫描。未跑浏览器/构建/L4 模型的长程测试（该一行补丁不触及交付物）。
- 未改生产代码、测试、规则、AGENTS 或 owner 文档。主树研究文档之外只有被删除的初筛 issue；随后重新 promote 的窄卡见 [issue](../../settled_issues/2026-12-26-agents-src-member-list-pointer.md)。worktree 是临时实验，不进入交付。
- `entry-chain-probe` 的 0/1 首轮是词面判定与模型措辞的噪声，不是自动通过；3/3 重跑与基线各 1/1 都只证明三问召回，不证明所有导航与命令冷启动能力。

## 来源锚点（本地只读）

- `/Users/bowhead/mattpocock-skills/_for_coding_agents/02-deep-modules-and-layout/INDEX.md`：词表、六条公理、7 种伪架构、分支路由。
- 同目录 `deepening.md`、`design-it-twice.md`、`directory-and-boundaries.md`、`hotspot-architecture-scan.md`、`repo-navigation-and-rules.md`。
- 本仓方法基线：`_backlog/methods/README.md:49-58`（外部技能来源与固定版本 `fad9000`）。
