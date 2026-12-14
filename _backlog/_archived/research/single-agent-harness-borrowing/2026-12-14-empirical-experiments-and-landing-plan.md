---
topic: single-agent-harness-borrowing
intent: 基于 HEAD (e34432f9) 与 vendor/dsh (dsh-v0.2.2-rc.5) 的 6 组只读实证实验，回答「为什么高密度防线仍持续漏 BUG」，输出可直接落地的「剔除 / 更新 / 补充」三表与 5 张候选 Issue 拆分草案
---

# 实证深挖与落地蓝图：6 组实验 × 剔除 / 更新 / 补充 × 候选 Issue 草案

> **交付口径**：本文档全部数字、存活变异体、绕过实案与配置校验结论均来自 `2026-12-14` 对 `HEAD`（`e34432f9`）与 `vendor/dsh`（`dsh-v0.2.2-rc.5` @ `9c2670d3bce5275e0d1610272958121af87787bb`）的 **6 组只读实证实验**，并已按后续两轮对抗复审（消解 6 处 Blocker 与 9 处 Major 耦合/误读）修正落地口径；已转立为 5 张活跃 Issue 卡进入落地闭环。

---

## 1. 根因终答：为什么 `135,504` LOC、`66` 门禁、`91.75%` 行覆盖下还一直漏 BUG？

经过对 [src-coverage.ts](../../../../tools/test/src-coverage.ts)、[change-scope-route.ts](../../../../checks/lib/harness/change-scope-route.ts)、[asset-ledger.ts](../../../../checks/lib/test-infra/asset-ledger.ts)、[smoke-cost-budget.test.ts](../../../../tests/checks/test-infra/smoke-cost-budget.test.ts) 与 40 张最新逃逸卡（`BUG-773`..`BUG-812`）的联合实验，**“防线密却还漏 BUG”的根本原因不是缺 lint、不是缺覆盖率数字，而是 5 个可实证的结构性失真**：

1. **高行覆盖下的“覆而不杀”变异盲区（Exp 1 实证）**：当前包源码行覆盖均值已达 **`91.75%`**（分支 **`82.27%`**），`guards/policy.ts` 达 `91.2%`、`fetch-fallback/policy.ts` 达 **`99.08%`**。但向 4 个核心守卫/审计核注入 `28` 个真实变异体后，**`8` 个直接存活（`71.4%` 杀伤率）**——甚至抓出 `tests/run/gates/verdict-audit.spec.ts:375` 标题声称测试 `bash` 却从未传入 `'bash'` 的“标题撒谎测试”，以及 `guards/policy.ts:486` 不可达死代码。
2. **`pre-commit` 路由黑洞把近半测试架空（Exp 2 实证）**：`change-scope-route.ts` 存在结构性路由盲区，导致全仓 **`186 / 375`（`49.6%`）** 的测试文件在**任何生产代码改动**下都永远不会在 `pre-commit` 执行（包括 `tests/run/` `111/111`、`tests/vendor/` `8/8`、`tests/contracts/` `8/9`）。回放 `6cf96da2..b6d0f480` 区间同时改动生产码与测试的 `23` 次提交，仅有 **`9 / 23`（`39.1%`）** 在修改生产文件时命中了自带全部回归测试，**`5 / 23` 命中数为 `0`**。
3. **`tests/vendor/` 孤立与跨面未闭环，使 `30% + 25%` 的问题反复以 Shadow/漏改穿入（Exp 2 + Exp 4 + Exp 6 实证）**：`BUG-773..812` 中 **`30.0%`（12/40）** 属与 `vendor/dsh` 差分漂移、**`25.0%`（10/40）** 属改 A 漏 B 孪生错，而全套 `8` 个 `tests/vendor/` 契约测试完整跑完仅需 **`5.01s`**（Vitest 执行仅 **`1.22s`**），却被排除在 `pnpm test` 和 `pre-commit` 之外；同时 **`41` 个含异步/订阅/锁事务的源码文件中仍有 `27` 个（`65.9%`）无 `fast-check` 状态机保护**（`BUG-795/797/798/780/802` 集中于此）。
4. **验证资源的“伪信号”与“槽位锁死”（Exp 3 实证）**：
   - 全仓 **`22.0%`（`30,008 / 136,369` LOC）** 与 **`71.2%`（`47 / 66` 道）** L0 门禁投入在文档/Note/台账自理；其中 `asset-ledger` 的 `SELF_REFERENTIAL_BUDGET = 47` 竟然把 **`25 / 47`（`53.2%`）直接导入并测试 `packages/deep-research-pack/src/` 真实源码的测试（含 `2` 支 `fast-check` PBT）错标成 `self-referential`**；
   - `CAP.nightly = 13 / 13` 与 `CAP.slow = 11 / 11` 已满格锁死，结果 **3 套互相重叠的 L2 安装冒烟**与可并入 `preset.e2e` 的 `model-experience.e2e` 占住了宝贵名额，把真正抓到 `BUG-793/811` 的 `gates-git-env.e2e`、抓中端到端启动锁的 `channel-start.e2e` 与英文几何门 `cockpit-locale.entry` 挤在 `dev-only`。
