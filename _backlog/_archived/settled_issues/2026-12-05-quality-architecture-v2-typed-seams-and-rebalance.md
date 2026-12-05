---
status: 已结
opened: 2026-12-05
---

# 推敲：质量工程架构升级（v2）——真类型契约、真 DSH 运行时夹具、全仓共享原语与资产再平衡

> 立卡：2026-12-05 ｜ 状态：已结（M0–M4 全量落地并通过五回归重放与全量验收，2026-12-05） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [2026-12-05-quality-architecture-v2.md](../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md)（业务验收：用户）

**问题与期望结果：** 截至 2026-12-05，本仓已建有 **88,082 行 / 517 文件** 的测试与验证资产（产品代码 **40,288 行 / 196 文件**的 **2.19 倍**）、62 道 L0 门禁与 492 条守卫台账，但在 2026-12-03 至 12-05 经六波探索性测试仍连续漏出 **205 处真实缺陷**（`EXP-001..074` 74 项 + `90ffac42` 6 项 + `BUG-515..639` 125 项，含 **2 P0、116 P1**），且波次呈 `6 → 17 → 25 → 38 → 45` 反向爬升。期望结果：完成本仓质量架构从「第一代 Headless 套件 + 外围流程门禁思维」向「第二代 AI 原生富客户端 DSH 插件标准」的代际跃迁——在不推高总验证维护税的前提下，根治 DSH 边界影子契约假绿、消除同类跨文件 48 小时连环复发、补齐 Push/本地真浏览器执行断档，并用 4 条反虚荣北极星指标驱动长期复利。

**当前情况：** 已完成全仓四个月纵向数据（`BUG-001..639`）、12-03~12-05 六波探索缺陷解剖、源码强转/测试 Mock/CI/门禁审计以及 `vendor/dsh` 上游测试与防御模式对照（见研究题 [exploratory-bug-escape-postmortem](../research/exploratory-bug-escape-postmortem/README.md) 三篇材料，已定性）。所有结构性盲区、已否决错路、分期实施计划（M0–M4）、判据形状与验收标准已收敛完毕。

**未决问题：** 无设计阻塞项；仅保留两项实施期实测校准点：① `tests/cockpit/` 类型检查棘轮在 `.spec.ts(x)` vs `.spec.mjs` 路由接入 `test-placement` 时的最小兼容面以实测 `pnpm verify` 为准；② 热点文件迁出匿名强转时，若遇 `vendor/dsh` 非导出内部字段，统一收口在受审 `dsh-seam.ts` 并附逐行理由，不改 `vendor/dsh/`。

**下一步：** 以本卡作为唯一需求与执行计划正本，设立 `/goal` 按 **M0 → M1 → M2 → M3 → M4** 静默自主推进落地；每里程碑先红后绿、遇障自行克服并如实记录证据，全绿自审后同变更落盘实现 Note 并归档本卡与关联调研目录。

---

## 已知与未决

### 1. 实证事实底座（详见 [解剖数据](../research/exploratory-bug-escape-postmortem/2026-12-05-escape-anatomy-and-data.md) 与 [Owner 反思](../research/exploratory-bug-escape-postmortem/2026-12-05-owner-strategic-shift.md)）

