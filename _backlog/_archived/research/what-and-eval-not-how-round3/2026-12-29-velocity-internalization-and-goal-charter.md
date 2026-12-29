---
topic: 高速落地工程、永久内化矩阵与防刷分 /goal 宪章
intent: 回答用户「如何动手速度快」与「重要经验如何永久内化」两条硬要求，并对照 Matt Pocock 全量技能找出尚未用透的高杠杆工具
---

# 高速落地工程、永久内化矩阵与防刷分 `/goal` 宪章

> 对应核心目标：提速不是靠砍质量门禁或跳过双轴审查，而是**砍掉无效起价与串行返工**；内化不是往 `AGENTS.md` 再塞一段长文（本次 **`AGENTS.md` 净增 `+0 B`**），而是**让机器能查的咬合变红、让判断类沉进审查期文档、让 `/goal` 自身免疫 Goodhart 刷分**。

---

## §1 高速落地工程：实测 3–5× 提速的 4 个杠杆

### 1.1 亚 2 秒内环（绕开 `pnpm` 在巨型 vendor workspace 上 3–5 秒起价）

当前工作树实测基准（2026-12-29）：

| 用途 | 慢路径 | 快路径（内环首选） | 实测耗时 |
|---|---|---|---:|
| pack 类型检查 | `pnpm typecheck` | `./node_modules/.bin/tsc -b packages/deep-research-pack --noEmit` | **`0.23s`** |
| 单文件 lint | `pnpm lint` | `./node_modules/.bin/oxlint -c .oxlintrc.staged.json <file>` | **`0.93s`** |
| 定向 L0 门禁 | `pnpm verify` | `node checks/verify/verify.ts --only=<gate>`（全量 `verify.ts` 仅 `4.07s`） | `<1s` / `4.07s` |
| 单文件 Vitest | `pnpm exec vitest run <f>`（`5.36s`） | `./node_modules/.bin/vitest run <file>`（仅切片边界跑全量） | `~1.5–2s` |

### 1.2 Git 历史手术级恢复（分钟级清零二轮损坏，禁逐文件手改）

- **`2ab4d8b8` 误砍内容**：`content/lenses/*.md` 与 `content/waves/lens-fanout.js` 直接用 `git checkout 2ab4d8b8~1 -- ...` 一键无损还原，再用 `git diff` 逐项复核是否引入任何过期规则。
- **`20375df4` 剥除的空行/注释/697 处 `负例留证`**：已实证 `20375df4` 之后两笔提交（`062c3731` / `1bceb60e`）与 `tests/`、`checks/`、`packages/`、`mcp/` **零重叠**，直接执行 **`git revert --no-commit 20375df4`**（`0.5s`，零冲突）一次性无损还原 619 个文件、697 处 `负例留证`、3,568 行 JSDoc 并删掉伪桶 `src/public-api.ts`。

### 1.3 互不冲突的文件所有权并行切片（锁住 Smart Zone）

- 每一波按**物理文件域零重叠**拆出并行轨（见材料 5 的 Wave B1–B4），用独立 subagent 或 worktree 并行推进，单次提交严格控制在 **`<=25` 个文件**（严禁重演一轮 136 文件、二轮 619 文件的霰弹枪提交）。
- 仅在每条并行轨汇合后跑一次全量 `pnpm verify && pnpm test && pnpm typecheck && pnpm lint:type-aware`。

### 1.4 真模型 API 前的 `<2s` Keyless 预检

调用任何真模型 Eval 之前强制先过 keyless 预检：`content-integrity`（零截断）+ 终态全量 Prompt `detectPromptLeakage` + 8 工具全生命周期集成测试——杜绝像二轮那样烧完真 API 额度才发现 `seamScope` 泄漏、`claims_submit` 死锁或 vanilla overlay 缺 `config`。

---

## §2 永久内化矩阵（机制归位，`AGENTS.md` 净增 `+0 B`）

遵循 `writing-for-agents` 与 `retro` 的上下文压力不对称律：**机械规则变确定性红灯，判断规则进审查期 `review-standards.md`，`AGENTS.md` 不增一字节**。

