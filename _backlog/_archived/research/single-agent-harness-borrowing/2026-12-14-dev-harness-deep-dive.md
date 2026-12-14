---
topic: single-agent-harness-borrowing
intent: 深入拆解系统一（生产态开发 Harness）的 D1–D6 手术式借鉴设计，直接对接 Git 第 5 代五大历史逃逸机理与 vendor/dsh 开发态工具套件
---

# 系统一（生产态开发 Harness）深度借鉴：`D1–D6` 精准狙击五大逃逸机理

> **前置纠偏（避免虚荣复造）**：截至 `2026-12-14`，本仓已具备 `.oxlintrc.json` SHA-256 指纹（[b-pack-lint.ts](../../../../checks/verify/gates/b-pack-lint.ts)）、[wide-suppress.ts](../../../../checks/lib/repo/wide-suppress.ts) 具名且 ≥12 字理由强制、[asset-ledger.test.ts](../../../../tests/checks/test-infra/asset-ledger.test.ts) `SELF_REFERENTIAL_BUDGET = 47` 双向精确棘轮、[escape-ledger.ts](../../../../checks/lib/repo/escape-ledger.ts) 45 天新鲜度门、`e-workspace` 扫描分母与空语料守卫、`pnpm` vs 直调入口分层（见 [2026-12-09-gate-entry-exit-scale](../../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md)、[2026-12-09-gate-observability](../../../../notes/implemented/testing/2026-12-09-gate-observability-and-attribution.md) 与 [2026-12-09-daily-entry-cost-caliber](../../../../notes/implemented/testing/2026-12-09-daily-entry-cost-caliber.md)），以及 `fast-check` 状态机套件和首个 DSH 差分用例（[patch-targets-parity.vendor.spec.ts](../../../../tests/vendor/patch-targets-parity.vendor.spec.ts)）。
> 本卷 `D1–D6` 不重谈已落地的能力，只聚焦**为什么 `BUG-773..812`（`7 P0 + 33 P1`）依然穿透上述防线**，以及如何用最小工程成本借力 `single-agent-engineering` 与 `vendor/dsh/` 原生能力一一封口。

---

## `D1 [P0]` 守卫与门禁核心的 Diff 增量变异测试

### 1. 直击 Git 历史痛点：机理 ④（`25%` 门禁/审计器自身盲区与死代码）
`BUG-773..812` 中竟有 **10+ 张 P0/P1 直接来自 `checks/` 与 `src/guards/` 验证器自身失效**：
- **`BUG-811`（最典型的死代码致盲案）**：`md-utf8-newline` 前置检查 `Buffer.from('EF BF BD')`，实际解码文本中的合法 `EF BF BD` 是 U+FFFD，结果整个“非法 UTF-8 字节检查”沦为永远不进分支的死代码；
- **`BUG-806` / `BUG-807` / `BUG-808`**：`protocol-audit` 缺少 `method` 直接崩、带 `sha256` 就跳过被篡改的 `method.fields`、`schema-scan` 丢多行 YAML `supports:`、`verdict-audit` 放行纯引用空壳 claim 与非 `critic` 自审；
- **`BUG-793 [P0]`**：`staged-change-pairing` 无条件剥离 `GIT_INDEX_FILE`，致隔离索引与 `git commit <file>` 全绿假放行。

**教训**：`gates.e2e` 的 **`236`** 个注入案例证明不了门禁“没写错条件分支”，因为它测的只是测试作者**记得住的错法**。如果某个 `&&` / `||` / 边界正则或前置早退分支本身就是错的或不可达的，案例与生产代码就会携手全绿。

### 2. 零 Stryker 方案（Exp 1 实测已通）与仓内 ADR 边界协调
- `_backlog/_archived/research/gate-network-benchmark/2026-12-09-gate-network-benchmark.md` §5 明确否决**全仓启用 Stryker**（对 **`48,938`** 产品 LOC 跑全仓变异时间不可承受，且大量为 React UI）。
- **突破口（`RE-31 Ch.01` + `Ch.06` × Exp 1 内存 Vitest 插件 × 复审 B6 方案 A）**：**不引入 Stryker**，复用仓内已有的 `Vitest 4` + Vite `enforce: 'pre'` 内存替换插件（Exp 1 对 4 个核注入 `28` 题全跑仅 **`31.89s`**、中位 **`677ms`/变异体**），只对决定全仓证明力上限的 ~10–15 个高杠杆裁判/守卫/边界核跑**确定性策展变异集**（避免 `nightly.yml` `fetch-depth: 1` 浅克隆定时任务导致 Diff 扫描空跑），并写入 Note 局部更新 `2026-12-09` 的不引入声明。