- **产品形态已代际跃迁，但验证设施滞后一代**：产品 40,288 行中 `src/client`（24,651 行，61.2%）+ `src/lib`（11,013 行，27.3%）合计 **88.5%**；全周期 627 张缺陷卡中，W3（11 月中）**127/138（92%）** 爆在自建 `checks/tools`（32,594 行次生 Bug 工厂），W4/W5 **55%→66%** 爆在 `client`（合计 173+ 客户端缺陷）。
- **205 项近期逃逸缺陷的真实构成**：`BUG-515..639`（125 项）中，**44.0%（55 项）** 落于 `2f11b1eb` + `ec8e8462`（两天合入 +9,252 行）直接辐射面，**36.8%（46 项）** 是 UI/UX 完全未碰过的老模块存量债，**19.2%（24 项）** 是前波修复刚改过的文件（含二次回归与多轮剥洋葱）。
- **七大已证结构性盲区**：
  1. **门禁重心倒挂**：62 道 L0 `verify` 门禁中 ~48 道（77%）守文档/Note/Backlog/台账元数据，77 份 `tests/checks/` 测门禁自身；而 `packDepsIssues` 既不在 L0 也不在 Push CI（放行 P0 `BUG-608`），且曾漏扫 ESM 静态 `import`（`BUG-610`）。
  2. **影子契约制造机（170 处强转 + 88% 手写 Stub + 虚高 `canonical`）**：`packages/deep-research-pack/src/` 实测存在 **170 处** `as unknown as` / `as any` / `as { ... }`（热点：`final-target.ts` 19、`health.ts` 13、`src/index.ts` 12、`StartCard.tsx` 10、`client/index.ts` 8、`guards/index.ts` 7）；`tests/cockpit/client/` 50 份 spec 仅 **6 份（12%）** 引入真 `vendor/dsh` 原语，且全仓 334 份测试皆为无类型 `.mjs`（`tests/cockpit` 未进 `checkJs` 棘轮）；`checks/lib/test-infra/asset-ledger.mjs` 只要 `prodImports.length >= 2` 即自动标 `canonical`，导致 `BUG-613`（虚构 `layout.activePanelId`）、`BUG-599`（扁平假 `tool/result`）、`BUG-631`（无重入守卫假 `SessionStore`）全绿逃逸。
  3. **平台表面替换引力与共享态撕裂**：`vendor/dsh/packages/client/ui-workspace/tests/` + `ui-sidebar/tests/` 承载约 **420 KB 类型化交互测试**；`ec8e8462` 禁用 `ui-sidebar` 并覆写 `sidebar.workspaces` 时未建立上游行为对等契约，一次断裂 12+ 宿主闭环（P0 `BUG-515` 等）；`selectedWorkspacePath`、`archivedSessionIds`、`hubLeaveGuard`、`deliveredReceipt` 散落组件局部，引发 4 波连环撕裂。
  4. **单模块「类修」缺全仓横向清扫**：BOM（`EXP-024/049 → BUG-605`）、`.MD` 大小写（`EXP-019 → BUG-586 → 606 → 611`）、TOCTOU 锁（`EXP-055 → BUG-617`）、`unreadable` 掩盖（`BUG-546/566/578/590 → 603/604/623`）在 24–48 小时内于兄弟文件连续复发。
  5. **执行面四处断档**：`pack.e2e` 仅在 nightly；`checks/lib/harness/change-scope-route.mjs` 写 `tests/cockpit/client/*.spec.mjs`（单星 `*`）在 `pre-commit` 漏跑 7 个子目录；`checks/lib/harness/host-health.mjs` `maxLoadPerCpu: 1.5` 预检早退令 `client-load.entry` 本机连续 `NOT-RUN`；`product-boot` / `cockpit-locale` / `channel-start` 长期 `dev-only` 腐烂（`BUG-536/537/609`）。
  6. **AI 研发非对称性**：生成态沿低阻力捷径自写实现与迎合实现的手工 Mock（确认偏误闭环），对抗态独立探索检出率极高却被放在合入后救火。
  7. **反官僚反弹红线**：2.19× 资产比已近维护税拐点，必须**换质、移重心、做减法**，绝不靠再堆文档门禁或慢速 Playwright E2E 治标。

### 2. 历史 ADR 与否决边界核对（全仓二步找法）

