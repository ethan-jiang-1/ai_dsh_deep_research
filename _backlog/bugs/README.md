# bugs/ · 活跃缺陷卡

> 一文件一张卡：`BUG-<编号>-<slug>.md`（编号十进制不补零，3–5 位；999 之后直接 1000，无三位上限——机检闭集 = `BUG-\d{3,5}`）。修完 `git mv` 到
> [`../_archived/fixed_bugs/`](../_archived/fixed_bugs/README.md)，文件名不变、内容不重写。
> **调查过、修复未确认**的缺陷 `git mv` 到
> [`../_archived/suspended_bugs/`](../_archived/suspended_bugs/README.md)（编号保留——暂停非
> 完成，重启需用户新的优先级决定）。**编号规则唯一权威 = 本页**：日常建/修 BUG **不改也不必读 `_archived/ledger.json`**；热窗非空时新号 = `max(盘上现存卡) + 1`（通用安全下界 = `∪ ../_archived/ledger.json watermark.nextBugIdFloor`，直接运行 `pnpm backlog:gc --next-bug-id` 一步取号）。
> 规矩手册 = [`../README.md`](../README.md)；本区子树指令 = [`../AGENTS.md`](../AGENTS.md)；
> 方法 = [`../methods/bug-to-fix.md`](../methods/bug-to-fix.md)——先判表面/边界，再按状态翻转收证据（DSH 插件 = 多边界组合，低边界绿不算修好）。
> 早期修复程序冷归档索引：`_backlog/_archived/settled_issues/2026-11-21-bug-stack-repair-program.md` · `_backlog/_archived/settled_issues/2026-11-22-observation-truthfulness-program.md` · `_backlog/_archived/settled_issues/2026-11-22-observation-artifact-truth-program.md` · `_backlog/_archived/settled_issues/2026-11-23-observation-residuals-program.md` · `_backlog/_archived/settled_issues/2026-11-23-observation-substance-program.md`。

## 来源分类

每张卡的 frontmatter `source` 是来源的机器可读正本；`## 抓法` 写具体怎么抓到。每张卡只记一个主要来源，同一缺陷如由多个手段复现，在「抓法」里补充。

| `source` | 来源 | 定义 |
|---|---|---|
| runtime | 运行态报障 | 用户或运行中的页面/服务直接报告、或在真实使用状态中暴露 |
| e2e | 端到端测试 | 隔离 harness + 真实浏览器/探针/CDP，在真实页面状态上操作并观察 |
| contract | 合同定向探索 | 先读合同/源码，再针对边界输入直接调用引擎、工具或 route resource 的临时脚本 |
| audit | 验收/流程审计 | 对照已归档卡的验收标准、现行文档和生成物，发现声明与实现不一致 |
| toolchain | 工具链自测 | 对 harness、build-dist、打包等开发工具做隔离自测 |
| gate | 既有门禁 | 被现有 `pnpm test`/`verify`/`gate-negative`/probe 当场拦住 |

2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888，33 张，建卡原貌）：contract 19 · audit 9 · toolchain 5 · runtime / e2e / gate 0。

2026-12-21 第三轮 classics 探索批（BUG-910–BUG-944，35 张，建卡原貌）：contract 26 · audit 6 · toolchain 3 · runtime / e2e / gate 0。

2026-12-22 第四轮 classics 探索批（BUG-945–BUG-995，51 张，建卡原貌）：contract 39 · audit 10 · toolchain 2 · runtime / e2e / gate 0。

2026-12-22 第五轮 classics 探索批（post-MCP-V2，BUG-996–BUG-1078，83 张，建卡原貌）：contract 67 · audit 15 · toolchain 1 · runtime / e2e / gate 0。

2026-12-23 第六轮 classics 探索批（RE-51 × RE-31 全仓深扫 + 第五轮修复复审，BUG-1079–BUG-1134，56 张，建卡原貌）：contract 49 · toolchain 7 · audit 0 · runtime / e2e / gate 0。

2026-12-23 第七轮 classics 探索批（RE-51 × RE-31 全仓六轨深扫 + 动态复现，BUG-1135–BUG-1196，62 张，建卡原貌）：contract 36 · gate 12 · toolchain 10 · audit 4 · runtime / e2e 0。

