---
topic: Story Charter 第二轮执行记录 — 实跑、发现、分诊与未跑边界
intent: 记录本轮 10 条 charter 的实跑结果、29 张 BUG 卡、证据与未跑边界
---

# Story Charter 第二轮 — 执行记录

> 锚点 HEAD `ab642d06`（2026-12-27，工作树干净）。基线：`node checks/verify/verify.ts` 全绿（exit 0）；
> `vitest run --project spec --project checks --project vendor --project mcp` = 415 files / 3610 tests passed；
> `client-load.entry.ts --seed tests/fixtures/client-load-home` → ALL PASS（含新 print oracle `panel=1280/1280`）。
> 载体 `withExploratorySession`（真 DSH Web + 真 Chromium，keyless）＋纯判据核直调。
> 脚本 = `runtime/story-e2e-round2/*.ts`（gitignored），日志 `/tmp/story2-*.log`。

## 结果总表

| Charter | 结果 | 证据 |
|---|---|---|
| SC-R2-01 终稿版本发现 / 切换 | 已跑 → **BUG-1238**；版本切换正路绿 | probe-02：新增 v2 → 30s 轮询出 `[1,2]`；点 v2 → `审计版 · v2` + V2-MARKER + `v2 · 已补查更新` |
| SC-R2-02 空/失败 → 重试 | 已跑 → **BUG-1238**；空→失败→修复→重试 绿 | probe-04：置空 v2 → stale 条 → 重新读取 → `终稿为空` 失败态；修复 → 重试 → `审计版 · v2` |
| SC-R2-03 专注阅读三栏 / Esc / scroll | 部分（probe-03 进了 studio 并打印；Esc 恢复未重验） | probe-03：layout=studio；此前轮与 client-load 已覆盖 |
| SC-R2-04 print 神谕 | 已跑 → 终稿 print 绿；非终稿 print → **BUG-1258**；死选择器 → **BUG-1259** | probe-03：1440/1024/768 + studio + `:has` 命中仅 centerCol；probe-06：blank/unbound `textLen:0`、bodyScroll 2088 |
| SC-R2-05 HITL2 多 bundle 守卫 | 已跑（判据核）→ **BUG-1240…1247** | probe-09 / probe-10 直调 `validateAskUserGuard`（见下） |
| SC-R2-06 Lead 窄工具 | **未跑（主测者）**：子代理用 `executeModelToolFixture` 实测，本轮未复跑 → **BUG-1248…1257** | audit-research-tools 报告；源码行已核 |
| SC-R2-07 en 可读性 | 部分：en 下 toolbar / tabs / 版本按钮绿；**失败态 en 未验** | probe-05b：`Read Audit Claim … Read/Report`；`Set locale` 需 allowMutableLocale（probe-05 首次失败） |
| SC-R2-08 reload 恢复 | 已跑绿 | probe-05b：reload +2s 后终稿页签回来（+0.5s 时显示「选择工作区」是正常恢复窗口） |
| SC-R2-09 证据地址边界 | 未跑 | — |
| SC-R2-10 reducer 属性探索 | 未跑（只读既有 `final-bundle-state.spec` + PBT 文件） | — |

## 实跑细节（关键观察）

### probe-02 / 04（版本切换、失败、删除已选版本）
- 初始 `审计版 · v1`，无版本切换器；写 `final/v2.md` 后 ≤30s 自动出 `[v1,v2]`，默认仍 v1（不偷偷最新）。
- 点 v2 → 正文含 V2-MARKER、`v2 · 已补查更新`；点 v1 → 回 v1。
- 空 v2 → stale 条「final/ 有更新：final/v2.md —— 重试载入最新 [重新读取]」→ 点 → 失败态（`终稿为空——正文文件没有内容。`）→ 修复后「重试」→ 回 v2。**旧正文确实被清空**（BUG-387 无回归）。
- **删除当前选中 v2** → 失败态只有「重试 / 返回对话」，`hasToolbar=false`、`buttons=[]`；重试仍在 selectedVersion=2 的 plan → 永远失败。**BUG-1238**。

