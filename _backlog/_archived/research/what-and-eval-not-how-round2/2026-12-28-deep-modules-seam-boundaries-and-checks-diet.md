---
topic: 硬功夫与架构拓扑二层深挖：5 大深模块重构、静态入口边界门与 checks/ 减重解剖
intent: 从全历史 8 轮 classics 复发机理出发，用 codebase-design 词表提出一轮未做的 5 组高杠杆深模块方案、基于现有 AST 模式的入口边界封锁与 68 道 L0 门禁分层退役清单
---

# 硬功夫与架构拓扑二层深挖：5 大深模块重构、静态入口边界门与 `checks/` 减重解剖

> 词表遵循 Matt Pocock `codebase-design`（`module`、`interface`、`depth`、`seam`、`adapter`、`leverage`、`locality` 与 Deletion Test），避免混用 `component`/`service`/`boundary` 泛称。本篇严格避开一轮已完成的 `host/delivery-prereq.ts`、`receiptTargetPresenceOf`、`resolveReadinessWithFinalBinding` 与已否决的伪重构（拆 `domain.ts`、拆 `apply.ts`）。

---

## §1 超越 12-27：全历史 8 轮 `classics` 反复漏网的 6 大结构根因族

把视野从 12-27 的 29 张卡拉长到整个历史语料（`classics-batch-retro` 33 张、`quality-at-commit` 89 张、`classics-round4` 51 张、`classics-round5` 83 张、`classics-round6` 56 张、`classics-round7` 62 张、`classics-round8` 38 张、`story-e2e-round1..2` 32 张，叠加最新盘面 91 张已修 + 13 张挂起 + 13 个冷库 epoch）：

| 结构根因族 | 实测代表与占比（`BUG-1178..1268` + 盘面 129 条归类采样） | 为何 8 轮全绿后仍持续复发 |
|---|---|---|
| **1. `checks/`、`tools/`、门禁与测试基建自产缺陷** | **37 / 129（28.7%）**（一轮按 `BUG-1178..1268` 归域亦达 37.4%）；代表：`BUG-1182`、`BUG-1185`（协议审计否定词绕过）、`BUG-1262`（`pnpm dsh` 静默空跑） | `checks/` 已膨胀到 **57,941 LOC**，且自身包含大量重复解析器与门禁脚本，验证帝国本身变成头号 bug 产区 |
| **2. 驾驶舱状态投影与异步竞态** | **21 / 129（16.3%）**；代表：`useStatusFeed.ts`（**35** 次 fix）、`BUG-1213`、`BUG-1238` | `src/client` 状态机靠 React hook + 多源异步拼装，缺少纯 reducer 与 `prototype/LOGIC.md` 式状态定型 |
| **3. MCP 协议、持久化作业与冻结工件** | **13 / 129（10.1%）**；代表：`BUG-1178`（空白终稿假交付）、`BUG-1179`（stdio 挂死） | 跨进程与 `pack/src` 仍存在各自解释同一契约的缝隙 |
| **4. 文档/归档/发布元数据校验逻辑** | **10 / 129（7.8%）**；代表：`BUG-1184`、`BUG-1186` | 元治理脚本复杂度过高，甚至超出其所保护的文档价值 |
| **5. 守卫路径、写绑定、symlink 与并发事务** | **9 / 129（7.0%）**；代表：`BUG-1188`、`BUG-1190`、`BUG-1240..1247` | 会话前缀裁切与多文件写回滚没有沉淀成不可绕过的默认深 `seam` |
| **6. Markdown 当数据库与解析边角** | **5 / 129（3.9%）**（历史上 `escape-rate-ledger.md` 在 11 月计 **185/432 = 42.8%** 属 parser 类！）；代表：`BUG-1197`、`BUG-1198` | 自由 Markdown 承担结构化状态机职责，fence/backtick/复合标题永无止境 |