2026-12-25 第八轮 classics 探索批（后第七轮质量加固面低信心边界，BUG-1197–BUG-1234，38 张，建卡原貌）：contract 13 · gate 12 · audit 10 · runtime 2 · toolchain 1 · e2e 0。

2026-12-27 Story Charter 第二轮（story-e2e-round2）探索批（用户 2026-12-27 直派「刚提交的界面调整 + 多样端到端测试 + 至少 20 个 P0/P1 bug」；只报不修）— 共 29 张（P0×1 · P1×19 · P2×9），活跃。

## 活跃列表

（2026-12-27 Story Charter 第二轮（story-e2e-round2）探索批：用户 2026-12-27 直派「刚提交的界面调整 + 多样端到端测试 + 至少 20 个 P0/P1 bug」，只报不修；共 29 张：P0×1 · P1×19 · P2×9。）

| 编号 | 严重级 | 来源 | 标题 | 状态 |
|---|---|---|---|---|
| [BUG-1238](BUG-1238-final-deleted-version-dead-end.md) | P1 | e2e | 终稿页签删除当前选中版本后陷入失败态：重试永远失败、版本切换器消失，无法回到其它可用版本 | 排查中 |
| [BUG-1239](BUG-1239-present-guard-readiness-v2-no-epoch-exemption.md) | P1 | contract | present 守卫对历史 v2 PASS 无断代豁免：pre-contract 的 bundle 被拒，与门 A / hitl-answer 的 PRE-CONTRACT 口径冲突 | 排查中 |
| [BUG-1240](BUG-1240-ask-guard-cwd-drt-basename-false-block.md) | P1 | contract | HITL2 守卫把基名为 drt_* 的普通工作区根当 bundle：drt_projects 下所有 HITL2 被误挡 | 排查中 |
| [BUG-1241](BUG-1241-ask-guard-symlink-bundle-skipped.md) | P1 | contract | HITL2 守卫的 listDrtBundlesSync 过滤掉符号链接 bundle：写绑定丢失 → 查错 bundle 或直接漏审放行 | 排查中 |
| [BUG-1242](BUG-1242-extract-slug-ancestor-drt-segment.md) | P1 | contract | extractSlugFromToolArgs 取祖先 drt_* 段当 slug：绝对路径写永远绑定错地方，多 bundle 下 HITL2 永远 ambiguous | 排查中 |
| [BUG-1243](BUG-1243-ask-guard-fork-inherited-write-binding.md) | P1 | contract | fork/rewind 继承前缀未过滤：父会话的最后一次写被当成本会话写绑定 → HITL2 查错 bundle | 排查中 |
| [BUG-1244](BUG-1244-ask-guard-empty-review-counts-as-reviewed.md) | P1 | contract | HITL2 守卫的 review 工件只查 existsSync：0 字节 review.md 或 {} readiness.json 也算「已审查」 | 排查中 |
| [BUG-1245](BUG-1245-ask-guard-quick-factual-ambiguous-unreachable.md) | P2 | contract | HITL2 守卫多 bundle fail-closed 抢在 quick_factual 豁免之前：fail-closed 场景下豁免不可达，与注释 «显式不拦截» 矛盾 | 排查中 |
| [BUG-1246](BUG-1246-readiness-target-any-cwd-review-readiness.md) | P2 | contract | isReadinessDeclarationTarget 兜底过宽：任何 cwd 下的 review/readiness.json（非 bundle 也）都被判为「禁裸写」 | 排查中 |
| [BUG-1247](BUG-1247-ask-guard-rejected-write-becomes-binding.md) | P1 | contract | HITL2 写绑定取「最后一条 tool/call」而不看是否被拒/失败：一次被守卫拒掉的写会改掉绑定 | 排查中 |
| [BUG-1248](BUG-1248-freeze-delivery-gate-c-weaker-than-reader-gate.md) | P1 | contract | bundle_freeze_delivery 的「门 C」只跑 validateReadableDocument：可成功冻结 readerGate 必 RED 的读者版（坏链接 / brief evidenceRef 缺失） | 排查中 |
| [BUG-1249](BUG-1249-freeze-delivery-mangles-non-utf8-final.md) | P1 | contract | bundle_freeze_delivery 对非 UTF-8 的 final.md：哈希按原始字节、写出用 toString(utf8) 重编码 → 冻结副本与哈希不一致，present 必红 | 排查中 |
| [BUG-1250](BUG-1250-record-verdicts-cross-round-child-reuse.md) | P1 | contract | review_record_verdicts 允许跨轮复用同一 Critic child 会话：写出不可覆写的 verdicts-r2.json，audit 立即 not-verbatim（轮次坏掉无法修） | 排查中 |
| [BUG-1251](BUG-1251-record-verdicts-duplicate-claim-double-counts.md) | P1 | contract | review_record_verdicts 接受同一 claim_id 跨批重复（同值）：total / counts 翻倍，且校验全绿 | 排查中 |
| [BUG-1252](BUG-1252-record-verdicts-empty-batch-accepted.md) | P2 | contract | review_record_verdicts 接受空裁决批次（raw="[]"）：total=0 也成功落盘，与 «每批至少一条裁决» 的参数描述矛盾 | 排查中 |
| [BUG-1253](BUG-1253-record-verdicts-miss-rechecked-urls-rule.md) | P1 | contract | review_record_verdicts 的成功自检漏掉 audit 的 rechecked_urls 规则：带 URL 的 supported 裁决无 rechecked_urls → 工具成功、audit 立即红 | 排查中 |
| [BUG-1254](BUG-1254-review-submit-readiness-no-terminal-verdict.md) | P2 | contract | review_submit_readiness 允许 review.md 完全没有终局判定行，也照样写 PASS 声明（「声明为准」把散文核对架空） | 排查中 |
| [BUG-1255](BUG-1255-freeze-canonical-pointer-not-first-paragraph.md) | P1 | contract | bundle_freeze_delivery 的 canonical 指针替换不锚「首段」且只替第一处：可留下真正首段的 final.md 指针而门 C 仍 PASS | 排查中 |
| [BUG-1256](BUG-1256-freeze-delivery-three-writes-not-atomic.md) | P1 | contract | bundle_freeze_delivery 的「原子冻结」是三次独立 writeWorkspaceFileAtomic，无事务：中途失败留半成品且挡住重试（版本自动取号仍为 1） | 排查中 |
| [BUG-1257](BUG-1257-record-verdicts-missing-lead-boundslugs-check.md) | P1 | contract | review_record_verdicts 没验 parent Lead 的 boundSlugs 含本 bundle：写出的 verdicts 被 audit 的 session-owner 判红（跨 bundle Critic 可重放） | 排查中 |
| [BUG-1258](BUG-1258-print-nonfinal-pages-blank.md) | P2 | e2e | print 规则全局生效：非终稿页面（空白首屏 / 普通对话）C·P 打印为 0 字空白页 + body 横向溢出 | 排查中 |
| [BUG-1259](BUG-1259-final-print-tabbody-dead-selector.md) | P2 | audit | 终稿 print CSS 里 `[data-sidebar-right-panel] .tabBody` 是 CSS Modules 哈希类名（实际 FIQYxa_tabBody）：死选择器 | 排查中 |
| [BUG-1260](BUG-1260-final-inspect-token-not-bumped-on-version-switch.md) | P2 | audit | 终稿状态机重构丢了 inspectTokenRef 的每次 load 自增：版本切换时在途证据预览可迟到落到新版「检查器」 | 排查中 |
| [BUG-1261](BUG-1261-exploratory-page-type-missing-screenshot.md) | P2 | toolchain | withExploratorySession 的 ExploratoryPage 类型面缺 screenshot/emulateMedia/reload：所有探索脚本被迫 `as any` | 排查中 |
| [BUG-1262](BUG-1262-pnpm-dsh-silent-noop-import-meta-main.md) | P0 | runtime | `pnpm dsh` 被改成动态 import 后静默空跑：退出 0 无任何输出（vendor bin 只在 import.meta.main 下跑 runCli） | 排查中 |
| [BUG-1263](BUG-1263-mcp-readiness-binding-checks-frozen-final-not-draft.md) | P1 | contract | MCP 的 v3 readiness 哈希校验对象接错：签的是 final.md，MCP 却校验最新 final/vN.md → rerun（v2）时假 conflict | 排查中 |
| [BUG-1264](BUG-1264-client-readiness-does-not-verify-v3-binding.md) | P1 | contract | 驾驶舱不核 v3 哈希：Critic PASS 后 final.md 改 1 字节，客户端仍显示 reviewVerdict=pass（guards/MCP 已经 conflict） | 排查中 |
| [BUG-1265](BUG-1265-dsh-dev-home-relative-base-mismatch.md) | P2 | toolchain | DSH_DEV_HOME 相对路径的解析基准不一致：env.sh 按 shell cwd，run-dsh 的 resolveDshHome 按 repoRoot（且不传 cwd）→ 两个 home | 排查中 |
| [BUG-1266](BUG-1266-unified-zstd-decoder-32mb-cap-breaks-large-sessions.md) | P1 | audit | 统一 zstd 解码后 checks 读取面多出 8MiB/帧、32MiB/累计上限：合法的大会话 JSONL.zstd 现在整份 unreadable | 排查中 |

