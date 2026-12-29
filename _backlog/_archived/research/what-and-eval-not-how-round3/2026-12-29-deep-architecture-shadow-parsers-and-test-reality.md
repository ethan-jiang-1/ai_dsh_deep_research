---
topic: 跨面影子解析分叉、真实架构热点、边界漏洞与 1,230+ 缺陷溯源
intent: 列出 HEAD 1bceb60e 仍存留的现网漂移、7 组跨树影子解析器、巨石与循环 ref 热点、AST 边界与 stubAs 逃逸洞，以及 7 簇真正的 Replace-Don't-Layer 测试减负靶点
---

# 跨面影子解析分叉、真实架构热点、边界漏洞与 1,230+ 缺陷溯源

> 取证基线：`HEAD 1bceb60e`。本篇回答用户最关心的「硬功夫没做对、下笔改代码思路没做对」在**当前代码与测试盘面上**究竟还剩哪些硬骨头（避开二轮已完成的 `OwnSessionJournal`、`ArtifactCodec` 框架、`src/lib/run/internal/`、`status-scan.ts`）。

---

## §1 现网漂移 bug 与 7 组跨面影子解析 / 契约分叉

1. **现网漂移 Bug（`mcp/src/bootstrap.ts:33-47`）**：`PACK_ITEMS_TO_COPY` 手抄了一张 `packages/deep-research-pack/package.json#files` 的影子副本，**漏拷了 `4` 个真实随包条目**：`locale-review-readiness`、`locale-research-tools`、`locale-evidence-tool` 与 `icon.svg`（且 `mcp/src/doctor.ts:106-127` 仅检查 4 项陈旧清单）。
2. **`findings.md` 双解析分叉**：`checks/lib/gates/findings-core.ts:42-156`（经过 markdown mask，仅认 `## F<n>:`、查重 `F#`、拒 gap-card）vs `packages/deep-research-pack/src/lib/run/artifact-codec.ts:104-119`（未 mask、放行 `### F<n>:`，且挡死空 `evidence: []`）。
3. **`leads.md` 双解析分叉**：`checks/lib/gates/node-gate-run-gates.ts:19-149`（`leadsGate`）vs `artifact-codec.ts:83-97`（`validateLeadsDocument`）。
4. **`claims`/`verdicts` 四处重复逻辑**：`checks/lib/gates/verdict-audit-core.ts` 与 `packages/deep-research-pack/src/research-tools.ts` 各自维护了 `VERIFIER_WRITE_TOOLS`（L49 vs L89）、`stripCitations` / `normalizeClaimForContains`（L70 vs L447）、`parseSessionFacts` / `extractChildFacts`（L72–116 vs L190–237）、以及 claim 核验逻辑（L183–233 vs L1278–1375）。
5. **`protocol` 设计体哈希字段分叉（静默不一致！）**：`checks/lib/gates/protocol-core.ts:87-105`（`designBodyOf` 纳入了 `version` 与 `deviations`）vs `src/research-tools.ts:154-162`（`coreDesignBodyStringOf` **漏掉这两个字段**）。
6. **v3 `readiness.json` SHA-256 终稿绑定三份实现**：`pack/src/lib/review/review-readiness.ts#resolveReadinessWithFinalBinding` vs `checks/lib/shared/node-gate-contracts.ts:55-82`（`readinessBindingOfBundle`）vs `mcp/src/artifacts.ts:476-515`（另 `mcp/src/artifacts.ts` 与 `service.ts` 还重造了 `verdicts-r<N>` 扫描、`final/` 过滤与 symlink 安全读）。
7. **包内 `topics.md` 双解析 + `mcp` 绕过分类器 + `checks/lib/` 目录环**：
   - `src/lib/run/topics-schema.ts:89-171` vs `src/lib/run/evidence-matrix.ts:97-133`；
   - `checks/lib/shared/frontmatter.ts` + `evidence-audit-core.ts` vs `evidence-matrix.ts` + `evidence-tool.ts`；
   - `mcp/src/hitl-resolver.ts:137-144` 只 import 了 `type HitlCardKind`，**绕开 `dsh-deep-research-pack/hitl#classifyHitlCard`** 另写仅看 ID 的分类器，且要求 `id === 'research_type'`（`lead.patch.yml` 与 `validateAskUserGuard` 从未声明），`L436` 自动选中的 `确认`/`交付` 又会被 `node-gate-session-gates.ts:218#approvalLabelOf` 判红；
   - `mcp/src/doctor.ts:89-151` 硬编码包目录结构；
   - `checks/lib/shared/`（`node-gate-contracts` / `node-gate-session-gates`）↔ `checks/lib/gates/`（`schema-scan-core` / `node-gate-*`）存在目录级循环依赖。

