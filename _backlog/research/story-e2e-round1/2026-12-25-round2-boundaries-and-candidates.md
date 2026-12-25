---
topic: Story Charter 第一轮补跑（2026-12-25 第二轮）— 未跑边界 + 流程/门禁候选
intent: 补齐 SC-05 / SC-02 reload / SC-04 auto / SC-03 孤儿续跑与真安装，落四条流程/门禁候选，记新 BUG-1236（只报不修）
---

# Story Charter 第一轮补跑（2026-12-25 第二轮）

> 用户 2026-12-25 直派：「都进来弄完吧，BUG 先报，暂时别修」。
> 脚本 = `runtime/story-e2e-round1/sc05-*.ts` / `sc02-reload.ts` / `sc04-auto.ts` / `sc03-orphan.ts`（gitignored），日志 `/tmp/sc*.log`。

## 1. 未跑边界补跑

| 边界 | 结果 | 证据 |
|---|---|---|
| SC-05 语言切换 zh→en→zh | 已跑 → **发现 BUG-1236**（终稿页签标题不跟随 locale） | `/tmp/sc05-locale.log`、`/tmp/sc05-title-freeze.log` |
| SC-02 归档 reload | 已跑绿 | `/tmp/sc02-reload.log` |
| SC-04 auto 清空 | 已跑绿 | `/tmp/sc04-auto.log` |
| SC-03 孤儿续跑 | 已跑绿（合成 orphan） | `/tmp/sc03-orphan.log` |
| 真安装（L2） | 已跑绿：`release.entry: ALL PASS`（tarball → 干净 profile → plugin add → doctor → preset.e2e → remove → 端口释放） | `/tmp/release-install.log` |

### SC-05 语言切换

- zh：`读者 审计 核查清单 审计版 · v1 专注阅读 过程 →`；tabs `["终稿","读者","审计","核查清单"]`
- en：`Read Audit Claim Audit edition · v1 Focus reading Process →`；tabs `["终稿","Read","Audit","Claim"]`
- en 新建的状态页签：`Status / Progress / Graph`；en Hub tabs：`Research archive / Method library / Kickoff Defaults`
- en raw-key hits：`[]`；切回 zh 正常。
- **BUG-1236**（P2 · e2e · 已修）：已打开的终稿页签标题仍是「终稿」（en 词典有 `tabFinal: 'Report'`）；状态页签的 title slot 是响应式的（en↔zh 都会变），终稿/证据页签没有 title slot。
- 对照复现：`sc05-title-freeze.ts` → `zh → en` 后 `["终稿","Read","Audit","Claim"]`；`en → zh` 后 `["终稿","研究状态","进度与覆盖","推理脉络"]`。

### SC-02 归档 reload

- 归档 → `archivedSection 1` → reload → 仍 `archivedSection 1` → 恢复 → `delivered` → reload → 仍 `delivered`。
- 注：reload 后 `[data-row-key^="session:"]` 计数为 0 是「其他对话」折叠所致，不是回归。

### SC-04 auto 清空

- deep → `{"schema":1,"revision":1,"effort":"deep"}`；auto → `{"schema":1,"revision":2}`（`effort` 字段消失，无 `"auto"` sentinel）；depth 文本「自动（由 Lead 判断）」；receipt `已保存 · v2`；reload 后仍「自动」、revision 2。

### SC-03 孤儿续跑

- 在 scratch workspace 合成 `drt_orphan-probe-1235/`（question.md / run.md / evidence）→ Hub 卡片 `ownership=orphan`、`phase=in_progress`、有「在新会话中续跑 →」。
- 点击 → Hub 关闭；composer 预填 `请继续推进工作区既有研究档案 \`drt_orphan-probe-1235\`（课题：…）：…`（全文见日志）→ 未自动发送。
- 会话数 1→1（`startSession` 复用当前 blank 会话，非新建行）——按现有「新研究」语义，不算缺陷。

## 2. 门禁 / 流程候选落地

### 2.1 全 Chromium 入口共享零 4xx/5xx 底线