## 最近归档

逐卡索引见 [`_archived/fixed_bugs/README.md`](../_archived/fixed_bugs/README.md)（归档 pool 表按编号倒序；已修卡与冷史在归档层）。

## 缺陷通道（卡怎么走到已修）

1. **建卡（排查中）**：frontmatter 必须写 `source`（来源分类六值闭集，见上），并写 `## 抓法` 记怎么抓到；然后写症状、`## 分诊与授权`（严重级 + 表面/边界 + DSH 不变量 + 触及面 + 授权），再写复现、根因**假设**、牵出的失败类。边界 = 能看见该症状的最低真实面（② 行为 / ③ 注册 / ④ 真挂载 / L1 / L2 / 浏览器 / snapshot B/C / L4-lite / 真 run；表 = [方法](../methods/bug-to-fix.md)）；低边界的绿不算修好。根因是假设，直到证据确认（session bundle、git 历史、对照实验、真实入口）；被证伪的假设连撤回记录一起留在卡上——撤回是证据，不是噪声。
2. **修复就绪**：复现状态 + 根因证据 + 类决策（同机制第 N 次 / 类修或实例修 + why）+ 修法 + `## 修复判据` 写就 + 分诊授权。该翻转是入口票（正本 = [入口](../README.md)）**也是修复授权**（用户裁定 2026-10-12）：P1/P2 修理型修复凭卡自授权落地，当轮交付记录即落地凭证；P0 缺陷，或修复触及入口链、门禁与验收合同、文档合同、pack 公共行为或已记录决定（D 号）的，不自授权——卡转 `等人拍板`，修复按用户指示或随 issue RFC 落地。`## 修复判据` 可写明验证搭车的工作（复跑、他卡落地）——搭车依赖写进该段，不用即兴散文。
3. **修复落地**：红证（同边界、exit≠0、红因正确）→ 绿证（同一命令 exit 0）→ 守卫（同边界；纯函数守卫不守 L1/L2），修复已进树；`## 修复判据`、验收证据与审查尚未过——这是 bug 的审查/证据位，不新增 `待审`。卡内 `## 修复落地` 必须有一个 `json fix-evidence` 块（`changes` + `red{command,exit,output?}` + `green{command,exit}` + `guard{path|notMechanizable,trigger}`；`exit` 是 oracle；红证不可重放时 `changes` 须含测试/门禁资产；guard 缺 = 红）；旧卡（opened < 2026-11-15）无块时 grandfather。翻 `修复落地` 即由 `backlog-liveness` 检查；归档时 `changes` 与代码/测试变更同暂存集（`staged-change-pairing`；决定理由 = [红绿证据 Note](../../notes/archived/process/2026-11-14-bug-fix-red-green-evidence.md) 的历史注记 + `_backlog/_archived/settled_issues/2026-11-14-verification-oracle.md`）。
4. **已修**：修复判据满足、证据已记录、审查或跳过已记，且四分离对账（能加载 / 有行为证据 / 能安装 / 已获批准各归其面）——状态行追加结论，`git mv` 进 fixed 池，同次变更。修复后回归 = 引用旧卡的新卡，不重开已修卡。