---

## §2 剩余巨石模块与缠结子系统（对接 `Design-It-Twice` 与 `prototype/LOGIC`）

### 2.1 三座巨石 + 一个 994 行大杂烩

- **`packages/deep-research-pack/src/research-tools.ts`（1,676 L）**：单 `apply()` 内联注册 6 支 Host 工具、大段内联 JSON schema 与手工逆序回滚（`protocol_commit` L1197–1240）。
- **`mcp/src/service.ts`（2,128 L，占 `mcp/src` 的 `27.4%`）**：把 `job.json` 手写解析（L106–446）、路径脱敏、v1/v2 指纹、答题校对、队列/GC/abort 状态机、长轮询复用与 `getReportView` 揉成一锅。
- **`packages/deep-research-pack/src/index.ts`（994 L）**：单插件塞进 5 个正交子系统（冷会话对账 244 L + YAML 正则读 label、手写投影 schema 校验 130 L、`run-anchor` 注入、Lead 专属 `agentTeams`、活标题回退 122 L）。
- **`packages/deep-research-pack/src/guards/{policy,index}.ts`（1,043 + 789 = 1,832 L）**：混放底层 `namei` symlink 解析、失败连击器、业务策略、WeakMap 并发屏障与就地 `Reflect.set(exec, 'signal', ...)` 超时修改。

### 2.2 `src/client/`（126 文件 / 26,477 LOC）的两处深层病灶

1. **`method-library/` 三向循环 ref 缠结**：`MethodLibraryView.tsx`（553 L / 27 hooks）为了打断循环 ref 被迫把 `useOperationQueue`（521 L / 17 hooks / 34-prop `deps`）劈成两半夹住 `useDraftState`（403 L / 24 hooks / 25-prop `deps` / 7 个镜像 `*Ref`），仍留 2 处 `react-hooks/exhaustive-deps` 抑制（L266, L389）与 107 行命令式 `watchCoach` effect。**先做 `prototype/LOGIC.md` 一次性状态机原型拍板全部流转，再重写成纯 reducer + 薄 shell。**
2. **重复投影与 6 条平行订阅环**：`ResearchHeaderPill.tsx`（283 L）重造了 `status-scan.ts` 的整套 `openRun` + `delivered.json` + `foldResearchRunEvents` 流水线；全客户端有 **6 处独立 `followMonotonicEvents` 循环**（`useStatusFeed.ts:150`、`ResearchStatusTab.tsx:555`、`ResearchHeaderPill.tsx:80`、`ResearchFinalTab.tsx:158`、`useGraphFeed.ts:101`、`useMemberActivity.ts:57`）和 **9 处独立 `openRun` 调用方**；另有 `ResearchSidebarBrowser.tsx`（582 L / 28 hooks）与 `useFinalBundleLoader.ts`（306 L / 25 hooks / 13 refs / 6 effects）。**对「共享 Client Run-Session Store」启动 `Design-It-Twice` 并行防锚定设计。**

### 2.3 `src/lib/` 平铺与 `checks/lib/` 微文件碎片化