5. **运行态在 `HEAD` 仍存在已实证的真实边界裂口与 DSH 原生压缩组缺挂（Exp 4 + Exp 5 + 复审发现）**：本次实验直接在当前 `HEAD` 复现出 `validatePresentGuard` 两项真实行为缺陷（macOS `/var -> /private/var` 或 symlink 工作区绝对路径误杀、以及有旧 `claims.finalRef: 1` + `PASS` 时直接放行未重审 `final/v2.md`）；同时实测 `token-meter` 对本包中文资产低估 **`1.49×–2.01×`**，且复审发现升至 DSH 0.2.2 后因 `web-app` 在 Host 禁用 `compaction-basic`/`command-compact`/`tool-result-pruner` 并移入 preset 隔离组，本包全部 7 个 preset/worker 当前尚未挂接 `compaction` 组。

---

## 2. 六组实测实验实录（Exp 1–6，全部可独立复现）

### Exp 1 · 零外部依赖内存 Vitest 变异 PoC（`D1` 可行性 × 存活变异体实证）

- **实验方式**：不安装 `Stryker`，在内存构造 `Vite` `enforce: 'pre'` 插件（按 `MUT_FILE` / `MUT_FIND` / `MUT_REPLACE` 精确单点替换，注入失败即抛错，落盘校验命中标记）复用仓库原生 `vitest.config.ts` `forks` 跑器，对 4 个核心裁判/守卫文件注入 **`28` 个真实变异体**，对比其当前行覆盖率（由 `node tools/test/src-coverage.ts` 同日实测）。

| 目标核心文件 | 实测覆盖率（`HEAD`） | 目标测试集（基线耗时） | 注入 / 击杀 / 存活 | 耗时（总计 / 中位） | 实测存活变异体与根因（全部可稳定复现） |
|---|---|---|---|---|---|
| `src/guards/policy.ts` | line `91.2%`<br>branch `78.85%` | `tests/pack/guards/guards-effect.spec.ts` (`1,767ms`) | `8` / `5` / **`3`** | ~`18.3s` | ① `M-GP1`（L486）：`bundleAbs === '<unresolved>'` 实为不可达**死代码**；<br>② `M-GP6`（L287）：放行 `'bash'` 逃逸 `sandbox_permissions` 竟全绿；<br>③ `M-GP8`（L224）：删掉 `(?:archive\|_abandoned\/)?` 竟全绿。 |
| `src/fetch-fallback/policy.ts` | line **`99.08%`**<br>branch `78.36%` | `tests/pack/fetch-fallback/*.spec.ts` (`547ms`) | `8` / `6` / **`2`** | ~`4.1s` | ④ `M-FP5`（L101）：把 RFC1918 `172.16–31` 上界改成 `b <= 20` 存活；<br>⑤ `M-FP6`（L168）：删掉 `nat64` 内网 IPv4 校验存活（**99.08% 行覆盖仍漏两条安全网**）。 |
| `checks/lib/gates/verdict-audit-core.ts` | —（`checks/lib/`） | `verdict-audit*.spec.ts` (`564ms`) + **跨扩至 `tests/run/gates/` 全 36 件 577 测** | `6` / `5` / **`1`** | ~`3.3s` | ⑥ `M-VA4`（L47）：从 `VERIFIER_WRITE_TOOLS` 删去 `'bash', 'pwsh'`——**跨跑 `tests/run/gates/` + `tests/pack/guards/` 共 `37` 文件 `596` 测全绿存活！** 根因：`verdict-audit.spec.ts:375` 标题写着测 `write/edit/apply_patch/bash`，断言体却只测了 `write` 与 `apply_patch`。 |
| `checks/lib/gates/protocol-audit-core.ts` | —（`checks/lib/`） | `protocol-core.spec.ts` (`689ms`) + 扩跑 `tests/run/gates/` | `6` / `4` / **`2`** | ~`4.5s` | ⑦ `M-PA4`（L532）：多版本快照环 `k < protocol.version - 1` 差一错存活；<br>⑧ `M-PA5`（L666）：删 `qRank === undefined` 早退后因 `undefined >= thresholdRank` 为假而落入下支产生同 `code`/`level`（属**断言等价变异**，仅报因文案不同，已在正本实验记录剔除误判）。 |
| **合计** | — | — | **`28` / `20` / `8`**（`71.4%` 杀伤；**7 处真盲区/死代码 + 1 处等价**） | **`31.89s`（中位 `677ms` / 均值 `1,139ms`）** | 证明：**无需引入 Stryker**，复用原生 Vitest 即可以 `<1s/变异体` 的速率对高杠杆裁判核做 Nightly Diff 增量变异。 |

### Exp 2 · `pre-commit` 路由盲区实测 + `BUG-773..812` 提交回放 + `test:vendor` 合流计时