**批修复是默认。** 修前先扫活跃缺陷池，做批聚类（卡 → 症状 → 表面/边界 → 机制 → 共同根因候选）；按机制归并，让一个 change 尽量承担同机制一组，按根因决定一次修/拆修。只有产出类级规则/守卫且它是本批交付物时才写一篇批 Note（每卡记 `去向：implemented — 批 Note`），否则 `none`、卡本身即批索引；每卡仍有自己的 `fix-evidence` 与复现例，共享守卫不能替代单卡证据。卡与 Note 同变更归档（细则 = [方法 §2](../methods/bug-to-fix.md)）。

## 状态生命周期

frontmatter `status` 是当前阶段的唯一家；状态行 `状态：` 记号镜像它并拥有历史。沉默不翻转；每次翻转带守卫与记录；退出值（已修/待修）只在归档的同次变更里翻转；已修永不重开（回归 = 引用旧卡的新卡）。法则正本 = [入口](../README.md)。

| 从 | 守卫 | 到 | 谁 |
|---|---|---|---|
| （建卡） | 分流后——决定不当场修才建档 | 排查中 | agent |
| 排查中 | 复现状态 + 根因证据 + 类决策 + 修法 + `## 修复判据` + 分诊授权；P1/P2 修理型 | 修复就绪 | agent |
| 排查中 | 同上就绪，但 P0 或修复触及入口链/门禁与验收合同/文档合同/pack 公共行为/已记录决定 | 等人拍板 | agent |
| 修复就绪 | 红证（同边界，exit≠0）+ 绿证（同一命令，exit 0）+ 守卫；修复进树 | 修复落地 | agent |
| 修复落地 | 修复判据满足、证据已记录、审查或跳过已记 + 四分离 + 去向 | 已修（同次变更归档） | agent |
| 排查中/修复就绪/修复落地 | 下一步是用户选择 | 等人拍板 | agent |
| 等人拍板 | 用户的明确答复 | 等答前状态，或退出 | 仅用户 |
| 修复就绪/修复落地 | 根因或修法被证伪（验收失败/新证据）——撤回记录留卡 | 排查中（回退） | agent |
| 任意活跃值 | 用户叫停、无判断 | 待修（归档） | 仅用户 |
| 待修 | 用户明确的复活决定 | 排查中 | 仅用户 |
| 已修 | 永不重开——回归 = 引用旧卡的新卡 | — | — |