- **`src/lib/`（72 文件 / 16,600 L）**：仅 `src/lib/run/internal/`（9 文件 / 2,150 L）有封装；`src/lib/run/` 仍有 16 文件（5,348 L）平铺在外，其余 6 个子目录（`events` 11/2,703L、`plan` 6/1,673L、`method-library` 12/1,509L 含 5L/17L 碎片、`workspace` 5/1,260L 含 14L 碎片、`shared` 9/1,167L、`review` 1/790L）**100% 裸奔**。
- **`checks/lib/{shared,harness}/`**：共 **17 个 `<30 L` 微文件**（`bundle-path.ts` 1 L、`pre-commit-paths.ts` 5 L、`local-date.ts` 6 L、`zstd-read.ts` 9 L、`startup-hint.ts` 10 L 等）与巨型领域核（`node-gate-session-gates.ts` 672 L）混居；`checks/smoke/client-load*` 膨胀至 5 文件 / 2,238 L（与 `docs/policy.md:155`「已瘦身」相悖）。

---

## §3 入口边界门与类型逃逸账本的 5 处硬漏洞

1. **`module-entrypoint-graph.ts` 实际只护 `3.7%` 代码**：`discoverDeepModules` 只扫含字面 `internal/` 子目录的文件夹——全仓仅 `src/lib/run/internal/`（**9 / 242 文件 = 3.7%**，`mcp/src/` = **0%**）。且 `L195` 豁免了 `src/lib/run/` 根部 16 个非门面文件、`extractRelativeSpecifiers` 忽略非 `.` 开头导入、循环依赖检测跳过其它全部目录、也未接入 `pnpm verify`。
2. **`stubAs<T>` 仍是未计账的类型逃逸后门**：实测 **`15` 个测试文件**（比 Wave 2 Note 宣称的 14 多 1 个）仍逐字复制 `function stubAs<T>(partial: Partial<T>): T { return partial as T }`，共 **`163` 处调用**（`host-session-titles.spec.ts` 66 处、`host-projection-plugin.spec.ts` 31 处等）。根因：`checks/lib/repo/type-escape-ledger.ts#hasEscapeType` 不拦泛型 `TypeReferenceNode`（`partial as T`），且 `checks/type-escape-baseline.json` 自己的理由字段竟鼓励写 `新写测试改用 stubAs<T>()`！
3. **`checks/type-escape-baseline.json`（194 豁免 + 2 `seamCaps` = 205 处）元数据退化**：`src/` 62 条（`47/62 = 75.8%` 在 `src/client/`，20 条 `line` 已过期，18 条实为内部 `unknown` 收窄而非缺上游类型）；`tests/` 132 条（全缺 `line`，共享一句万能理由）；全部 194 条共用同一个过期日 `2027-06-30`，且含 **26 条重复 `(file, fingerprint)` 项**；另 `no-unknown-casts-baseline.json` 仍冻结 7 处 `as unknown`。

---

## §4 1,230+ 历史缺陷溯源与 7 簇真正的 Replace-Don't-Layer 减负靶点

全历史语料（`_archived/ledger.json` 13 个 epoch `1,139` 张 + 盘上 `91` 张 `BUG-1178..1268` + `0.4.25–0.4.28` + Wave 3 后 12 笔 `fix(...)`）：客户端/竞态 **`41.4%`**、守卫/门禁绕过或误拦 **`26.7%`**、进程/锁/I/O **`20.0%`**、MCP/CLI 契约 **`18.5%`**、宿主投影/作用域 **`17.5%`**、文档/CI/基建 **`16.7%`**、正则/Markdown 解析 **`16.5%`**、symlink/路径穿越 **`11.5%`**（多标签）。

**为什么 3,684+ 测试与 43–68 道门禁仍反复漏抓真实缺陷？** 四个结构根因：