- **方法**：直接对 `git ls-files` 全量非测试受控文件调用 [change-scope-route.ts](../../../../checks/lib/harness/change-scope-route.ts) `routePreCommitScope`，并对 `6cf96da2..b6d0f480` 区间全部提交提取其改动生产文件回放路由匹配。
- **关键实测结果**：
  1. **近半测试库被 `pre-commit` 永久架空**：`375` 个 `tests/*.{spec,test}.{ts,tsx}` 文件中，有 **`186` 个（`49.6%`）** 在任何生产文件改动下都**从未被路由**：
     - `tests/run/gates` `36/36`、 `tests/run/channel` `19/19`、 `tests/run/harness` `19/19`、 `tests/run/shared` `16/16`、 `tests/run/analyze` `12/12`、 `tests/run/probes` `9/9`（即 **`tests/run/` 全部 `111/111` 文件**）；
     - `tests/vendor/` `8/8`、`tests/contracts/` `8/9`、`tests/checks/repo` `22/41`、`tests/checks/shared` `13/16`、`tests/checks/test-infra` `10/18`、`tests/checks/harness` `5/8`、`tests/cockpit/shared` `5/6`。
  2. **回放 `BUG-773..812` 区间真实修补提交（`23` 笔同时改生产码+测试的提交）**：
     - **全部命中回归测试：仅 `9 / 23`（`39.1%`）**；
     - **部分漏测：`9 / 23`**（例如 `487b2ce9` `BUG-773..776` 漏 `5/8`：`patch-targets-parity.vendor.spec.ts`、`verdict-audit.spec.ts`、`bundle-bind.spec.ts`、`journal-wire.spec.ts`、`guard-ledger.test.ts`）；
     - **零命中（`0` 个相关回归测试被 `pre-commit` 执行）：`5 / 23`**——`07515efb`（`BUG-779/786` `0/2`）、`c95f3440`（`BUG-788` `0/3`）、`c9c37c5f`（`BUG-793/811` `0/1`）、`15690ea8`（`BUG-805..808` `0/6`）、`d6d201e0`（`BUG-810` `0/1`）。
  3. **两条造成路由黑洞的源码病灶**：
     - [change-scope-route.ts](../../../../checks/lib/harness/change-scope-route.ts)（L233–L236）把 `hasPackGuards` 与 `hasPackCode` 写成互斥 `else if`，且 `hasPack` 未挂 `tests/run/gates` / `tests/vendor`；`hasChecksOrTools`（L356–366）未映射 `checks/lib/gates/*`→`tests/run/gates/*`、`checks/lib/channel/*`→`tests/run/channel/*` 及 `tests/checks/repo/isolation-preload.test.ts`。
     - [change-scope-route.ts](../../../../checks/lib/harness/change-scope-route.ts)（L266–L267）仍写着旧注释称“`tests/vendor` 用不同 tsconfig 不能进默认测试”，但实测 [vitest.config.ts](../../../../vitest.config.ts) 已让 `spec`/`checks`/`vendor` 共享同一份 `sharedResolve`（`tsconfigPaths: true`），且实测 `pnpm test:vendor` 全跑 `8` 文件 `22` 测仅耗 **`5,010ms`（Vitest 执行仅 `1.22s`）**！

### Exp 3 · 存量验证设施 ROI、耗时、`asset-ledger` 失真与 Nightly 槽位审计

1. **66 道 L0 门禁耗时与结构分布（实测）**：
   - 直调 `node checks/verify/verify.ts`（66 门全量）总耗时仅 **`1,861ms`**（其中异步 `oxlint` `pack-lint` 约 `1,950ms` 并行承担，其余 `65` 道 L0 合计 `< 0.5s`）——`verify` 自身并不慢，真正慢的是 `pnpm` 起壳开销（`~5s`）及重型门外重复跑。
   - **占比结构**：`66` 道门禁中 `b-pack` + `e-workspace` 涉及产品/包约 `19–20` 道（`~30%`），而文档/Note/Backlog/Vendor/元自检占 **`~70%`**；全部 `136,369` 验证代码行中，元治理层（`tests/checks/{repo,test-infra,harness}` + `checks/{verify,lib/repo,lib/test-infra,lib/harness,release}` + 4 支元冒烟）占 **`152` 文件 / `30,008` LOC（`22.0%`）**，产品面对齐测试与门占 **`449` 文件 / `106,361` LOC（`78.0%`）**。
2. **`asset-ledger`（`375` 条，`SELF_REFERENTIAL_BUDGET = 47`）分类失真实测**：
   - 经代码扫描 [asset-ledger.ts](../../../../checks/lib/test-infra/asset-ledger.ts) 与 `47` 支标为 `'self-referential'` 的测试文件，发现其中 **`25 / 47`（`53.2%`）实际上直接导入并测试了 `packages/deep-research-pack/src/` 真实生产代码**（含 `2` 支 `fast-check` PBT，如 `method-library-model.spec.ts`、`product-startup.spec.ts`、`graph-state.spec.ts`、`status-state.spec.ts`、`team-members.spec.ts`、`library-heading-codec.spec.ts`）。它们被误判的原因仅是 `asset-ledger.ts` 要求必须额外导入 `CANONICAL_LIBS` / `STRUCTURED_PKGS` 白名单之一，导致维护棘轮盯错了假债务，同时漏掉 `tests/{cockpit,pack}` 中 `3` 个仅用 `readFileSync` 读模板/正则却标为 `canonical` 的测试（`permission-surface.spec.ts`、`template-contract.spec.ts`、`wave-contract.spec.ts`）。