## frontmatter

文件以 `---` 开头，字段按下面顺序，`status` 在首位、`source` 在 `opened` 之后：

```yaml
---
status: 排查中
severity: P1
opened: YYYY-MM-DD
source: contract
---
```

| 字段 | 值 |
|---|---|
| `status` | `排查中`（根因待证）· `修复就绪`（入口票 + P1/P2 授权）· `修复落地`（修复进树，判据/证据/审查未过）· `等人拍板`（下一步是用户选择） |
| `severity` | `P0`（阻断）/ `P1`（重要）/ `P2`（次要）——分诊标签**也是通道边界**：P0 永不自授权 |
| `opened` | 发现日 `YYYY-MM-DD`，与正文一致 |
| `source` | 来源：`runtime` / `e2e` / `contract` / `audit` / `toolchain` / `gate`（定义见 [`## 来源分类`](#来源分类)）——与 `## 抓法` 配套，只记一个主要来源 |

离开本目录只改 `status`：修好 → `已修`（fixed 池）；查清未修 → `待修`（suspended 池）。`severity` 与 `opened` 不动；正文长说明不复制进 frontmatter。`修复就绪/修复落地` 的 `## 修复判据` 必须非空（`pnpm verify` 检查）；初始 frontmatter 模板 = 本页 `## 卡片模板`。

## 卡片模板

````markdown
---
status: 排查中
severity: P1
opened: YYYY-MM-DD
source: contract
---

# BUG-<编号>：<一句话标题>

> 严重级别：<P0｜P1｜P2>｜发现：YYYY-MM-DD｜状态：排查中

## 抓法
怎么抓到的（命令 / 脚本 / 读法 / 触发状态）；对应 frontmatter `source` 的来源分类。

## 症状
观察到什么错误行为（现场、报错、复现路径）。

## 分诊与授权
- 严重级：<P0｜P1｜P2> — <为什么是这个级别；P0 = 阻断主路径/发布>
- 表面 / 边界：<pack lib｜client｜host plugin｜preset｜content｜startup｜install｜run｜vendor seam> / <② 行为｜③ 注册｜④ 真挂载｜L1｜L2｜浏览器｜snapshot B/C｜L4-lite｜真 run>
- DSH 不变量：<fail-loud｜model-visible ⟺ logged｜registrations are effects｜plugins not loop changes｜host read-only｜不适用>
- 触及面：<none｜入口链｜门禁与验收合同｜文档合同｜pack 公共行为｜D 号> — <证据>
- 授权：<自授权（P1/P2 修理型修复）｜等人拍板（用户 YYYY-MM-DD 放行）>
- 批：<none｜cluster id — 同批卡：<links>；批 Note：<link>>

## 复现
复现状态：<稳定 — 命令｜间歇 — 证据包 + 读法｜未复现 — 读法协议 + 为什么仍可修>
边界：<同一表面/边界> — <命令或捕获>
最小复现步骤 / 命令 / 输入。

## 根因（假设 → 已证）
机制层原因——越到契约/结构层越好，避免只描述表象；证据确认前是假设，证伪的假设连撤回记录留在卡上。
根因证据：<command / contrast / trace> — <证明了什么>
DSH 不变量：<上面的不变量在机制里怎么被违反；不适用则写「不适用」>

## 牵出的失败类
- 同机制第 <N> 次｜处置：<类修 — <card link>｜实例修 — <why>>
这个 bug 是哪类失败的探针，是否值得横切排查（契约探针纪律的落点）。

## 修法
选定的修法与所属层（pack 源 / 生成物 / 安装形态 / vendor seam）；为什么不是其他方案；拆 follow-up 的话链接。

## 修复判据
做成什么样算修好：报告例 + 邻接变体（类修时至少一个；实例修时写明为什么不需要）+ 负控/互补态；只写报告里的那一个字符串 = 回归，不是类判据。可写明验证搭车的工作；翻到修复就绪前写就且非空（门禁检查）。产品可接受性与业务验收归用户；严重级分诊、根因与修复证据归 agent（P0/触面例外由用户拍板）。

## 修复关联
落地方式（修复 commit / 拆窄 follow-up / 搁置池行 / 上游 seam）；同批修复时链接批 Note；修完归档时补。若修复承载持久决定理由，按 [结论去向](../methods/issue-to-note.md) 记 `去向`；机械或局部修复记 `none`。

## 修复落地（YYYY-MM-DD）

```json fix-evidence
{
  "changes": ["<仓内文件路径>", "<对应测试/门禁资产，如 tests/…>"],
  "red": { "command": "<同一判据命令：pnpm exec vitest run … / pnpm verify / gates.e2e，或 L1/L2/浏览器/模型真入口（changes 须含测试/门禁资产）>", "exit": 1, "output": "not ok …" },
  "green": { "command": "<同一命令>", "exit": 0 },
  "guard": { "path": "<tests/… 或 checks/smoke/… 下的永久守卫>" }
}
```

红证先在旧实现/注入回归上跑出 `exit≠0`；绿证 = 同一命令 `exit 0`；`guard` 必须与缺陷同边界（纯函数守卫不守 L1/L2）。散文只作人读副本（可选）；`exit` 是 oracle，不从 output 里找“失败/通过”子串；红证不可重放时
`changes` 必须含测试/门禁资产。`guard` 必填：永久守卫路径，或 `{ "notMechanizable": "…", "trigger": "…" }`（缺 = 红）。
````

**状态行追写法**（状态行镜像 frontmatter；位置只表达粗段：活跃区/归档池）：卡在本目录时 `状态：` 记号镜像 frontmatter（`pnpm verify` 互查），随翻转更新；判断、去向与审查**追加**在记号之后，既有记录不删除——翻到 `已修` 时形如 `状态：已修 — <结论，去向：implemented — Note / none — 机械修复，审查：agent/跳过 — 理由>（YYYY-MM-DD）`；进暂停池**不加任何判断**（没有判断落地）。

**边界**：当场修掉的缺陷不建档（轮次 Note 照旧）；建档 = 发现时决定不当场修。把每个 bug 当**契约探针**——一个具体缺陷往往牵出一类失败，顺藤摸瓜值得横切排查。
（历史归档样例参见 [fixed_bugs 索引](../_archived/fixed_bugs/README.md) 与 `_backlog/_archived/ledger.json`。）