- **现行合同与活 Note**：已核对 [docs/testing.md](../../../docs/testing.md)（L0–L4、D54 三环四账五关、D55 Oracle 独立化、D60 E2E 雷达与 DSH 原生武器库 W1–W5、D61 评测与减法代谢、D62 测试策略 gap 收口）与 [docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md)。本计划全部建立在 D60/D61/D62 之上并补齐 D62 明确留待另轮的两项欠账（`tests/cockpit` 类型面、`src/**` per-file 覆盖率）。
- **`notes/rejected/` 核对**：
  - [gate-registry 否决](../../../notes/rejected/process/2026-10-23-gate-registry.md)：**不**重写 L0 gate descriptor registry，只在现有 `checks/verify/gates/b-pack.mjs` 与 `tests/checks/repo/semantic-guardrails.test.mjs` 上增量演进；
  - [floor-gates 否决](../../../notes/rejected/process/2026-09-24-floor-gates.md)：**不**引入机械数值 floor 替代实质判断（覆盖率只做 `src/**` per-file 诊断雷达，不设盲目 100% 硬阈值）；
  - `vendor/dsh/` 绝对只读铁律（根 `AGENTS.md`）：**绝不**修改 `vendor/dsh/` 任何文件，直接复用其公开原语（`Context` / `SlotRegistry` / `LocaleRuntime` / `SidebarRightTabRegistry` / `LayoutController` / `SessionStore` / `SessionTitleService` / `session-format-v0-to-v1` / `RemoteMock`）并吸收 `vendor/dsh/docs/defensive-patterns/` 架构原则。

### 3. 排除项（本卡不做）

- 不改 `vendor/dsh/` 任何文件，也不引入 Vitest/Cypress/Storybook 等外部重型测试框架（沿用 Node `node:test` + `tsx` + `ts.TypeChecker`）；
- 不搞全仓 334 份历史 `.mjs` 测试一次性重写（新文件强类型 + 存量热点迁移 + 棘轮只降不升）；
- 不新增纯文档/Note/Backlog 格式类 L0 门禁，不把 `cold-start` / `snapshot-replay` 等分钟级慢烟测塞进 `pre-commit`。

---

## 方案与取舍

采用 Owner 调研定型的**「真契约 · 成功之坑 · 单原语 · 补断档 · 减法代谢」**方案，否决「继续按 BUG 补无类型 mock 单测 + 新增慢 E2E（备选 A）」「全量慢冒烟塞进 pre-commit（备选 B）」「重写 gate registry / 引入外部框架（备选 C）」。

### 详细实施计划（Goal 自治执行蓝图：M0 → M4）

按**先止血校准仪表盘 → 再竖编译器墙与真运行时夹具 → 再补状态机属性与清僵尸冒烟 → 最后制度内化与减法代谢**五个可独立验证里程碑推进；每步坚持**先红后绿**，遇阻按各里程碑内嵌兜底规则自主决策克服：

#### M0 · 止血执行断档与校准仪表盘（P0 立即止血）
1. **依赖闭包进 L0 + Push CI**（专杀 `BUG-608`/`BUG-610`）：
   - 在 `checks/lib/repo/pack-deps.mjs` 补齐「源码层 `src/**` 外部 `@deepseek-ai/*` 导入 vs `package.json` `peerDependencies`/`dsh.client.inject`」静态扫描函数（fresh clone 无 `lib/` 也可毫秒级运行），并在 `lib/` 存在时同跑产物闭包扫描；
   - 接入 `checks/verify/gates/b-pack.mjs`（登记 `context.mjs` + `gates-cases.mjs` 反证用例 + `pnpm docs:gen` 刷新台账），同时在 `.github/workflows/ci.yml` 的 `typecheck` job（`pnpm build` 之后）补跑 `pack.e2e.mjs` 或产物闭包断言。
2. **修复 `pre-commit` 客户端嵌套路由漏跑**：
   - 将 `checks/lib/harness/change-scope-route.mjs` 中 `tests/cockpit/client/*.spec.mjs` 修正为覆盖全部嵌套子目录的 `tests/cockpit/client/**/*.spec.mjs`（确认 `run-silent.mjs` 对 `**` glob 展开生效，并补先红后绿单测于 `tests/checks/harness/change-scope-route.test.mjs`）。
3. **校准 `asset-ledger` 虚高 `canonical` 判据**：
   - 修订 `checks/lib/test-infra/asset-ledger.mjs`：取消「`prodImports.length >= 2` 自动判 `canonical`」；明确 `canonical` 必须命中真实 `vendor/dsh` 原语/规范语料/契约层/盘面正本（而非手写 stub）；必要时拆清 `structured` vs `canonical` 边界并重跑 `record-asset-ledger.mjs` 刷新 `tests/fixtures/asset-ledger/ledger.json` 与 `guard-ledger` 对账，让真覆盖短板如实显现。