3. **Nightly `13/13` & `slow 11/11` 挤出效应与重复步骤**：
   - [smoke-cost-budget.test.ts](../../../../tests/checks/test-infra/smoke-cost-budget.test.ts) 锁定 `CAP = { required: 3, requiredSlow: 3, nightly: 13, slow: 11 }`，当前 `ci=3/3`、`nightly=13/13`、`slow=11/11`（`requiredSlow=1/3`）。
   - `checks/smoke/registry.json` 内有 `4` 组明确标注合并 `sunset` 的重叠条目：`release.entry`（`ci`）与 `cold-start.entry`（`nightly`/`slow`）、`lifecycle.entry`（`nightly`）同测 L2 干净室安装；`model-experience.e2e`（`nightly`）的 `sunset` 明写“当 `preset.e2e` 附带首请求计价输出时并入退役”；`cockpit-locale.entry`（`dev-only`）明写“由 `client-load` 吸收后退役”。
   - 同时 [nightly.yml](../../../../.github/workflows/nightly.yml) 的 `deploy` 作业重复跑了 `pnpm typecheck` 与 `pnpm test:vendor`（这两项已在 [ci.yml](../../../../.github/workflows/ci.yml) 每次 push/PR 强制执行），而高价值的 `gates-git-env.e2e.ts`（`fast`）与 `channel-start.e2e.ts`（`medium`）却因名额满格被卡在 `dev-only`。
4. **零调用分析脚本实测**：`probes/analyze/` `14` 个脚本中，`run-inventory.ts` 与 `stream-diagnostics.ts` 在 `package.json`/`checks/`/`tools/`/`tests/`/`.github/` 全无代码引用；[src-coverage.ts](../../../../tools/test/src-coverage.ts) 揭示 `src/fetch-fallback/index.ts`、`src/doctor/{cli,team-layer}.ts` 在 Vitest spec 下覆盖率 `0%`，`src/client/apply.ts` 分支覆盖仅 `39.18%`。

### Exp 4 · `vendor/dsh` 真实源码差分与对抗探针（`HEAD` 直接抓出 2 个活 Bug + 澄清 1 个已固面）

| 探针编号 | 对照对象（DSH 真源 vs 本包实现） | 实测结果（`HEAD e34432f9`） |
|---|---|---|
| **4A · 工具单源** | `vendor/dsh/packages/fs/tool-fs/src/` vs `journal-wire.ts` & `guards/index.ts` | DSH 仅导出 `['write', 'edit', 'apply_patch']`；本包 `WRITE_TOOLS` 含**幽灵工具 `'multiedit'`**，且 [guards/index.ts](../../../../packages/deep-research-pack/src/guards/index.ts) 仍**未导入 `WRITE_TOOLS`** 而硬编码工具名分叉。 |
| **4B · 路径解析** | `fs-local/src/fsio.ts#resolveLocalTarget` & `expandHomePrefix` vs `guards/policy.ts` | `14/15` 组 symlink/`../`/混合大小写/`~/` 对拍一致；唯一差异：`nonexistent-dir/../method-library.md` DSH 抛 `ERR:FS_NOT_FOUND`（`missing.includes('..')`），本包按 `method-library.md` 保守拦截（安全侧，需测试锚定防反向）。 |
| **4C · V4 会话** | `session-format-v3-to-v4#restoreReleasedV4Artifact` vs `appendFallbackSessionTitle` & `buildProjectionSafeEvents` | `appendFallbackSessionTitle` 通过真实 V4 关系与消息校验（`BUG-790` 牢固）；`buildProjectionSafeEvents` 合成的 `tool/result` 缺 `id`/`toolCallId`，不可回写 V4 JSONL，严格限定只读冷投影边界。 |
| **4D · 交付门与 SSRF** | `validatePresentGuard`（[guards/policy.ts](../../../../packages/deep-research-pack/src/guards/policy.ts) + [final-target.ts](../../../../packages/deep-research-pack/src/lib/run/final-target.ts)）与 `isFallbackSafePublicUrl` | **抓出 2 个现行 `HEAD` 活缺陷**：<br>① **Symlink 工作区绝对路径误杀**：当 `cwd` 经符号链接进入（例如 macOS `/var -> /private/var` 临时目录或软链工作区）且 Lead 传工作区内绝对路径调 `present` 时，`extractPresentPaths` 产出物理路径而 `finalPathOfWithin` 用未物理解析的 `cwd` 词法前缀比对，**直接误拒合法交付**！<br>② **旧 PASS 放行未审 `v2`**：在已有合法 v2 `review/readiness.json`（`PASS`）下，Lead 写出未审 `final/v2.md` + `final/readable-v2.md` 调 `present`，`validatePresentGuard` **在 `HEAD` 直接返回 `null` 放行！**<br>**正面否证**：`isFallbackSafePublicUrl` 在 `30` 条测试向量中对全部 `27` 条非公网 SSRF 变体（十进制/十六进制/八进制 IP、`::ffff:7f00:1`、NAT64 `64:ff9b::127.0.0.1`、AWS/GCP 元数据、`.local/.arpa`）**100% 拦截**，`BUG-794` 字面量 URL 解析本身已坚实。 |