**关键教训**：连续 8 轮对抗扫描（每轮都在 100% 绿 CI 上抓出 30–83 张新卡）已经给出数学级证据——**在浅模块里修单点 bug + 叠逐 BUG 内部单测，永远改变不了模块的 `depth` 与 `locality`**。

---

## §2 入口边界不对称性：用零新依赖 AST 门把 `setup-ts-deep-modules` 落地到 `pack/src`

仓内存在一个刺眼的保护不对称：

- **`src/client/` 已有强 AST 拓扑门**：[client-domain-graph.test.ts](../../../../tests/checks/repo/client-domain-graph.test.ts)（调用 `checks/lib/repo/client-domain-graph.ts`）用 TypeScript AST 强制三层单向域拓扑（禁兄弟域直调、禁 Layer 0 倒灌、禁绕回与 symlink），并带 7 个负控用例。
- **`src/lib/`、`src/host/` 与 `checks/lib/` 却完全裸奔**：
  - `src/lib/`：**69 文件 / 16,363 LOC / 640 导出**（仅 `src/lib/run/` 就 **25 文件 / 7,244 LOC / 293 导出**，`final-target.ts` 单文件 **827 L / 40 导出**！）；
  - `tests/` 指向 `pack/src` 的 611 条 import 中仍有 **572 条（`93.6%`）穿透内部文件**；
  - 仓内零 `dependency-cruiser`、零 depth-based 私有子目录封锁。

对比 Matt Pocock `~/mattpocock-skills/skills/in-progress/setup-ts-deep-modules/` 的两种落地路线：

| 方案 | 做法 | 权衡与推荐 |
|---|---|---|
| **方案 A（推荐）**：扩展本仓零依赖 TS AST 门 | 复用 `checks/lib/repo/client-domain-graph.ts` 既有的 `parseKeylessImports` + `ts` 解析骨架，新建 `module-entrypoint-graph.ts`：约定凡含 `internal/` 子目录的模块（先覆盖 `src/lib/run/`、`src/lib/events/`、`src/host/`），外部代码与测试只许 import 该模块根入口文件，禁跨模块穿进 `internal/`、禁环依赖；用收缩基线容忍存量，实跑 `Pass → Fail → Pass` 证咬合 | 零新 devDependency、零触碰 `root-layout` 顶层白名单、与本仓 `client-domain-graph` 同架构，可直接塞进 `pnpm test` 毫秒级跑完 |
| **方案 B**：引入 `dependency-cruiser` | 照搬 `.dependency-cruiser.cjs` 四条规则 + `lint:boundaries` | 与上游 beta 原典逐字对齐，但需修改 `checks/root-layout.json` 白名单并新增依赖与构建步骤，带来额外治理维护税 |

---

## §3 一轮未做的 5 组高杠杆深模块深化方案

以下 5 个 `module` 全部通过 **Deletion Test**（删掉它，复杂度立刻散回 N 个调用方），并标明依赖分型（`DEEPENING.md` 1–4 类）与 **Replace, Don't Layer** 应删旧测：

### 3.1 `HostToolBoundary`（`src/host/tool-tx.ts`）— 把 `RS6` 散文升维为机械深模块

- **现状摩擦**：`research-tools.ts`（1,221 L）、`method-library-tool.ts`（621 L）、`evidence-tool.ts`（382 L）、`review-readiness-tool.ts`（262 L）各自手写会话鉴权、`ownSessionEventsOf` 裁切、YAML 标量防注入、原子写与多文件逆序回滚——这正是 `bee8ba38` 当场撞出 6 处 red-first 缺陷、`e210f35a` 又补 3 处加固的直接根因。
- **深模块 `interface`**：仅暴露 3 个小原语：`readCallerSession({ ctx, allowedPresets })`（强制返回已裁除继承前缀的 `ownEvents` 与校验后 `cwd`）、`assertSafeYamlScalar(value, field)` + `roundTripVerify(...)`、`runAtomicFileTx(steps)`（内置逆序回滚与失败日志）。
- **依赖分型**：类 2（Local-substitutable，`mkdtemp` 文件系统 + 内存 session stub）。
- **Leverage / Locality**：未来任何新窄工具只需调 3 行，彻底消灭重复防线；`review-standards.md` 的 RS6 可删掉机械条款，只保留业务判断。
- **Replace, Don't Layer**：删除各工具 spec 中重复的 YAML 注入/回滚/权限测试分支，收敛为 `host/tool-tx` 契约矩阵 + 各工具 1–2 条业务端到端断言。