### 3. 本仓落地形状与红绿验证（含 Exp 1 实测逃逸名单）
- Exp 1 在 `HEAD` 注入 28 题已直接抓出 **7 个非等价存活盲区/死代码**：`guards/policy.ts:486` 死分支、`bash` sandbox escalation 未测、`archive/_abandoned` 保护未测、`fetch-fallback` 99.08% 行覆盖下漏 `172.16–31` 上界与 `nat64`、`verdict-audit.spec.ts:375` 标题写测 `bash` 实未传参（跨 `37` 文件 `596` 测全绿存活）、以及 `protocol-audit` 多版本循环差一错；另实证 `M-PA5` 属断言等价变异体。
- 在 `.github/workflows/nightly.yml` 接入 `checks/smoke/mutation.e2e.ts`：先立即补杀上述 7 处历史逃逸点，且对白名单策展变异体要求 100% 击杀（任何存活或未注入即红）。

---

## `D2 [P0]` `vendor/dsh` 真源差分家族 × 异步状态机 PBT 强制线 × 共享对抗种子

### 1. 直击 Git 历史痛点：机理 ①（`30%`）+ 机理 ③（`12.5%`）+ 机理 ⑤（对抗边界）
最近 `40` 张穿透卡里有超过一半源于三件事：**自写解析/规则脱离 `vendor/dsh` 真实现**（`BUG-773[P0]/790[P0]/791[P0]/792[P0]/794[P0]/800..804`）、**新异步存储与流订阅缺终态/清理竞态校验**（`BUG-780/785/795/797/798`）、以及**手写样例太干净漏掉对抗边界**（`BUG-789[P0]/782/796`）。

### 2. DSH 原生支撑 × `single-agent-engineering` 三路并进

1. **路 1 · 把单个成功范本扩展为「DSH 真源差分测试家族」**（`RE-31 Ch.02` + `tests/vendor/`）：
   - 2026-12-13 修复 `BUG-773/804` 后，仓库已在 [patch-targets-parity.vendor.spec.ts](../../../../tests/vendor/patch-targets-parity.vendor.spec.ts) 用 `vendor/dsh/packages/fs/fs-patch/src/parse.ts#parsePatch` 成功钉死了 `extractApplyPatchOps`；
   - 同理必须立刻补齐**其余 4 条已被第 5 代 P0/P1 反复咬出的 DSH 差分家族**（全部跑在无密钥 `tests/vendor/*.vendor.spec.ts` 中）：
     1. **路径解析与隔离差分（打 `BUG-791/792/802/809`）**：将本包 `normalizeGuardPath` / `expandGuardHome` / `safeTarget` 与 DSH `fs-local` 真实路径展开及权限解析引擎对同一组对抗路径样本（`~/`、`symlink/../目标`、悬空 symlink、嵌套 `cwd`、Windows/POSIX 分隔符）跑差分断言；
     2. **V4 会话关系与载荷差分（打 `BUG-790/800/803`）**：将 `session-title-fallback`、`buildProjectionSafeEvents` 与 `research-turn` 所有合成/解析事件直接送入 DSH `session` V4 `assertReleasedV4Relationships` 与真实校验器，替代静态 mock event；
     3. **运行时预设迁移动态差分（打 `BUG-783/801`）**：基于 DSH `agent-preset` 真实事件序列（含 `agent-preset/selected` 运行时切档、缺 `sessionProjections` 无头模式）驱动 `method-library-tool` 与投影消费，替代“只测静态初始态”；
     4. **网络回退策略差分（打 `BUG-794` & DSH 代理规范）**：结合 `vendor/dsh/packages/web/web-fetch-http` 边界，在 `fetch-fallback` 注入本地回环/私网 IP 字面量、IPv6 映射地址及 DNS 还原回内网的场景对拍拒转结论。
   - 同时扩展 `dsh-tool-testkit`（`executeModelToolFixture`）与 `dsh-remote-mock`（强制 `assertNoUnmatched()` + `RemoteError` `code` 判别），从源头杜绝手工假 stub 幻觉。

2. **路 2 · 为 `27/41`（`65.9%`）未覆盖异步状态组件补齐 `fast-check` + `dsh-ci-test-reliability` 静默销毁线**（`RE-31 Ch.03` + Exp 6A 实测）：
   - Exp 6A 盘点 `packages/deep-research-pack/src/` `41` 个含异步订阅/定时器/文件锁/事务的组件中仍有 **`27` 个（`65.9%`）** 缺 `fast-check` 状态机保护；必须把高危断点 [watch-method-mutations.ts](../../../../packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts)（`BUG-795`）、[session-stream-store.ts](../../../../packages/deep-research-pack/src/client/contract/session-stream-store.ts)（`BUG-798`）、[method-library-io.ts](../../../../packages/deep-research-pack/src/method-library-io.ts)（`BUG-780`）、[settings.ts](../../../../packages/deep-research-pack/src/startup/settings.ts)（`BUG-802`）及 `session-follow.ts` / `final-availability-store.ts` / `delivery-watch.ts` 纳入强制交错动作序列 PBT + barrier 重叠竞态 + `dispose()` 静默期断言。