### Exp 5 · DSH 原生压缩重发机制（`RuntimeContextProjection`）× CJK `token-meter` 标定 × `cordis.patch.yml` Schema 实测

1. **CJK 低估实测倍数（调用 `vendor/dsh/packages/llm/token-meter/src/estimate.ts#estimateContent`）**：
   - `content/manual.md`（`8,489` chars, `30.8%` CJK）：DSH 估 **`2,127`** vs 合理 BPE ≈ **`3,170`**（低估 **`1.49×`**）；
   - `presets/lead/skills/question-patterns/SKILL.md`（`7,887` chars, `49.4%` CJK）：DSH **`1,976`** vs ≈ **`3,530`**（低估 **`1.79×`**）；
   - `presets/lead/skills/research-brief/SKILL.md` & `presets/critic/skills/adversarial-review/SKILL.md`：均低估 **`1.71×`**；
   - `presets/method-editor/skills/method-interview/SKILL.md`（`63.4%` CJK）：低估 **`2.01×`**；纯中文证据正文（`100%` CJK）：低估 **`2.56×`**。
   - **实证推论**：默认 `thresholdRatio = 0.8` 遇 `1.7×` 低估时，触发点对应真实窗口占用已达 **`~136%`**（直接先撞 `CONTEXT_WINDOW_EXCEEDED`）；按 `0.58`（`0.58 × 1.71 ≈ 0.99`，叠 `headroomTokens: 65536`）可把自动压缩拉回安全窗口内。
2. **原生 `RuntimeContextProjection`（`agent-loop/src/runtime-context.ts`）6 步实跑证明**：
   - Turn 1 首次发出 `<system-reminder>`（`152` 字节）→ Turn 2 状态未变返回 `undefined`（**0 字节重发，KV 前缀完全保真**）→ 注入真实压缩替换事件（`surfaceOp: { op: 'replace' }` 且 `sourceEventSeqs` 覆盖快照 `seq`）→ Turn 3 **无需自建压缩监听器即自动重发完整快照**（`248` 字节，自动带 `"It replaces earlier versions of this context, including any retained in conversation summaries."`）→ Turn 4 再次返回 `undefined` → Turn 5 离散阶段切换（`HITL1 -> wave-1`）精确发出一次，Turn 6 再次静默。
   - 同步核实：[content/index.ts](../../../../packages/deep-research-pack/src/content/index.ts) 与 [defaults/index.ts](../../../../packages/deep-research-pack/src/defaults/index.ts) 的 `SystemPromptLike` 类型当前均**未声明 `required?: boolean`**，且两者均未传 `required: true`（在 `system-prompt` 抑制可选上下文时会被连带过滤）。
- **修正复审纠偏（B1 / B2）**：① DSH 0.2.2 已在 `web-app/cordis.patch.yml` 将 Host 层 `compaction-basic` / `command-compact` / `tool-result-pruner` 设为 `disabled: true` 改为按 preset 挂载隔离 `compaction` `cordis:group`（本包 7 个预设当前全部未挂！），真实 provider/model 名为 `deepseek-official` / `deepseek-account` 与 `deepseek-flash` / `deepseek-v4-pro`（非 `deepseek-chat`）；因此应在研究预设内补挂隔离 `compaction` 组、仅调顶层 `thresholdRatio: 0.6` 并保持 `tool-result-pruner` 原生默认 `8192/4096/1024`。② 压缩后重发由 `RuntimeContextProjection` 自动完成，与 `required: true` 无关；`research:manual` 不开 `required: true`（避免污染 `minimal` 预设），仅给离散 `research:run-anchor` 开启 `required: true` 且非研究/未绑定会话返回空串。

### Exp 6 · 异步状态机 PBT 缺口 × 跨面工具/ToolView × 模板/Skill Dogfooding

1. **异步/有状态模块 `fast-check` 覆盖缺口（`27 / 41` 未覆盖 = `65.9%`）**：全包 `41` 个含 `AbortController` / 定时器 / 订阅 / `follow` / 落盘事务源码文件中，仅 **`14` 个**被 `16` 个 `fast-check` 测试覆盖；**`27` 个未接入 PBT**，包含第 5 代缺陷直接命中点 [watch-method-mutations.ts](../../../../packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts)（`BUG-795`）、[session-stream-store.ts](../../../../packages/deep-research-pack/src/client/contract/session-stream-store.ts)（`BUG-798`）、[method-library-io.ts](../../../../packages/deep-research-pack/src/method-library-io.ts)（`BUG-780`）、[settings.ts](../../../../packages/deep-research-pack/src/startup/settings.ts)（`BUG-802`）及 `session-follow.ts` / `final-availability-store.ts` / `delivery-watch.ts` / `useGraphFeed.ts` / `useMemberActivity.ts` / `useRunSourcePicker.ts`。
2. **自定义工具 × Client ToolView × i18n（澄清真状态）**：`6` 个自有方法库工具均已进入 `METHOD_LIBRARY_TOOL_KEYS` 并由 [apply.ts](../../../../packages/deep-research-pack/src/client/apply.ts) 与 [MethodLibraryToolCard.tsx](../../../../packages/deep-research-pack/src/client/method-library/MethodLibraryToolCard.tsx) 全量接入 `props.t(...)`（`BUG-787` 已闭合），但该接线依靠常量遍历实现，简单字符串 grep 会误报——证明 `D3` 矩阵必须通过 AST/导出枚举联动检验。
3. **模板与示范 Dogfooding**：`claims.json`、`verdicts.json`、`evidence-entry.md` 及 `4` 处内嵌 JSON 块全过生产解析器；`protocol.json` 模板在 `created` 占位与 `method.id` 占位两项按预期触发结构提示（模板占位可按占位/实值白名单区分）。