### probe-03 / 06（print）
- 终稿 1440/1024/768：center `.FGIY2q_centerCol` 被 `:has(+ [data-rightbar-col])` 隐掉；frame 变 block；
  panel 占满（1440→1440）；`body.scrollWidth == vw`；toolbar 隐；正文可读；studio print 一样。
- `:has(> [data-rightbar-col])` 只命中 frame；`:has(+ ...)` 只命中 centerCol（活 DOM 上确认）。
- 但 `tabBodyLike` 的 class 是 `FIQYxa_tabBody` → `[data-sidebar-right-panel] .tabBody` 是死选择器（**BUG-1259**）。
- **非终稿页面**（blank 首屏 / 未绑定 Scout 会话）print：`textLen:0`、center+sidebar 隐、body.scrollWidth 2088（**BUG-1258**，存量）。
- 未验：TOC 打开时 print；1024 以下更窄；右栏折叠。划为未跑。

### probe-05b / 07（reload、hidden→visible）
- reload：+0.5s 是「选择工作区」恢复窗口（不是 bug）；+2s 终稿页签与工具栏回来；en 切换后 tabs → `Report/Read/Audit/Claim`。
- hidden→visible：点「过程 →」切到研究状态（final tab hidden）→ 写 v1.md → 用 evaluate 点「终稿」tab → 回来自动显示新 marker（BUG-607 无回归）；
  快切两次仍正确。
- 注：`getByRole('tab', {name:/^终稿$/})` 在状态页签激活时 isVisible 可能 false（accessible name 带关闭钮）——
  用 `page.evaluate` 按 innerText 点击才对。写成「假红」的话会浪费一轮。

### probe-09 / 10（HITL2 多 bundle 守卫，判据核）
- 多 bundle + 无绑定 + standard → ambiguous 拒；带 `sessionBundleSlug` 可唯一定位。
- cwd 名为 `drt_projects` → 被当 bundle → 误挡（**BUG-1240**）。
- symlink bundle 被 `listDrtBundlesSync` 剔除 → 查错别的 bundle / 漏查放行（**BUG-1241**）。
- 祖先 `drt_` 段被当 slug（`/Users/alice/drt_projects/drt_demo/topics.md` → `projects`）（**BUG-1242**）。
- 空 review.md 也算「有 review 工件」→ 放行（**BUG-1244**）；quick_factual 在 ambiguous 分支不可达（**BUG-1245**）。
- `isReadinessDeclarationTarget('review/readiness.json','/ws','/ws') === true`（**BUG-1246**）。
- 任务提示里「先写目标 bundle」并不能保证可信（被拒写也算绑定；**BUG-1247**）。

## 分诊：本轮共 29 张新卡（1 P0 / 19 P1 / 9 P2）

- **P0**：BUG-1262 `pnpm dsh` 静默空跑（动态 import 的 vendor bin 不再 `import.meta.main`，exit 0 无输出）。
- **P1（19）**：1238 终稿选中版本被删死胡同 · 1239 present 对旧 v2 PASS 无断代豁免 · 1240 cwd 基名 drt_* 误当 bundle ·
  1241 symlink bundle 被过滤漏审 · 1242 祖先 drt_ 抢 slug · 1243 fork 继承前缀当写绑定 · 1244 空 review.md 算已审 ·
  1248 freeze 的「门 C」弱于 readerGate · 1249 非 UTF-8 final 被重编码 · 1250 record verdicts 跨轮复用 child ·
  1251 重复 claim counts 翻倍 · 1253 漏 rechecked_urls 规则 · 1255 canonical 指针首段 · 1256 freeze 非原子 · 1257 缺 Lead boundSlugs 核 ·
  1263 MCP v3 绑定校验对象接错 · 1264 驾驶舱不验 v3 哈希 · 1266 zstd 32MiB 上限 · 1247 被拒写也算绑定。