### 3.2 `RunBundle` Core（`src/lib/run/` 10 文件收敛）

- **现状摩擦**：`src/lib/run/` 现为 25 文件 / 7,244 LOC / **293 导出**。其中 `artifact-content.ts`（68 L）、`artifact-read.ts`（262 L / 22 exp）、`binding-trust.ts`（67 L）、`bundle-bind.ts`（102 L）、`final-availability.ts`（82 L）、`final-target.ts`（827 L / **40 exp**）、`receipt-fold.ts`（122 L）、`run-context.ts`（356 L）、`run-fold.ts`（109 L）、`run-version.ts`（277 L）相互交叉引用，调用方必须记住 10 个文件路径和 100+ 导出符号。
- **深模块 `interface`**：将上述 10 个浅文件收进 `src/lib/run/internal/`，对外只暴露 2 个深入口：`run-bundle.ts`（身份判定、读/绑定/可用性/版本解析）与 `run-delivery.ts`（终稿目标/回执/冻结态判定），将总公开导出压降 `60%+`。
- **依赖分型**：类 1（In-process 纯计算）+ 类 2（可选只读文件系统 `adapter`）。
- **Replace, Don't Layer**：解锁 Wave 0 反减法锁后，合并 `tests/run/gates/` 与 `tests/cockpit/lib/` 中直插上述 10 个内部文件的碎片单测，改穿 `run-bundle.ts` / `run-delivery.ts` 公开 `seam`。

### 3.3 `ArtifactCodec` 统一注册表（终结 11 路霰弹枪同步）

- **现状摩擦**：每改一个工件格式，必须同步改：① `src/guards/policy.ts#inspectWrittenArtifact`（L1062–1230，11 路手写 `if` 派发）；② `src/lib/run/*-schema.ts`（11 份零散 schema）；③ `checks/lib/gates/` 下各自包裹的审计核（`protocol-audit-core.ts` 880 L、`evidence-audit-core.ts` 660 L、`verdict-audit-core.ts` 431 L、`silent-zone-core.ts` 421 L，`checks/lib/gates/` 共 21 文件 / 4,877 L）。典型 `Repeated Switches` + `Shotgun Surgery`。
- **深模块 `interface`**：定义统一的 `ArtifactSpec<T>` 注册表（`id`、`pathPattern`、`decode(text)`、`guardHint(err)`），由 `guards/policy.ts` 写后守卫、Host 窄工具落盘自检与 `checks/lib/gates/` 离线审计共同消费同一份解码与校验规则。
- **依赖分型**：类 1（In-process）。
- **Replace, Don't Layer**：删除 `inspectWrittenArtifact` 内 170 行散装条件分支与 `checks/lib/gates/` 中重复的格式解析外壳，把 `schema-scan` 变成遍历同一张注册表的 30 行驱动。

### 3.4 `SessionJournal` 深 `seam`（让「漏裁继承前缀」在结构上不可能）