---

## 3. 可直接落地的三张决策表（剔除 × 更新 × 补充）

### 表 3.1 · 剔除与合并清单（做减法，腾出槽位并消假信号）

| # | 剔除 / 合并对象 | 实证依据（Exp 1–6） | 建议执行动作 | 预期收益 |
|---|---|---|---|---|
| **T1** | `cold-start.entry.ts`（`nightly`+`slow`）与 `lifecycle.entry.ts`（`nightly`）之重叠项 | Exp 3：与 `release.entry.ts`（`ci`+`slow`）三套分头跑 L2 tarball 干净室安装，各自 `sunset` 均明写应合并 | 将 `cold-start` 仓外 home 解析与 `lifecycle` 安装-移除闭环并入统一 L2 干净室矩阵（`release.entry` + 精简 `lifecycle`），退役 `cold-start.entry.ts` | **释放 `1` 个 `nightly` 槽位 + `1` 个 `slow` 名额** |
| **T2** | `model-experience.e2e.ts`（`nightly`）独立条目 | Exp 3：其 `registry.json` `sunset` 明写“当 `preset.e2e` 真挂载附带首请求计价时并入退役” | 将 `token-meter` 首请求计价逻辑并入已有 `ci` 入口 `preset.e2e.ts` 后退役本脚本 | **再释放 `1` 个 `nightly` 槽位**，且使首请求计价升格至每次 Push 可见 |
| **T3** | `.github/workflows/nightly.yml` 冗余 step | Exp 3：`nightly.yml` `deploy` job 重复跑 `pnpm typecheck` 与 `pnpm test:vendor`，而 `ci.yml` 每次 push/PR 已强制执行 | 删除 `nightly.yml` 中冗余重复步骤（或仅保留与打包/smoke 联动的最小构建） | 消除双份 CI 耗时，把夜间资源聚焦重型浏览器/回放/变异 |
| **T4** | `asset-ledger` 扭曲的 `'self-referential'` 判定口径 | Exp 3：`25 / 47`（`53.2%`）标为自指的资产实测导入并测了 `packages/deep-research-pack/src/` | 修正 `asset-ledger.ts` AST 分类：直接测 `packages/deep-research-pack/src/` 的归为实测域（按 `canonical`/真实消费者计），把**只读文件做正则/CSS 串匹配且零导入运行码**的测试（如纯读模板/源码文本）单独标出并收紧预算 | 停止用错指标惩罚真实单元测试、停止纵容脆弱字符串正则测试 |
| **T5** | `guards/policy.ts:486` 死代码与 `WRITE_TOOLS` 幽灵 `'multiedit'` | Exp 1（`M-GP1`）+ Exp 4A（DSH `tool-fs` 无 `multiedit`） | 移除 `bundleAbs === '<unresolved>'` 不可达分支；将 `journal-wire.ts#WRITE_TOOLS` 收敛为与 DSH `tool-fs` 同源的 `['write', 'edit', 'apply_patch']`（保留历史回放解析单独映射如必要） | 消除死分支与跨文件幽灵工具噪声 |
| **T6** | 零代码消费的 `probes/analyze/{run-inventory,stream-diagnostics}.ts` | Exp 3：`0` 处源码/脚本/测试引用 | 审计是否已被 `run-dashboard` / `session-events` 取代；确认无人工 CLI 依赖后归档或清理 | 减脂维护表面积 |

### 表 3.2 · 更新清单（修补失明旧武器，最高 ROI）