3. **路 3 · 全仓共享「对抗输入 Fuzz 种子库」+ 安全静态护栏**（`RE-31 Ch.03/04`）：
   - 在 `tests/` 抽象一份**零网络轻量级对抗种子集**，统一喂给正则/路径/Frontmatter/Markdown 折算与渲染输入器：`UTF-8 BOM`、原始非法字节、`中文全角括号（示范）`、`带点号 slug`、`多层含 drt_ 的父路径`、`symlink/..`、`~/`、`悬空软链`、`超长 YAML 列表`、含 `<script>`/`onerror` 的恶意报告 HTML（直防 `BUG-782/789/796/805/807`）；
   - 在 [semantic-guardrails.test.ts](../../../../tests/checks/repo/semantic-guardrails.test.ts) 新增 **2 条轻量 AST 安全规则**：禁止客户端 `window.open` 缺少 `'noopener'` 与禁止直渲染未经消毒或同源 `blob:` 执行未经隔离的外部/AI 报告 HTML（直狙 `BUG-789 [P0]`）。

---

## `D3 [P0]` 跨面闭集完备性矩阵 + DSH 原生脚本模式定向吸收

### 1. 直击 Git 历史痛点：机理 ②（`25%` 改 A 漏 B 孪生错）与 `BUG-810`
为什么改一次功能总是在“兄弟文件/另一半消费者”炸锅（`BUG-774/775/776/781/784/787/799/805`）？因为仓内的声明（工具名、受保护路径、预设权限、i18n/ToolView 映射、Host context）散落成独立数组或各自判断，缺少**交叉完备性矩阵**。此外，`BUG-810`（`llm-socket-isolation.cjs` 漏掉 `Request`、`post` 小写和含空格仓路径）证明环境与代理拦截脚本本身也缺类似 DSH 的强检查。

### 2. 三张高杠杆闭集矩阵 + DSH 脚本模式吸收
1. **闭集矩阵 ① · 动盘工具全消费者对账**：自动从 `guards` 单源读取 `ALL_MUTATING_FS_TOOLS`，强制校验 `extractWriteTargets`、`writeGuards`、`tools/post-execute`、`hitlAskGate`（`node-gates`）、`research-turn` 里程碑捕获全部命中每一项工具（补回遗漏即可一次根除 `BUG-774` + `BUG-805` 兄弟错）；
2. **闭集矩阵 ② · 受保护工作区文件 × 全 7 预设/Worker 矩阵**：把 `method-library.md`、`research-defaults.json`、`final/`、`evidence/`、`review/` × `5 preset + 2 worker` 组成显式可读可写权责表并在 `tests/pack/guards/` 逐格断言（连同系统提示词 `research:defaults` 是否泄露 `HITL1`，一举封死 `BUG-775/784/786`）；
3. **闭集矩阵 ③ · 自研模型工具 × Client ToolView / 英文翻译 / Prompt 契约矩阵**：以 `METHOD_LIBRARY_TOOL_KEYS` 动态导出枚举而非源码字符串 grep（Exp 6B 实测 `MethodLibraryToolCard.tsx` 与 `apply.ts` 已通过常量接入 6/6 工具，`BUG-787` 已闭合），强制后续新增包工具在 Client `toolview` 注册表与 `locales.ts`（`zh/en`）均有对应条目。
4. **修补 `change-scope-route.ts` 路由黑洞 + `test:vendor` 合流（Exp 2 实测最高 ROI × M5/M6 修正）**：
   - 拆掉 `hasPackGuards`/`hasPackCode` 互斥 `else if`，按子域精细补齐 `guards/lib/gates/channel/analyze/harness/probes/shared` 与 `tests/vendor/` 映射，消除对 staged `tests/vendor/` 的旧过滤，`run-silent.ts` 窄跑直调 `node_modules/.bin/vitest` 去起壳税；将 `package.json` `test` 合流为单进程 `vitest run --project spec --project checks --project vendor`（同步 `layering.test.ts`、`ci.yml` 与文档）。