| 二/三轮惨痛教训 | 永久落家 | 类型 | 咬合反证（`Pass → Fail → Pass`） |
|---|---|---|---|
| 8 个 lens 文件被截断、JS 被 minify、`synthesis` 跳号、`question-patterns` 假引用 | 新门禁 / 契约 `content-integrity` | 机械 | 故意截断一句不闭合括号/引号或跳号 → 红 |
| `eval-ai.ts` `seamScope` 绕过泄题、未验技能加载 | `eval-ai` 终态 `detectPromptLeakage(casePrompt)` + `mustLoadSkills` | 机械 | 在 `seamScope` 注入 `## 决策摘要` → 启动即红 |
| `public-api.ts` 伪桶刷分、漏 203 动态 import、靠删注释刷 LOC | 重写 `measure-seam-ratio.ts`（含动态 import、禁非 `package.json#exports` 桶、加报公平纯代码 LOC 比） | 机械 | 把内部文件 `export *` 进未发布桶 → 红 |
| `module-entrypoint-graph` 只护 3.7%、漏非相对 import 与目录环 | 扩展扫描根至 `src/lib/*`、`src/host/`、`mcp/src/`、`checks/lib/`（禁 `shared↔gates` 环），接入 `verify` | 机械 | 制造一次内部穿透或目录环 → 红 |
| `stubAs<T>`（`partial as T`）逃逸 15 文件 / 163 处 | 扩展 `type-escape-ledger.ts#hasEscapeType` 拦泛型 `partial as T`（附存量只降不升基线） | 机械 | 新增一个 `stubAs<T>` helper → 红 |
| 跨工具 Catch-22 死锁与影子解析分叉 | keyless 8 工具全生命周期集成测试 + 跨面差分一致性套件（pack vs checks vs mcp） | 机械 | 让 `claims_submit` 只认 `final/v1.md` 或改哈希字段 → `<2s` 红 |
| `mcp/bootstrap.ts` 漏拷 3 个 locale | 改从 `package.json#files` 单源派生 + 漂移测试 | 机械 | 在 `package.json#files` 增一项 → 自动同步或红 |
| 任何为了达标数字而牺牲可读性/真实性的行为 | `docs/contracts/review-standards.md` 新增 **RS7 · 反 Goodhart 与指标诚实性** + `.agents/skills/reviewing-a-delivery/SKILL.md` 加 1 条检查 | 审查期判断 | Fresh-Context 审查必查「是否删注释/建伪桶/塞答案/造假基线」 |

### 防刷分 `/goal` 执行宪章（供 promote 进 Wave A–D issue 卡使用）

1. **只用结构/行为不变量当退出门**，禁用裸 LOC / 裸正则计数 / 裸百分比作为独立完成判据；
2. **每个切片 `<=25` 文件**，合并前必经 Fresh-Context 并行三查（`Spec` + `Standards` + `RS7 Anti-Goodhart`）；
3. **无红证不落门禁、无真实边界不写测试**：新断言必须见过目标故障变红（还原绿）；
4. **任何删除门禁或变更合同行为必须同 diff 清理所有活文档与台账引用**（禁留 `78b9c722` 式 8 处文档说谎）；
5. **缺凭据或未跑必标 `exit 2 / 未跑`**，严禁用 Mock 或 `n=1` 代替多轮真模型证据。

---

## §3 Matt Pocock 全量技能未用透审计（零重复，补短板）

对照 `~/mattpocock-skills/` 与本机 `~/.gemini/config/skills/`（27 个活技能），以下 6 项在一、二轮中被「跳过或形似神不似」，三轮明确接线：

| 技能 / 原则 | 一、二轮实际状态 | 三轮具体接线 |
|---|---|---|
| `design-it-twice`（防锚定并行探索） | **从未真正跑过**，直接拍脑袋写 `public-api.ts` 与扁平工具 | 用于 Wave B2（`research-tools` / `mcp/service` 拆分）与 Wave B3（共享 Client Run-Session Store） |
| `prototype/LOGIC.md`（单文件 HTML 状态机原型） | **从未用于 `method-library/`** | 在重写 `MethodLibraryView` + `useDraftState` + `useOperationQueue` 前先拍板全部流转 |
| `setup-ts-deep-modules`（多小入口 + **禁 Barrel** + 深度定公私） | 反着做了一个未发布巨型 barrel `public-api.ts` | 删伪桶，扩展 AST 入口边界至 `src/lib/*` / `src/host/` / `mcp/src/` / `checks/lib/` |
| `tdd`（Seam 优先 + Replace Don't Layer + 独立真值） | 26 份源码正则测试 + 16 份 Final Tab 叠层仍在，还靠 `20375df4` 删空行冒充瘦身 | Wave C 逐簇用公开 Seam 契约测试真正替换并删旧浅测 |
| `diagnosing-bugs`（先建 2s 必红循环） | `claims_submit` / `0.4.27` 都是缺少真边界 2s 必红环 | 先写 8 工具生命周期与 `SessionProjectionCache` 必红测试再修 |
| `phase-boundaries` + `retro`（Smart Zone + 主动清误拦/死规则） | 619 文件超大提交炸穿 Smart Zone；`78b9c722` 悄悄删规矩不改文档 | 单提交 `<=25` 文件；合同退役同 diff 清零 8 处死引用 |