- **现状摩擦**：`src/lib/events/`（11 文件 / 2,685 LOC / 92 exp）、`src/index.ts`（995 L）以及 `checks/lib/shared/node-gate-session-gates.ts`（801 L）仍在各自消费原始 `events[]`，导致 `e210f35a` 仍在补传 `sessionHeader` 与删除重复 `resultCallIdOf`。
- **深模块 `interface`**：封装不透明的 `OwnSessionJournal` 值对象（唯一构造入口强制同时接收 `rawEvents` 与 `sessionHeader`，内部自动完成 seeded/forked 裁切与 `tool/call ↔ tool/result` 配对）。下游 `writeBundleSlugs`、`fetchedUrls`、`hitlPending`、`activityRows` 只接受 `OwnSessionJournal`，**不接受裸 `SessionEvent[]`**——漏传 header 直接在编译期报错。
- **依赖分型**：类 1（In-process）。
- **Replace, Don't Layer**：删除各处散落的 `ownSessionEventsOf` 人工叮嘱与测试里反复构造的半成品事件拼接；用 `tsc` 类型边界替代散文纪律。

### 3.5 `CockpitRunStore`（攻克 `useStatusFeed.ts` 35 次返工头号热点）+ 3 个 Typed Test-Bench Builders（清杀 `stubAs`）

- **现状摩擦**：`useStatusFeed.ts`（581 L，全仓产品源码返工第 1 名，35 次 `fix/BUG-`）将 React `useEffect` 生命周期、stream 订阅、重扫节流、异步取消与多源状态折算搅成一锅；测试侧则靠 54 个文件复制粘贴 `stubAs<T>`（861 处）手搓残缺桩对象。
- **深模块 `interface`**：
  1. 先按 Matt Pocock `prototype/LOGIC.md` 写一份一次性单文件交互 HTML 状态机原型，肉眼拍板 `loading / unsettled-trust / stale / missing-final / switched-session / reopened` 全部流转；
  2. 将 `useStatusFeed.ts` 拆为纯状态机 `reduceCockpitStatus(state, event)` + 薄 React shell，并显式注入 `WorkspaceReaderPort` `adapter`（**2 个真实 adapter**：生产 `remote.workspaceFiles` 与测试内存 fake——完全符合 *"two adapters = real seam"* 铁律！）；
  3. 新建 3 个类型完整的测试台构建器（`createHostTestBench`、`createClientSlotBench`、`createSessionFixture`），逐步清退 54 份 `stubAs`。
- **依赖分型**：类 2（Local-substitutable，内存 `WorkspaceReaderPort` fake）+ 类 3（远端宿主 RPC 端口）。

---

## §4 `checks/`（57,941 LOC）与 68 道 L0 门禁分层减重解剖

### 4.1 `checks/` 57,941 LOC 真实去向

| 子域 | 文件数 | LOC | 真实职责 | 减重空间评估 |
|---|---:|---:|---|---|
| `checks/smoke/` | 35 | 12,160 | 真挂载/安装/浏览器/回放/MCP 契约冒烟 | **高价值保护面**（仅合并硬编码副本，如 `pack.e2e` 读 `type-closure.json`） |
| **`checks/lib/repo/`** | **35** | **8,688** | backlog GC（914 L）+ 冷账本（800 L）+ JSDoc 扫描（559 L）+ docs 生成（506 L）+ 各类元治理 | **头号减重靶区（目标砍半 → ≤4,500 L）** |
| **`checks/lib/harness/`** | **38** | **7,318** | 含全仓单文件最大 `gates-cases.ts`（**1,755 L**）与 `change-scope-route.ts`（663 L） | 随 Tier-C 门禁退役同步瘦身（`gates-cases.ts` → ≤1,000 L） |
| `checks/lib/shared/` | 39 | 7,066 | 混放共享工具与 `node-gate-session-gates.ts`（801 L） | 随着 `SessionJournal` 深 `seam` 落地收敛重复解析 |
| `checks/lib/gates/` | 21 | 4,877 | 运行期 run-gates 审计核（`protocol-audit-core` 880 L、`evidence-audit-core` 660 L） | 仅 3/21 未直接 import `pack/src`；随 `ArtifactCodec` 进一步去重 |
| `checks/verify/` | 13 | 3,761 | 68 道 L0 门禁执行体（`b-pack` 709 L、`f-repo` 633 L、`a-docs` 583 L） | 退役/合并 18–25 道 Tier-C 门禁 |
| `checks/lib/analyze/` | 13 | 3,515 | 诊断与仪表盘核（`live-incident` 748 L、`run-dashboard` 640 L） | 保持（低返工运维工具） |
| `checks/lib/channel/` | 17 | 3,487 | 通道启动与锁策略 | 保持（高价值防并发错） |
| `checks/lib/probes/` | 10 | 3,178 | 评测统计、Judge 校准与 `producer-fidelity` | 升级而非删除（见材料 3） |
| `checks/lib/test-infra/` | 12 | 2,308 | `asset-ledger`、`guard-ledger`、layering | 退役双账本后可大幅瘦身 |