5. **吸收 `vendor/dsh/scripts/` 三项现成设计哲学**：
   - 借鉴 `verify-no-bare-dispatcher.ts` AST 守卫思路保护所有跨网络 fetch 调用不被绕过全局隔离/代理规则，并为 [llm-socket-isolation.cjs](../../../../tools/channel/llm-socket-isolation.cjs) 补齐 `Request` / `URL` / 大小写 HTTP verb / 含空格 cwd 四联对账（封死 `BUG-810`）；
   - 借鉴 `verify-config-source-ownership.ts` 锁定配置唯一写入者与优先级（环境变量临时覆盖绝不回写覆坏持久化 `settings.json`，封死 `BUG-802`）；
   - 借鉴 `verify-v3-event-vocabulary.ts` 保护事件词表，防止再次合成出缺 `data.turn` / `messageSeqs` 的非法事件（`BUG-790/800`）。

---

## `D4 [P1]` 三域改权高亮告警、仓外 Holdout 与三权盲态抽审

> 说明：`2026-12-09`（`dfae1dd2`）已完成「窄抑制 ≥12 字符理由强制」与「`SELF_REFERENTIAL_BUDGET = 47` 双向精确棘轮」。`D4` 不再重复这两件已建防线，聚焦 `RE-51 Ch.05` 与 `RE-41 Ch.06/08` 指向的**三处剩余反博弈通道**：

1. **“同 PR 改被测源码 + 改裁判核/fixtures”高危告警（三域防穿线）**：不阻断正常垂直切片，但在 `pre-commit` 摘要与 CI 输出中，对同时修改 `packages/deep-research-pack/src/` 与 `checks/verify/`、`checks/lib/gates/`、`tests/checks/repo/` 或 `tests/fixtures/` 的提交打印显著交叉风险提示，触发独立审验；
2. **仓外私密 Holdout 对照集（防过拟合公开题库）**：为 `agent-eval`（当前 24 题全在仓内）与 `critic-calibration`（当前 24 题全在仓内）预留 `--holdout-dir` 环境变量外部目录协议，在大改 Prompt/Critic 或模型升级时对未进训练与上下文盲集的样本并排报分；
3. **三权分立「盲态初判」抽审序（吸收 `RE-41 Ch.06` 面 C）**：在交付自审清单固定要求——面对高风险核心改动，审验者先只读“卡验收判据 + 实跑行为/投影结果”做独立通过判定，**之后**再打开源码 Diff 查实现漏洞，规避先看巧代码后被说服的 `1.4–4.5` 点认知偏置。

---

## `D5 [P1]` 物理神谕反退化锁与逃逸台账自动化/月内脉冲

1. **封堵物理神谕降级退化（针对第 4 代教训）**：在 UI/UX 修复自审单与相关检查门中立下防退化契约——凡归因涉及布局、溢出、对比度、窗口拖拽或跨栏状态流（即第 4 代 `C1/C2/C3/C5` 类，如 `BUG-720/723/724`）的缺陷修复，**严禁仅提交 CSS/字符串正则测试代替真 Chromium [client-load.entry.ts](../../../../checks/smoke/client-load.entry.ts) 或真 `webApp` 装配检验**。
2. **补齐 [2026-12-09-gate-entry-exit-scale](../../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md) 明示“未做”的逃逸台账生成器（M8 修正）**：将 [escape-rate-ledger.md](../../../../docs/reference/escape-rate-ledger.md) 纯函数渲染（仅消费 `tests/fixtures/escape-ledger/ledger.json`）并入 `pnpm docs:gen` / `docs:check`，绝不在受字节对账的 Markdown 中混入动态 `_backlog/` 盘面张数以防误红。

---

## `D6 [P2]` 基于 DSH 原生工具的 `$0` Cut-Point 重放与其余域扫面分母扩面

1. **`$0` Cut-Point 定点重放（吃透 `dsh-llm-replay` + `dsh-session-snapshot`）**：
   - 按照 `RE-21 Ch.05`，当多角色长程 run 在后期节点（如 Critic 第 2 轮裁决、Lead 收尾合成）偶发故障时，不必重跑整场昂贵 LLM；直接利用 DSH 原生 `dsh-llm-replay` 的 `replay.override.json`（`{ patches: [{ at, entry }] }`、`childFiles`、`{{fromRequest:<regex>}}`），从真实 `drt_<slug>` 会话截断点起跑并注入目标坏响应或工具拒止，把高成本复现沉入 `$0` 无密钥资产；
2. **把 `e-workspace` 已验证的「空语料案例 + 分母播报」扩到其余高杠杆扫描门**：
   - `2026-12-09` 已在 `e-workspace`（`dev-runtime-clean` / `overlay-fresh`）落地“职责子目录闭集 + 扫描分母播报”；下一步可按同样窄口径，为 `a-docs`/`b-pack`/`f-repo` 中 `doc-paths`、`probe-registry`、`no-wide-suppress`、`backlog-liveness` 补齐显式语料集声明与 `gates.e2e`「搬空目录必红」注入案例，继续严防无声空跑。