- **P2（9）**：1245 1246 1252 1254 1258 1259 1261 1265 1260。
- 卡都在 `_backlog/_archived/fixed_bugs/BUG-1238…1266`，`status: 排查中`，`授权：等人拍板（本轮只报 bug，暂不修复）`。
- **未重开的旧卡**：无；本轮无「发现即修」——只报。

## 未跑 / 没证到（不写「没有 bug」）

- SC-R2-03 的 Esc/scroll 恢复、1010px studio 阈值：本轮只进了 studio（probe-03），未重放 Esc。
- SC-R2-06 的 Lead 窄工具：只走子代理的 `executeModelToolFixture` 复现（已把行号核对）+ 源码读法，主测者没亲自跑。
- SC-R2-07 的失败态 en 文案；SC-R2-09 的证据地址；SC-R2-10 reducer fuzz。
- print 的 TOC 打开 / rightbar 折叠 / 更窄视口；`data-rightbar-col` 多 pane 情形（vendor 目前只 1 个）。
- 真模型 L4 未跑（不属本轮，不调真模型）。
- HITL2 真实 AgentLoop 路径：只判据核（`validateAskUserGuard` 直调），未真会话发起。

## 复盘（下一轮要改的）

1. **先看探针的 type 面**：`ExploratoryPage` 缺 screenshot/emulateMedia → 每个脚本 `as any`（BUG-1261）。
2. **别把 30s 轮询当墙钟**：每个改盘场景要等 ≤31s；一轮下来近半时间在等。投资见 [tooling-investment](2026-12-27-tooling-investment.md) ②。
3. **getByRole 对 dockkit tab 的可访问名**：含关闭钮文字 → 用 `page.evaluate` 按 innerText 点，别用 `isVisible()` 假红。
4. **`setLocale` 需要 `allowMutableLocale:true`**（否则 settings/update 被 overlay 拒）。
5. **reload 恢复有 0.5–2s 的「选择工作区」窗口**：+0.5s 看到不算 bug，等 ≥2s 再看（上轮教训）。

## 预防候选（prevention candidates，E6 毕业）

1. **同一判据多消费者漂移（cluster A）** — 1239（node-gate/hitl-answer 有断代、guard 没有）、1248（validateReadableDocument
   ≠ readerGate）、1250 / 1251 / 1253 / 1257（review_record_verdicts 自检 ≠ auditClaimVerdicts）、1263（mcp 用 final/vN
   的 sha 对 final.md 的 v3 签名）。**验收**：各消费者落盘前调用同一个纯核（audit / readerGate / verifyReadinessFinalBinding），
   新门禁「每个 verdicts 产出旁路必须过 auditClaimVerdicts 同源核」或等价消费者矩阵。
2. **bundle 识别 / 会话绑定边界（cluster B）** — 1240（cwd basename 即 bundle）· 1241（listDrtBundles 过滤 symlink）·
   1242（祖先 drt_ 段抢 slug）· 1243（fork 继承前缀）· 1247（被拒写也算绑定）。**验收**：唯一 `resolveAskGuardBundle`
   走 `resolveBundleTarget` + `ownSessionEventsOf`；一条矩阵覆盖 symlink / 祖先 drt_ / seeded / 被拒写。
3. **在场 ≠ 内容（cluster C）** — 1244（0 字节 review.md 算「已审」）。**验收**：HITL2 与 present 用同一
   `readinessOfSources` 判据（非空 + 可解析 PASS / 合法 FAIL 升级）。
4. **开发入口被二次封装后失去 main（独立）** — 1262。**验收**：`pnpm dsh --version` 的 smoke 断言（entry 退出码 + 输出）
   上 L0/CI，阻止「动态 import 的 CLI 变空跑」。

> 按用户本轮口径「只报不修」：未落新守卫（守卫在修复轮按卡执行）；此处只记候选与验收。