1. **真实宿主/环境边界被桩空**：如 `0.4.27` 中全部 `reconcileColdSessions` 测试把 `getProjectionsFromCache` 桩成 `() => undefined` 或全有/全无 Map，`host-projection-plugin.spec.ts:175` 绕过 `SessionStateRegistry.decodeRows`，`client-load.entry.ts:521` 先点击把 bug 点没了才断言；`BUG-1262`（`pnpm dsh` 动态 import 静默空跑）、`BUG-1266`（>32MB zstd）、`841a9613`（vanilla overlay 漏 `config`）全死在真入口边界。
2. **测 HOW 不测 WHAT**：`tests/` 有 **37 个文件**读取 `pack/src/`（扣除 9 个合法 AST/边界检查后，仍有 **26 个脆源码正则/子串测试** + `cjk-source` 与 `bundle-composition.vendor` 2 个混杂文件）；另有 ~**13 个** `presets/` 散文匹配 + ~**18 个** `content/` 散文匹配 + ~**12 个** `docs/` 散文匹配（`ce1b36ef` 一改手册就炸）。
3. **缺跨面差分一致性 Oracle（Conformance Oracle）**：Guards、Host 工具、MCP、Client 与 `checks/run-gates` 各自过自己的孤立单测，却对同一个概念（v3 哈希目标、fork 继承过滤、门 C、verdict、multiedit）各唱各的调。
4. **逐 BUG 点测堆叠而非类级不变量**：`guards-effect.spec.ts`（**3,380 L / 52 个 `BUG-NNN`**）与 `research-sidebar.spec.ts`（**2,357 L / 43 个 `BUG-NNN`**）不断打补丁用例，孕育了字面相邻复发链（`BUG-1186→1201`、`1175→1199`、`1195→1200`、`1153→1208`、`1182→1211`、`1185→1212`、`852→1243→e210f35a`、`774→1230`）。

### 7 簇真正的 Replace-Don't-Layer 测试整合靶点（非删注释空行！）

| 领域簇 | 当前规模 | 整合方案（经公开 Seam + 状态机/参数化矩阵替换） |
|---|---:|---|
| Final Tab / Studio（`v55`/`v60`/`v61`/`r2`/`sub` 五代叠层） | **16 文件 / 6,561 L** | 按公开 `ResearchFinalTab` 与 `final-bundle-state` 收敛为 3–4 份行为/状态机契约测试 |
| Sidebar / Hub / Start / Tabs | **12 文件 / 7,776 L** | 把 43 个 `BUG-*` 散落断言收进真实 `SessionProjectionCache` + 点击后重分类状态机矩阵 |
| Method Library（跨 3 层碎裂） | **28 文件 / 6,271 L** | 配合纯 reducer 重构合并重复队列/草稿断言 |
| Guards / HITL / Readiness / Protocol | **27 文件 / 11,214 L** | 抽离全工具共享安全/边界矩阵，拆瘦 3,380 L `guards-effect.spec.ts` |
| Status Tab / Radar / Feed | **8 文件 / 3,229 L** | 收归共享 Client Run-Session Store 契约 |
| Defaults（散落 4 目录） | **7 文件 / 2,439 L** | 统一至 `defaults` 公开入口 + 单一属性测试 |
| Session Stream & Follow | **6 文件 / 1,112 L** | 合并重叠矩阵用例，保留 PBT 与 `RemoteMock` 活流 |

> **Pass-2 施工图纸直达**：Layer-0 `run-session-store` + `method-library-reducer` 详设、26+2+6 源码正则测试逐文件处置表、4 大叠层簇零流失切割、40 个 `mutation-core.ts` 锚点提示，以及 `checks/lib/` **450 L 死运行时代码 + 13 个 `<=25 L` 微文件**清理清单，见 [2026-12-29-client-topology-test-cutsheet-and-real-run-forensics.md](2026-12-29-client-topology-test-cutsheet-and-real-run-forensics.md)。