4. **建立 `packages/deep-research-pack/src/**` Per-File 覆盖率诊断脚本**：
   - 补齐 D62 缺口：在 `tools/test/` 新增轻量脚本（或增强 `test:coverage` 汇总）从 Node V8 覆盖率输出中按 `packages/deep-research-pack/src/**` 过滤聚合 per-file 语句/分支/函数覆盖率并排序暴露 0% 覆盖分支/死代码文件（只作诊断雷达，不立强制百分比红线）。
5. **重校 `host-health.mjs` 解除本地真浏览器永久 `NOT-RUN`**：
   - 调整 `checks/smoke/client-load.entry.mjs` 与 `checks/lib/harness/host-health.mjs`：启动前采集主机快照仅作诊断记录与高负载提示，**不再因常态 `load/cpu > 1.5` 提前短路退出**；仅在实际运行出现失败且伴随连接死亡/超时/页面丢失 + 主机确属资源枯竭时，才按 `NOT-RUN`（exit 2）收口，并补对应单测于 `tests/run/harness/host-health.spec.mjs`。

#### M1 · 竖立编译器语义墙与 DSH 防腐缝层（全仓跨文件一击必杀）
1. **扩展 `tests/checks/repo/semantic-guardrails.test.mjs`（真 `ts.TypeChecker`，已在 `pre-commit` 常驻）**：
   - **守卫 A · 类型逃逸棘轮**：统计 `packages/deep-research-pack/src/` 全部 `as unknown as`、`as any` 及匿名对象字面量类型断言（`as { ... }`），建立逐文件基线 JSON（类似 `checkjs-baseline.json`，带 `--lower` 只降不升，**新文件与非受审文件新增 = 0 容忍**；仅唯一受审的 `dsh-seam.ts` 允许有界适配）；
   - **守卫 B · BOM-safe JSON/文本读取唯一入口**：`src/` 内禁止绕过共享 BOM-safe 读取原语（`stripBom` / `readArtifact` / `readUtf8NoBom`）直接写 `JSON.parse(readFileSync(...))`；
   - **守卫 C · 大小写无关 `.md` / 证据卡唯一判定**：`src/` 与 `checks/lib/gates/` 内禁止对证据卡/文档路径写裸 `.endsWith('.md')` 影子判定，统一收敛到共享原语（`isEvidenceCardName` / `hasMdExtension`）；
   - **守卫 D · 跨进程文件锁单一原语**：核查 `checks/lib/harness/run-lock.mjs` 与 `packages/deep-research-pack/src/lib/method-library/method-library-io.ts` 的原子目录接管锁契约（`pid > 0` + `.takeover`/`.reclaim` 原子互斥），用契约测试锁定两者同构不变式、禁止全仓长出第三套手写文件锁。
   - 所有新增守卫均须附**虚拟程序或变异注入负控自证**（先红后绿）。
2. **首批收口返修 Top 5 热点文件与 DSH 防腐缝层**：
   - 建立 `packages/deep-research-pack/src/client/dsh-seam.ts` 与 `packages/deep-research-pack/src/host/dsh-seam.ts` 作为对接 `vendor/dsh` 服务与 wire 契约的唯一受审适配缝；
   - 优先重构返修最高的 5 个热点文件（`research-sidebar-wiring.ts`、`health.ts`、`src/index.ts`、`StartCard.tsx`、`client/index.ts`），将匿名强转迁回真 `vendor/dsh` 导出类型或 `dsh-seam.ts`，使全仓类型逃逸总数自 **170 处首批净降 ≥ 40%** 并下调基线。