### 4.2 全量 68 道 L0 门禁三层分类（数据源：`docs/reference/gates-ledger.generated.md`）

- **Tier A（保留并死守，~26 道）——直接保护运行态产品、包可安装性、vendor 只读、密钥与安全**：
  - `preset-structure`、`pack-bundle-compat`、`prereq-sync`、`client-half`、`row-deps`、`pack-deps`、`surface-disabled-sync`、`pack-contract-sync`、`role-list-sync`、`client-keys`、`client-effect-wrap`、`client-tokens`、`client-vocab`、`pack-manifest`、`market-index`、`vendor-pin`、`vendor-clean`、`content-shape`、`overlay-fresh`、`release-version`、`dist-manual-version`、`dist-tarball`、`secrets-untracked`、`host-paths`、`port-exclusive`、`md-utf8-newline`。
- **Tier B（保留或重聚焦，~10 道）——保护代码架构、静态纪律与真入口**：
  - `pack-lint`、`no-wide-suppress`、`run-context-single-source`、`dev-parity`、`dev-runtime-clean`、`hooks-active`、`root-layout`、`call-surface`、`md-links`、`md-anchors`（注：未来扩展 `module-entrypoint-graph` 纳入本层）。
- **Tier C（审计 / 合并 / 退役候选，~32 道）——纯元治理、散文词法、重复索引与自指仪式**：
  1. **7 道 Note 仪式门禁合并为 1 道轻量 `note-integrity`**（或直接退役低信号子项）：`note-tree`、`note-format`、`note-status`、`note-seal`、`note-graduation-rewrite`、`note-owner`、`proposed-pointer-live`（保留冻结封印 + 断链，砍掉标题/段落格式微警）。
  2. **3 道上游对齐台账门禁合并或降频至升 pin 时跑**：`align-ledger`、`discipline-na-trigger`、`discipline-state-vocab` + `pin-agreement`、`repo-conventions`、`vendor-links`（日常不改 vendor，日常跑这 6 道纯属噪声）。
  3. **高摩擦/失修/阻碍减法的单点退役候选（建议逐一走 `Pass`→人拍板退役）**：`count-free`、`doc-now-only`、`surface-claims`、`archived-note-pointer`、`readme-shape`、`release-vocab`、`guard-red-record`、`lint-rule-fingerprint`、`test-placement`（阻挠就近测试/seam 整理）、`cockpit-doc-registry`、`docs-reference-fresh` 中失修的 `escape-rate-ledger`、`entry-chain`（与 `md-links` 重叠）、`gate-ledger-sync`（随门禁精简自动化）、`backlog-liveness` + `staged-change-pairing`（保留底线状态与成对校验，去掉过细字段微警）、`doc-paths`、`doc-budgets`、`probe-registry`、`dev-skill-format`。

### 4.3 预期净减重收益

若 Wave 1 合并/退役 **18–25 道 Tier-C 门禁** + 冻结退役 `guard-ledger`（441 KB）/ `asset-ledger`（164 KB）+ 瘦身 `checks/lib/repo/` 与 `gates-cases.ts`，可直接砍掉 **`8,000–12,000 LOC` 纯自指维护代码**——不仅降低每次改动要拖动的上下文与 CI 成本，更直接砍掉本仓历史排名第 1 的自产缺陷源（`checks/`/`tools/`）。