- `checks/lib/harness/browser-tripwire.ts`：`createHttpFailureWatch`（纯状态机：response>=400 / requestfailed 入账；ignore 命中进 ignored 可审计）+ `isBenignBrowserHttpNoise`（workspaceFiles list/read、deviceHub 上报的 `net::ERR_ABORTED` 与非 git `changes.summary` 404）。
- `checks/lib/harness/playwright.ts`：`attachConsoleTripwire(page, { ignoreHttpFailure })` 返回增加 `httpFailures` / `ignoredHttpFailures`（console 面不变）。
- 入口断言：`product-boot`、`cockpit-locale`、`snapshot-replay`、`client-hitl` 各加「零非预期 HTTP 4xx/5xx」；`client-load` 原有等价断言保留。
- `tests/checks/shared/test-lanes.test.ts` 静态守卫：所有 `launchChromium` 的 `*.entry.ts` 必须出现 `httpFailures`。
- 验证：`product-boot.entry` GREEN（含新检查）；`cockpit-locale.entry` 8/9（HTTP 检查 PASS；余 1 条 S30 Settings 失败见 §4）；`snapshot-replay` / `client-hitl` 未重跑（慢/dev-only）。

### 2.2 registry `noClaim`

- 35 条 smoke registry 全部补 `noClaim`（与 uniqueClaim 成对：这条明确证明不了什么）。
- `tests/checks/test-infra/smoke-oracle-surface.test.ts` 契约要求 `noClaim` 字符串 ≥10 字；`docs/testing.md` 资产账行 + 反模式行提及。

### 2.3 flake 归因记录

- `docs/testing.md` §2.4 新增第 7 条：间歇失败先按「产品缺陷 / 环境 / 测试自身」归因再决定重试；重试只许外部边界且写理由；不得「重跑绿」结案，修完在后续窗口看复发；归因写 bug 卡或提交说明。

### 2.4 Story Charter 模板入 skill

- `.agents/skills/exploratory-verification/SKILL.md` E5 增「Story Charter 形态」：前置状态 / ≥2 互异跨步动作 / 前端可见预期 / 领域真态 / ≥1 对抗变体 / `derived_from_sut_code:false` / 预算 / 停止 / 证据落点 + repro-first。

## 3. 慢资产退役审计

见 [2026-12-25-slow-asset-audit.md](2026-12-25-slow-asset-audit.md)：35 条 smoke（ci 3 / nightly 13 / dev-only 19；slow 11），无一条 sunset 条件满足 → 本轮不退役、不新增。

## 4. 本轮观察（非新 BUG 主诉）

- `cockpit-locale.entry` 的 S30「en Settings 仅保留 General + Models」持续失败（detail `/Shortcuts/i`）：根因 = 泄漏正则 `/Shortcuts/i` 误伤通用设置的正当分组 `Interaction and shortcuts`（`ui-settings-general` en 词典）→ 已开 **BUG-1237**（P2 · e2e · 已修）。zh 对照文本含「交互与快捷键」；探针 `sc05-settings-leak.ts` 日志 `/tmp/sc05-settings.log`。
- 该入口的 S29「页面可达」前两次因 `openGuide` 时序失败（既有脚本假设问题，见 2026-12-04 Note），第三次通过。
- 真安装结果见 `/tmp/release-install.log`。

## 5. 第三轮（2026-12-25）：BUG-1236 / BUG-1237 已修

用户「开始修发现的所有BUG，把这个事情完全收尾了」：

- **BUG-1236**：`ResearchFinalTitle` / `ResearchEvidenceTitle` + `apply.ts` 给 `RESEARCH_FINAL_TAB_KEY` / `RESEARCH_EVIDENCE_TAB_KEY` 注册 `sidebar.right.pane.tab.title` 响应式 title slot；cheap 守卫 = `browser-plugin.spec.ts` 的 BUG-1236 用例（先红后绿）；浏览器复验 `sc05-title-poll.ts` → 切 en 后 4ms 内 tabs 变 `Report`；切回 zh 4ms 内回「终稿」。
- **BUG-1237**：`checks/lib/harness/settings-leak.ts` 的 `settingsLeakHits` 纯函数（`Shortcuts` 只认独立标签行）；cheap 守卫 = `tests/checks/harness/settings-leak.test.ts`（canonical：读 vendor en 词典 `Interaction and shortcuts`）；`cockpit-locale.entry` 改用该函数；修复后入口 **9/9 PASS**（此前 8/9）。
- 两卡已翻已修、移入 `_backlog/_archived/fixed_bugs/`，guard-ledger / asset-ledger / tests index / README 同 diff 更新。