#### M2 · 建设「成功之坑」：真 DSH 运行时测试夹具 + 类型化测试面
1. **沉淀两套薄而完备的真 DSH 运行时测试夹具**（严格遵守 `test-placement` 命名与 `layering` 零网络/零外部依赖约束）：
   - `tests/cockpit/dsh-client-bench.support.mjs`（或 `.ts` 视 `test-placement` 升级而定）：一步装配真实 `vendor/dsh` `Context`、`SlotRegistry`、`LocaleRuntime`、`SidebarRightTabRegistry`、`LayoutController`、`RemoteMock` 以及按真实 DSH 类型签名的 `sessions` / `workspaces` / `uiWorkspace` / `shortcuts` 受控替身；
   - `tests/pack/dsh-host-bench.support.mjs`：一步装配真实 `SessionStore`、`SessionProjectionRegistry`、`SessionTitleService`、`ToolRuntime` 以及经 `vendor/dsh/packages/session/session-format-v0-to-v1` 校验的规范事件构造器（覆盖规范嵌套 `tool/result`、`user/message`、`turn/start|end`）。
2. **补齐客户端测试类型检查面（清偿 D62 留下的 `tests/cockpit` 欠账）**：
   - 打通 `tests/cockpit/` 与 `tests/pack/` 新建 `.spec.ts`/`.spec.tsx` 支持（同步更新 `checks/lib/repo/test-placement.mjs`、`asset-ledger.mjs`、`package.json` 测试发现模式与 `tsconfig.tests-client.json`——**新客户端/宿主测试 0 类型诊断**，存量 `.mjs` 纳入独立棘轮或按需迁移；若 `.spec.ts` 接入触发过多历史路径耦合，则以 `tsconfig.tests-client.json` + `checkJs` 棘轮保底确保新文件零诊断）；
   - 将最高发假绿的三份代表测试（`research-sidebar.spec.mjs`、`health.spec.mjs`、`host-session-titles.spec.mjs`）接入新真运行时夹具，**实测证明临时注入 `BUG-613`、`BUG-599`、`BUG-631` 均在 L0 秒级直接报红**。

#### M3 · 高危有状态交互属性测试 + 跨面板共享态收口 + 僵尸 `dev-only` 清算
1. **4 个核心有状态交互机的操作序列交错属性测试（全部进 `pnpm test` 毫秒~秒级车道）**：
   - ① `MethodLibrary` 操作队列 + 教练流状态机（交错 `edit / save / cancel / turn-end / stream-drop / retry / switch-draft`，恒定断言零 `sending` 卡死、零取消脏写、`edit` 只读名不可被覆写、断流必可恢复）；
   - ② `ResearchFinalTab` 多产物（body/reader/brief/verdicts）加载与缓存状态机（交错 `mount / switch-session / reload / abort / brief-corrupt / body-absent / verdicts-r3+`，恒定断言旧中止绝不覆盖新态、有效视图不被缺件锁死、错误必显性可重试）；
   - ③ 侧栏 × `StartCard` × `ResearchHubPanel` 跨面板工作区/归档/离页状态机（交错 `select-workspace / delete-workspace / archive-current / undo / switch-hub / shortcuts`，恒定断言删目录不锁死、归档不死屏、Hub 离页守卫全路径不可绕过）；
   - ④ Host 活/冷会话标题与恢复状态机（直挂真 `SessionStore` + `SessionTitleService`，断言零同步重入崩溃、不中止在途 LLM 命名、不伪装 `source.kind='user'`）。
2. **跨面板共享状态单一所有者收口**：
   - 核查并统一收口 `selectedWorkspacePath`、`archivedSessionIds`、`hubLeaveGuard`、`deliveredReceipt` 的单一客户端状态源/选择器（消灭组件各自持局部副本或各自判定）；更新/新增对应契约单测。
3. **清算僵尸 `dev-only` 冒烟，收口薄真浏览器主旅程**：
   - 逐一审计 `checks/smoke/registry.json` 中非真模型 `dev-only` 条目（`product-boot.entry.mjs`、`cockpit-locale.entry.mjs`、`channel-start.e2e.mjs`、`fetch-fallback.e2e.mjs`、`stream-fault.e2e.mjs`）：
     - 能进 Nightly 或可与 `client-load.entry.mjs` 合并的薄浏览器几何/首屏主旅程（覆 3 条核心用户旅程：归档撤销、Hub 离页拦截、终稿简报窄屏无截断 + `pageerror`/`console.error` 零异常）收口进稳定运行的自动化路径；
     - 断言已被进程内吸收的按 D60 宪章退役并登记 `checks/test-path-redirects.json`，遵守 `smoke-cost-budget` 只降不升上限。