| # | 更新对象 | 实测缺口（Exp 1–6） | 精确改动设计 | 预期拦截面 |
|---|---|---|---|---|
| **U1** | `checks/lib/harness/change-scope-route.ts` | Exp 2：`49.6%` 测试文件永不触发；`BUG-773..812` 回放仅 `39.1%` 全命中 | ① 拆掉 `hasPackGuards` 与 `hasPackCode` 互斥 `else if`；② `src/guards/` & `src/lib/` 改动联动路由 `tests/run/gates/*.spec.ts`；③ `checks/lib/gates/`、`checks/run-gates/` 改动路由 `tests/run/gates/`；`checks/lib/channel/` & `tools/channel/` 改动路由 `tests/run/channel/` 与 `isolation-preload.test.ts`；④ 移除已过时的 `tests/vendor/` 隔离注释，改入常规路由 | 在 `<15s` 目标内直接把漏网的 **`5/23` 零命中修补**拉回本地门禁 |
| **U2** | `package.json` `test` 与 `test:vendor` 合流 | Exp 2：`pnpm test:vendor` 仅 **`5.01s`**（Vitest **`1.22s`**），且 `vitest.config.ts` 已同用 `sharedResolve` | 将 `pnpm test:vendor` 纳入 `pnpm test` 默认队列，使 DSH 差分契约每次本地全跑必执行 | 彻底消除本地 `pnpm test` 漏跑 `tests/vendor/` 的结构缝 |
| **U3** | 现行 `HEAD` 活缺陷与 Exp 1 存活断言补血 | Exp 1（7 盲区）+ Exp 4D（2 活 Bug） | ① 修复 `finalPathOfWithin` / `validatePresentGuard` 未规范化 symlink `cwd` 导致的合法绝对路径误杀；② 为 v2 `readiness.json` / `validatePresentGuard` 增加 `finalRef` 版本与新鲜度绑定，封死“旧 PASS 放行新 v2”；③ 修复 `tests/run/gates/verdict-audit.spec.ts:375` 实测 `'bash'`/`'pwsh'`，并补齐 `M-GP6/8`、`M-FP5/6`、`M-PA4` 测试用例 | 当场闭环当前 `HEAD` 已实证缺陷与 7 个变异逃逸点 |
| **U4** | 用 `T1/T2` 腾出的 Nightly 槽位转正 `dev-only` 逃犯 | Exp 3：`gates-git-env`、`cockpit-locale`、`channel-start` 被锁在 `dev-only` | 将 `gates-git-env.e2e.ts`（`fast`）升格进 `nightly`（或并入 `gates.e2e`）；将 `cockpit-locale.entry` 并入 `client-load.entry` 后视余量升级 `channel-start.e2e.ts` | 防止 `BUG-793/811`、`BUG-537/757` 类边界再次离线腐烂 |
| **U5** | `src/content/index.ts` & `src/defaults/index.ts` `SystemPromptLike` | Exp 5B：两者缺 `required?: boolean` 且未设 `required: true` | 为 `research:manual` 与 `research:defaults`（连同新增 `research:run-anchor`）显式启用 `required: true` | 保证 DSH 抑制可选上下文时研究边界与规则不丢失 |
| **U6** | `docs/reference/escape-rate-ledger.md` 生成器 | Exp 3 + `2026-12-09` Note 未完成项 | 把逃逸台账渲染接入 `tools/record/render-docs-reference.ts`（`pnpm docs:gen` / `docs:check`），增加当月归档脉冲行（解决 `12` 月突增 `320+` 张卡下月中旬才拉红的滞后） | 实时暴露月内逃逸突增 |

### 表 3.3 · 补充清单（零重包、DSH 原生优先增量）

| # | 补充能力 | DSH 原生 / 零重包底座与复审边界 | 补位位置与红绿判据 |
|---|---|---|---|
| **A1** | **零 Stryker Nightly 策展内存变异器（`D1` · B6 方案 A）** | 复用 `Vitest 4` + Exp 1 验证过的 Vite `enforce: 'pre'` 内存替换插件 | `checks/lib/test-infra/mutation-core.ts` + `checks/smoke/mutation.e2e.ts`（占用 1 个 `nightly` 槽），对 10–15 个裁判核白名单跑确定性策展变异集（零 `fetch-depth: 1` 空跑风险），存活/未注入即红；并写 Note 局部更新 `2026-12-09` 结论 |
| **A2** | **3 条 `vendor/dsh` 真源差分家族（`D2`）** | `fs-local` (`resolveLocalTarget` / `expandHomePrefix`)、`session-format-v3-to-v4`、`agent-preset` 切换事件 | 补入 `tests/vendor/`：`path-parity.vendor.spec.ts`、`session-v4-parity.vendor.spec.ts`、`preset-switch.vendor.spec.ts` |
| **A3** | **3 张跨面完备闭集矩阵 + XSS AST 守卫（`D3`）** | `tool-fs` 真实工具集、`presets/` + `workers/` 清单、`semantic-guardrails.test.ts` | ① `WRITE_TOOLS` × `guards/index` × `verdict-audit-core` × `journal-wire`；② 受保护路径 × 全 7 预设/Worker；③ `METHOD_LIBRARY_TOOL_KEYS` × ToolView × `zh/en`；④ `semantic-guardrails` 禁无 `noopener` `window.open` / `innerHTML` / 非安全同源 `blob:` HTML |
| **A4** | **Preset 隔离 `compaction` 组补挂 + 离散 `research:run-anchor`（`R1` · B1/B2/M9）** | DSH 0.2.2 `cordis:group` (`compaction-basic` / `command-compact` / `tool-result-pruner`) + `researchRun` 投影 | 先补齐 7 个 preset/worker 缺失的 `compaction` 组（3 个 optional `peerDependencies`、`thresholdRatio: 0.6`、保持 pruner 默认 `8192/4096/1024`）；`index.ts` 新增基于 `researchRun` 投影折算（零扫盘猜测）的离散 `research:run-anchor` `{ required: true, interpolate: false }` |
| **A5** | **`workflow` `tools/execute` 超时包装 + 防自锁连败熔断 + `200 OK` 空壳告警（`R3` + `R4` · B4/M9）** | `ctx.tools.guard` + `ctx.on('tools/execute')`（`timeout-policy` 范式）+ `tools/post-execute` + `agent/pre-step` | `guards/index.ts` 用 `WeakMap<Agent>` 追踪连续非同参错误（排除 `DeepResearchGuardError` 防自锁，成功/人类消息清零），为 `exec.name === 'workflow'` 挂 `AbortSignal.timeout`；`fetch-fallback` 对 `200 OK` Turnstile/挑战页**仅 fail-loud 加 `soft_blocked` 警告，绝不调用 API 绕过反爬**；`stream-fault.e2e.ts` 扩面 |
| **A6** | **5 高危异步 Store `fast-check` + 3 种盘探针 `collateral-check` + 评委退化门 + `$0` Cut-Point（`D2` + `R6` · M9）** | `fast-check` + `collateral-check.ts` + `judge-calibration.ts` + `dsh-llm-replay` | 为 `watch-method-mutations`、`session-stream-store`、`session-follow`、`method-library-io`、`startup/settings` 补交错 PBT + 静默 `dispose()`；只给 `rerun-triage`/`defaults`/`method-library` 3 支种盘探针接 `collateral-check.ts`；`judge-calibration.ts` 增逐题 `Pass→Fail` 与 Rubric 反转检测；沉淀 2 组 `dsh-llm-replay` `$0` Cut-Point 夹具 |