#### M4 · 流程内化、元治理减法代谢与交付闭环
1. **高杠杆制度内化（严守 `doc-budgets` 字节预算，不写官僚散文）**：
   - 更新 `docs/testing.md`、`docs/guides/dev-loop.md`、`.agents/skills/exploratory-verification/SKILL.md` 与 `_backlog/methods/bug-to-fix.md`，固化四条常驻纪律：① **表面替换 Parity 清单**（禁用/覆写 DSH 原生表面必盘上游测试不变量）；② **高风险薄片合入前 1 轮独立上下文探索**（>500 净增行 / 原生替换 / Host 生命周期）；③ **修 Bug 兄弟调用点清零**（编码/路径/大小写/锁/退化态必 grep 全仓同类点）；④ **四条反虚荣北极星指标**（类型逃逸数 / 真 DSH 原语测试占比 / 合入后 7 天 P0·P1 逃逸密度 / 验证体量效率比）。
2. **元治理减法代谢**：
   - 冻结新增纯文档/元数据 L0 门禁；清点 `checks/` 与 `tests/checks/` 可合并的低信号冗余项做净减法，保持 `tests+checks / src` 比值不升反降。
3. **独立对抗交付自审 + 落 Note 归档**：
   - 跑通全量验证链路，按 `reviewing-a-delivery` 执行独立上下文对抗审查并修正发现；
   - 落盘 `notes/implemented/testing/2026-12-05-quality-architecture-v2.md`（附 M0–M4 前后四条北极星指标实测对比表与 4 个历史真回归重放红→绿记录），挂链到 `docs/testing.md`，同变更归档本卡至 `_backlog/_archived/settled_issues/` 并归档 `_backlog/research/exploratory-bug-escape-postmortem/` 至 `_backlog/_archived/research/`。

---

## 判据形状

本卡新增/修改五处机器判据，按 D51/D52 锚定如下：

- **权威事实**：
  1. `pack-deps`（L0 门）：`packages/deep-research-pack/package.json` 的 `peerDependencies` / `dsh.client.inject` 与 `src/**`（源码静态 import）∪ `lib/*.js`（构建产物 ESM/CJS 导入图）；
  2. `semantic-guardrails`（TypeChecker 门）：`packages/deep-research-pack/tsconfig.{client,host}.json` 的真实 TypeScript AST/TypeChecker 语义图 + 类型逃逸基线 JSON（仅降不升）；
  3. `asset-ledger`（组合账）：真实 AST import 闭包中是否命中 `vendor/dsh` 生产原语 / 盘面规范正本 / 外部解析器（不再把任意 `prodImports.length >= 2` 升格为 `canonical`）；
  4. `change-scope-route`（pre-commit 路由）：暂存路径到实际可执行测试 glob 的完整覆盖映射；
  5. `host-health`（真浏览器归因）：启动快照 + 失败后连接死亡/超时信号（非启动前单指标早退）。
- **读取方**：`pnpm verify`、`pnpm test`、`tools/hooks/pre-commit`、`.github/workflows/ci.yml`、`checks/smoke/client-load.entry.mjs`、`tests/checks/test-infra/{asset,guard}-ledger.test.mjs`。
- **坏输入（fail-closed）**：
  - `src/` 或 `lib/` 引入未列于 `peerDependencies` / `dsh.client.inject` 的 `@deepseek-ai/*` 包 → `pnpm verify` 判红；
  - 业务文件新增 `as unknown as` / `as any` / 匿名结构强转、裸 `JSON.parse(readFileSync(...))`、裸 `.endsWith('.md')` 证据判定 → `semantic-guardrails` 判红；
  - 仅靠手写字面量 stub 的测试 → `asset-ledger` 不得标为 `canonical`；
  - `src/client/**` 变更漏路由子目录测试 → `change-scope-route.test.mjs` 判红；
  - 健康主机（或未发生连接死亡）上浏览器断言失败 → 恒定 exit 1 产品红，严禁退化为 `NOT-RUN`。
- **旧形态**：删去 `asset-ledger.mjs` 中 `prodImports.length >= 2` 的虚高捷径与 `change-scope-route.mjs` 的单星 client glob；存量 170 处类型逃逸与 `tests/cockpit` 旧 `.mjs` 经棘轮基线渐进清零（基线归零即退役基线文件）。
- **反证**：`gates.e2e --gate=pack-deps` 注入缺失依赖报红、`semantic-guardrails.test.mjs` 虚拟程序变异四类新增规则各自报红、`change-scope-route.test.mjs` 嵌套 client 路径变异报红、`host-health.spec.mjs` 负控，以及对历史真实缺陷 **`BUG-613`、`BUG-599`、`BUG-631`、`BUG-608`、`BUG-606`** 的红→绿重放验证。

---

## 验收标准

1. **五项历史真回归 L0 拦截实证（核心防假绿证明）**：临时注入或对照重放以下 5 处真实历史回归，均在毫秒~秒级 L0（`pnpm verify` / `pnpm test` / `pnpm typecheck`）确定性报红，还原后全绿：
   - `BUG-608`（删 `package.json` 的 `@deepseek-ai/dsh-client-ui-slots`）→ `pnpm verify` 红；
   - `BUG-613`（在 `research-sidebar-wiring.ts` 恢复读不存在的 `layout.activePanelId`）→ 编译期 `pnpm typecheck` 或真 `LayoutController` 单测红；
   - `BUG-599`（`health.ts` 漏读规范嵌套 `tool/result` 块）→ 真 `session-format` 事件夹具单测红；
   - `BUG-631`（`src/index.ts` `turn/end` 同步调用 `sessionTitle.rename`）→ 真 `SessionStore` + `SessionTitleService` 单测红；
   - `BUG-606`（在证据读取路径引入裸 `.endsWith('.md')`）→ `semantic-guardrails` 红。
2. **四条北极星指标实测改善（写进实现 Note）**：
   - `src/` 类型逃逸基线较 **170 处** 净降 **≥ 40%** 且棘轮锁死新增 0 容忍；
   - 校准 `asset-ledger` 后，真 DSH 原语测试占比有明确净提升，首批 3+ 核心客户端/Host 套件已迁移至共享真运行时夹具；
   - `packages/deep-research-pack/src/**` per-file 覆盖率诊断命令可运行且输出清晰；
   - 4 个核心有状态交互机属性测试全部跑进 `pnpm test`（秒级、零 flake），`smoke-cost-budget` 保持只降不升，`pre-commit` 本地窄路由保持 `<15s`。
3. **全仓机械门禁与真入口全绿**：
   - `pnpm verify`、`pnpm test`（`test:spec` + `test:checks`，0 fail / 0 skip）、`pnpm test:vendor`、`pnpm typecheck`、`pnpm lint`、`pnpm docs:check` 全绿；
   - 改动门禁对应 `node checks/smoke/gates.e2e.mjs --gate=<modified>` 全绿；
   - 真浏览器薄装配 `node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home` 在本机实跑通过（**不得**再被常态负载误判 `NOT-RUN`）；
   - `vendor/dsh/` 保持绝对零改动（`vendor-clean` 绿）。

---

## 关闭条件

- M0–M4 全部验收标准满足并留有实际命令/输出证据（未跑项如实单列，不得冒充通过）；
- 完成独立上下文对抗交付自审（`reviewing-a-delivery`）；
- 落盘 `notes/implemented/testing/2026-12-05-quality-architecture-v2.md` 并挂链至 `docs/testing.md`；
- 与本卡 `git mv` 归档至 `_backlog/_archived/settled_issues/`（头部翻 `状态：已结` + `可关闭：是`）及调研目录 `_backlog/research/exploratory-bug-escape-postmortem/` 整目录归档至 `_backlog/_archived/research/` 同变更完成。