---

## 4. 5 张已转立的 Issue 卡（v2 消雷最终版）

> 以下 5 张草案已按 v2 复审（B1–B6、M1–M9）定稿并正式立卡进 `_backlog/issues/`，对应 `待落地` 卡片：

1. **[Issue 1 · `[P0]` 现行 `HEAD` 交付守卫止血、`pre-commit` 路由修补与 `test:vendor` 合流](../../settled_issues/2026-12-14-harness-p0-guard-routing-vendor-merge.md)**（可行性 `95%+`）：`guards/policy.ts` 物理 `cwd` + `claims.finalRef` 绑定 + 删 L486 死分支 + Exp 1 7 处断言补血 + `change-scope-route.ts` 精细化路由与 `run-silent.ts` 直调 `.bin/vitest` + 单进程 `vitest` 合流 `test:vendor`（同步 5 处耦合）。
2. **[Issue 2 · `[P0]` 冒烟槽位重构与减负、`channel-start` 升格与 `escape-rate-ledger.md` 纯函数生成](../../settled_issues/2026-12-14-harness-smoke-slot-rebalance-and-escape-gen.md)**（可行性 `95%`）：撤回 `T4`/`T6`；仅退役 `cold-start.entry.ts`（清 5 处耦合）、`model-experience.e2e.ts` 并入 `method-library-tool.e2e.ts`、`gates-git-env.e2e.ts` 并入 `gates.e2e.ts`、删 `nightly.yml` 冗余 step；释放槽位升格 `channel-start.e2e.ts`；`escape-rate-ledger.md` 纯函数接入 `docs:gen`。
3. **[Issue 3 · `[P0]` DSH 原生差分家族、跨面完备矩阵、XSS AST 守卫与 Nightly 策展内存变异器](../../settled_issues/2026-12-14-harness-vendor-diff-matrices-and-inproc-mutator.md)**（可行性 `90%`）：`guards/index.ts` 共用 `WRITE_TOOLS`（保留 `'multiedit'` 超集）+ `tests/vendor/` 3 组差分家族 + 3 张跨面矩阵 + `semantic-guardrails` XSS AST 守卫 + `checks/smoke/mutation.e2e.ts`（B6 方案 A，~25–35 个非等价策展变异体，零 Stryker）。
4. **[Issue 4 · `[P0/P1]` 运行态原生挖潜：补挂 Preset 隔离 `compaction` 组、离散 `research:run-anchor` 与硬边界补位](../../settled_issues/2026-12-14-runtime-compaction-anchor-and-hard-guards.md)**（可行性 `90%`）：补齐 7 个 preset/worker 隔离 `compaction` 组（3 optional peers、`thresholdRatio: 0.6`、保持 pruner `8192/4096/1024`）+ 基于 `researchRun` 投影的零猜测离散 `research:run-anchor` + `guards/index.ts` `tools/execute` `workflow` 超时包装与防自锁连败熔断 + `fetch-fallback` `200 OK` 空壳只报不绕 + `stream-fault.e2e.ts` 扩面。
5. **[Issue 5 · `[P1/P2]` 高危异步 Store PBT 补全 × 种盘探针 `collateral-check` × 评委退化门与 `$0` Cut-Point](../../settled_issues/2026-12-14-async-pbt-collateral-and-cutpoint-replay.md)**（可行性 `90%`）：5 个未测异步 Store `fast-check` + 静默销毁；3 支种盘行为探针接入 `collateral-check.ts`；`judge-calibration.ts` 反转与逐题 `Pass→Fail` 退化门及 `--holdout-dir`；2 组 `dsh-llm-replay` `$0` Cut-Point 夹具。
