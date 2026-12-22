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

## 活跃列表

（2026-12-22 classics 第四轮探索：BUG-945–BUG-995 共 51 张〔P1×32 + P2×19〕；来源 contract 39 / audit 10 / toolchain 2；只报不修，用户 2026-12-22 直派。）

（2026-12-20 第一轮 classics 探索批：BUG-856–BUG-888 共 33 张〔P0×11 + P1×22〕；来源 contract 19 / audit 9 / toolchain 5。已修入库 33 张：856–888；余 0 张活跃，用户 2026-12-20 直派全面修复。）

（2026-12-21 classics 第三轮探索：BUG-910–BUG-944 共 35 张〔P1×16 + P2×19〕；来源 contract 26 / audit 6 / toolchain 3；已修入库 35 张：910–944；余 0 张活跃，用户 2026-12-21 直派全面修复。）

| 编号 | 严重级 | 来源 | 标题 | 状态 |
|---|---|---|---|---|
| [BUG-945](BUG-945-dispose-waiters-not-woken.md) | P1 | contract | dispose() 不唤醒已挂起的 waitForStatusChange 等待者——长轮询一直挂到 waitSeconds 超时 | 排查中 |
| [BUG-946](BUG-946-dispose-leaves-queued-zombies.md) | P1 | contract | dispose() 清空 queue 却把排队的 job 永久留在 queued——不再执行也无人能再推进 | 排查中 |
| [BUG-947](BUG-947-answer-bypasses-queued-cap.md) | P1 | contract | answer() 恢复挂起 job 时绕过 maxQueuedJobs——排队等待队列可被推到任意长 | 排查中 |
| [BUG-948](BUG-948-answer-validation-ignores-question-ids.md) | P1 | contract | answer(answers[]) 不校验子题 id / 覆盖率 / 选项合法性，prompt 却宣称「已按题号回答全部问题」 | 排查中 |
| [BUG-949](BUG-949-report-nextaction-drops-section-evidenceid.md) | P1 | contract | 分页 nextAction 丢掉 section / evidenceId：按提示续读会读错段或直接 MISSING_EVIDENCE_ID | 排查中 |
| [BUG-950](BUG-950-resume-stale-hitl2-pending-stage.md) | P1 | contract | answer() 恢复后 status=running，progress.stage 仍停在 hitl2_pending（直到下一次 onProgress） | 排查中 |
| [BUG-951](BUG-951-idempotency-fingerprint-server-defaults.md) | P2 | audit | 幂等指纹绑定的是补完服务默认值后的请求：defaultHitlMode 改了，同一 payload 的 key 重试被判 IDEMPOTENCY_CONFLICT | 排查中 |
| [BUG-952](BUG-952-verified-projection-disagreement.md) | P2 | contract | 同一个 delivered job：research_list 说 verified=true，research_status/research_report 说 false | 排查中 |
| [BUG-953](BUG-953-abort-overwrites-delivered-terminal.md) | P1 | contract | 晚到 abort 覆盖已落盘的 delivered：waiter 先看到 delivered，最终 record 变 aborted（终态→终态） | 排查中 |
| [BUG-954](BUG-954-wait-misses-disk-stage-transition.md) | P1 | contract | waitForStatusChange 只在持久化字段变化时醒；盘面推导的 stage 变了（review→reader_prep）但 waiter 仍被挂到超时 | 排查中 |
| [BUG-955](BUG-955-hitl-log-delta-dropped-after-live-event.md) | P2 | audit | 只要 onHitlEvent 报过一次，outcome.hitlLogDelta 里剩下的条目就被整包丢弃 | 排查中 |
| [BUG-956](BUG-956-empty-reader-shadows-audit-final.md) | P1 | contract | 0 字节的 final/readable-vN.md 会遮蔽有效的 final/vN.md——默认 report 读回 totalChars=0/content:'' | 排查中 |
| [BUG-957](BUG-957-mcp-markdown-outline-section-fence-escape.md) | P1 | contract | mcp 的 outline/section 读者只用 ``` 手写开关，波浪线/四反引号/缩进/HTML 注释里的假标题会泄漏进大纲或章节 | 排查中 |
| [BUG-958](BUG-958-pagination-splits-surrogate-pairs.md) | P2 | contract | paginateArtifactText 按 UTF-16 code unit 切片——一页以孤立高代理收尾，下一页以孤立低代理开头（UTF-8 化即 U+FFFD） | 排查中 |
| [BUG-959](BUG-959-unreadable-verdict-round-falls-back-stale-root.md) | P1 | contract | 读不动的 review/verdicts-rN.json 被静默跳过并回退旧 verdicts.json——claimsSummary 报 stale supported，canonical 却是 unreadable | 排查中 |
| [BUG-960](BUG-960-partial-unverified-banner-missing-resource-mirror.md) | P1 | contract | partial_unverified 的 UNVERIFIED 大横幅只在 tool 的 report/final 有——resources 的 findings/review 没有；tool 的同样 artifact 却有 | 排查中 |
| [BUG-961](BUG-961-unicode-evidence-names-dropped.md) | P1 | contract | unicode 证据卡文件名被 ASCII evidenceId 正则过滤：canonical 认为是合法卡，MCP 的 evidenceCount/evidence_list 里整张消失且不可读 | 排查中 |
| [BUG-962](BUG-962-hitl-fallback-first-wrong-option.md) | P1 | contract | fallbackToFirst 把语义题的「第一选项」当推荐：计划选了「修订计划」却记 auto_hitl1_plan_approved，FAIL 重研选了「定稿」却发补研 custom | 排查中 |
| [BUG-963](BUG-963-hitl-text-anchor-classifier-auto-answers-clarification.md) | P1 | contract | classifyHitlCard 的文本锚点把普通澄清当 HITL1/HITL2：含 finalize/修订计划/研究类型 的澄清被自动答或 finalize_partial，永不 suspend | 排查中 |
| [BUG-964](BUG-964-empty-recommendation-use-recommended-accepted.md) | P1 | contract | 无选项问题得到 selected:[] 的推荐；interactive_bridge 以 mustAskUser=false 挂起，use_recommended 照收并喂 Lead「(default)」 | 排查中 |
| [BUG-965](BUG-965-recommended-matcher-matches-negated-option.md) | P1 | contract | 「推荐」正则还测 option.description：描述写「不推荐」的那个选项被当成推荐并自动选中 | 排查中 |
| [BUG-966](BUG-966-duplicate-question-ids-bad-answer.md) | P2 | contract | 重复 question id 原样进入 auto answers → 同一 id 回两次 → SDK parseHostAnswer 以 BAD_ANSWER 拒绝（提问工具直接失败） | 排查中 |
| [BUG-967](BUG-967-tracker-health-quadratic-refold.md) | P1 | contract | SdkResearchRunner 每个 health 事件都全量重折事件数组（tracker.health() = evaluateRunHealth(events)）→ O(n²)：8k 事件 7.8s 同步阻塞 | 排查中 |
| [BUG-968](BUG-968-http-bearer-scheme-case-sensitive.md) | P1 | contract | Bearer 认证方案名大小写敏感：RFC 6750/7235 合法的 `bearer <token>` 也得 401 | 排查中 |
| [BUG-969](BUG-969-host-userinfo-passes-validation-500.md) | P2 | contract | Host: evil.example@127.0.0.1 通过 validateHostHeader，随后 toWebRequest 抛错变 500（本该 403） | 排查中 |
| [BUG-970](BUG-970-get-head-bypass-body-limit.md) | P1 | contract | GET/HEAD 走 nodeHandler 前不读 body 也不限长：chunked GET 983,040 字节从未 413（返回 405） | 排查中 |
| [BUG-971](BUG-971-cors-preflight-rejects-allowlisted-origin.md) | P2 | contract | 配了 allowedOrigins 也不能被浏览器用：OPTIONS 预检 401、200 响应无 Access-Control-Allow-Origin | 排查中 |
| [BUG-972](BUG-972-bracketed-ipv6-host-listen-enotfound.md) | P2 | contract | `--host [::1]` 被当成 loopback/宽容放行，但 server.listen 用带方括号的串 → ENOTFOUND [::1] | 排查中 |
| [BUG-973](BUG-973-duplicate-host-header-accepted.md) | P2 | contract | 重复 Host 头（第一个合法、第二个 evil）被接受并返回 200——RFC 9110 要求 400 | 排查中 |
| [BUG-974](BUG-974-bootstrap-stamp-ignores-content-files.md) | P1 | contract | bootstrap 内容戳只哈希 7 个探针文件 + preset/worker patch：改 lib/service.js、content/generic/*、locale 等不会被看见，ensureSdkProfile 早退保留 stale pack | 排查中 |
| [BUG-975](BUG-975-bootstrap-swap-window-nonatomic.md) | P1 | contract | 「原子」目录切换其实是 rename(dest→backup) + rename(stage→dest) 两步：中间 destDir 不存在，并发 ensure 会 ENOENT / ENOTEMPTY | 排查中 |
| [BUG-976](BUG-976-env-scrub-denylist-leaks-secrets.md) | P1 | contract | buildScrubbedChildEnv 是 denylist 而非声明的白名单：DATABASE_URL / SSH_AUTH_SOCK / GOOGLE_APPLICATION_CREDENTIALS / KUBECONFIG 全透传给 SDK worker 子进程 | 排查中 |
| [BUG-977](BUG-977-close-timer-keeps-event-loop-alive.md) | P2 | contract | SdkJsonRpcClient.close() 的 graceMs setTimeout 从不 clear：close 返回后事件循环还被吊 3s（3s→共 6.2s 才 exit） | 排查中 |
| [BUG-978](BUG-978-cli-boolean-equals-flags-ignored.md) | P1 | audit | `--http=true` / `--probe-mock=true` / `--fake-runner=true` 被静默忽略（parseArgs 存成字符串，代码用 === true） | 排查中 |
| [BUG-979](BUG-979-doctor-node-version-gate-out-of-range.md) | P2 | audit | doctor 的 node-version 只看 major≥24：24.0.0 / 24.22.2 / 25.0.0 都 PASS，但 package engines 是 ^24.22.3 \|\| >=26.13.1 | 排查中 |
| [BUG-980](BUG-980-doctor-existence-only-false-green.md) | P1 | audit | doctor 的 required 门只做 existsSync：文本文件当 pack-source、目录当 dsh-bin、目录名 .credentials.yaml 都 PASS/exit 0 | 排查中 |
| [BUG-981](BUG-981-inquire-idempotent-hint-false.md) | P1 | contract | research_inquire 的 annotations.idempotentHint=true，但不带可选 idempotencyKey 时同参调用每次都开新 job | 排查中 |
| [BUG-982](BUG-982-final-artifact-resourceuri-serves-readable.md) | P2 | contract | research_report(artifact='final') 的 resourceUri/resource_link 是 /report，但 /report 模板服务的是 readable——链接读到的不是刚返回的审计终稿 | 排查中 |
| [BUG-983](BUG-983-maxchars-exceeded-by-truncation-note.md) | P2 | contract | schema 说 maxChars 是「单次返回字符上限」，实际 content 还在切片后追加 ~218 字的截断尾注：maxChars=256 → content 474 字 | 排查中 |
| [BUG-984](BUG-984-abort-delivered-job-says-resumed.md) | P2 | contract | 对已 delivered 的 job 调 research_answer(action='abort')：返回 successful + nextAction「Answer accepted and job ... resumed」 | 排查中 |
| [BUG-985](BUG-985-status-error-leaks-host-absolute-path.md) | P1 | contract | bootstrap 失败的 error.message 经 research_status 泄漏宿主绝对路径（README/AGENTS 却承诺默认隐藏本机路径） | 排查中 |
| [BUG-986](BUG-986-deals-firewall-oracle-copy-diverges.md) | P1 | audit | T0 的 deals 写动词防火墙 oracle 是自抄的副本（漏 execute 与紧凑名/前缀规则）——research_execute 会通过 T0，却被真实下游防火墙拦 | 排查中 |
| [BUG-987](BUG-987-mcp-contract-suite-dev-only-no-vendor-trigger.md) | P1 | audit | T1–T3 的 mcp-contract 套件是 dev-only 且 mcp.yml 的 paths 无 vendor/dsh——DSH 升 pin 不会触发唯一真消费者契约；docs/testing 也没点名它 | 排查中 |
| [BUG-988](BUG-988-executive-summary-cjk-heading-regex.md) | P1 | contract | extractExecutiveSummary 的中文结论标题永不命中：SUMMARY_SECTION_RE 末尾的 \b 对 CJK 不成立 → 摘要取到正文前言 | 排查中 |
| [BUG-989](BUG-989-summary-meta-line-cjk-boundary.md) | P1 | contract | 同款 CJK \b：extractExecutiveSummary 的「> 方法：…」中文元信息引用行永不跳过，摘要只剩元信息行 | 排查中 |
| [BUG-990](BUG-990-domain-dts-assertion-conditional-vacuous.md) | P2 | audit | core-decoupling 对 ./domain 的 d.ts 闭包断言包在 if (existsSync) 里：lib 是 gitignored，没有 d.ts 时也照样去绿 | 排查中 |
| [BUG-991](BUG-991-readiness-round-at-lax-validation.md) | P2 | contract | readiness.json 的 round / at 校验过松：round:1e100、2^53 被接受，at:'banana'/'2026-99-99' 被接受并进 MCP readinessDetails | 排查中 |
| [BUG-992](BUG-992-select-preferred-final-diverges-canonical.md) | P2 | audit | selectPreferredFinalFiles 的 >= 规则与 canonical finalTargetOf 相反：有 v2 审计时读到孤儿 readable-v3 而不是拒绝/取 v2 | 排查中 |
| [BUG-993](BUG-993-contributing-version-stale.md) | P2 | audit | 0.4.22 发布后 CONTRIBUTING.md 仍写 “not part of the 0.4.21 release” | 排查中 |
| [BUG-994](BUG-994-n15-absent-readiness-negative-control-vacuous.md) | P1 | toolchain | N15「非 quick_factual 缺失/损坏 readiness 必须 fail-closed」的测试没有非 quick 的 absent 输入：放行所有 absent 后原 T0 24/24 仍绿 | 排查中 |
| [BUG-995](BUG-995-n19-stage-wakeup-assertion-too-loose.md) | P2 | toolchain | N19 的「阶段跃迁即时唤醒」断言只是 dt<2000ms：删掉 liveStage 唤醒条件，原 24 个测试仍绿（任务 120ms 就结束） | 排查中 |

（2026-12-21 classics 第二轮探索：BUG-889–BUG-909 共 21 张〔P1×21〕；来源 contract 15 / audit 3 / toolchain 3。已修入库 21 张：889–909（含 BUG-907 复核证伪——无产品代码变更，补反证守卫）；余 0 张活跃，用户 2026-12-21 直派全面修复。）

（2026-12-16 DSH 0.3.0 升级探索批：`BUG-813/814/822–824/827–829/832–833/847–848/850–855` 共 18 张〔P0×1 + P1×14 + P2×3〕**全部修复归档**。）

（2026-12-13 第七轮探索批：`BUG-789`–`BUG-812` 共 24 张 P0/P1；W1–W13 已收 789–794/796–801/803–812，全部 24 张已归档；待 W14 全量收尾——覆盖 Stored XSS、V4 标题落盘、路径守卫、隔离索引门禁、`fetch-fallback` 外泄、客户端状态机与 `run-gates`/`channel`/仓库门禁。）


（2026-12-13 第六轮探索批：`BUG-773`–`BUG-788` 共 16 张 P0/P1 **全部修复归档**；聚焦 Goal A / Goal B / `guards` / `defaults` / `method-library-tool` / `run-gates` / `_backlog` 代谢与入口契约。）

（2026-12-09 第五轮探索批：`BUG-727`–`BUG-767` 共 41 张；**40 张 P0/P1 全部修复归档**；`BUG-748` P2 证据不足挂起，不计入 P1 目标。）

## 最近归档

逐卡索引见 [`_archived/fixed_bugs/README.md`](../_archived/fixed_bugs/README.md)（归档 pool 表按编号倒序；最近一轮的 21 张为 BUG-889–909）。

## 缺陷通道（卡怎么走到已修）

1. **建卡（排查中）**：frontmatter 必须写 `source`（来源分类六值闭集，见上），并写 `## 抓法` 记怎么抓到；然后写症状、`## 分诊与授权`（严重级 + 表面/边界 + DSH 不变量 + 触及面 + 授权），再写复现、根因**假设**、牵出的失败类。边界 = 能看见该症状的最低真实面（② 行为 / ③ 注册 / ④ 真挂载 / L1 / L2 / 浏览器 / snapshot B/C / L4-lite / 真 run；表 = [方法](../methods/bug-to-fix.md)）；低边界的绿不算修好。根因是假设，直到证据确认（session bundle、git 历史、对照实验、真实入口）；被证伪的假设连撤回记录一起留在卡上——撤回是证据，不是噪声。
2. **修复就绪**：复现状态 + 根因证据 + 类决策（同机制第 N 次 / 类修或实例修 + why）+ 修法 + `## 修复判据` 写就 + 分诊授权。该翻转是入口票（正本 = [入口](../README.md)）**也是修复授权**（用户裁定 2026-10-12）：P1/P2 修理型修复凭卡自授权落地，当轮交付记录即落地凭证；P0 缺陷，或修复触及入口链、门禁与验收合同、文档合同、pack 公共行为或已记录决定（D 号）的，不自授权——卡转 `等人拍板`，修复按用户指示或随 issue RFC 落地。`## 修复判据` 可写明验证搭车的工作（复跑、他卡落地）——搭车依赖写进该段，不用即兴散文。
3. **修复落地**：红证（同边界、exit≠0、红因正确）→ 绿证（同一命令 exit 0）→ 守卫（同边界；纯函数守卫不守 L1/L2），修复已进树；`## 修复判据`、验收证据与审查尚未过——这是 bug 的审查/证据位，不新增 `待审`。卡内 `## 修复落地` 必须有一个 `json fix-evidence` 块（`changes` + `red{command,exit,output?}` + `green{command,exit}` + `guard{path|notMechanizable,trigger}`；`exit` 是 oracle；红证不可重放时 `changes` 须含测试/门禁资产；guard 缺 = 红）；旧卡（opened < 2026-11-15）无块时 grandfather。翻 `修复落地` 即由 `backlog-liveness` 检查；归档时 `changes` 与代码/测试变更同暂存集（`staged-change-pairing`；决定理由 = [红绿证据 Note](../../notes/archived/process/2026-11-14-bug-fix-red-green-evidence.md) 的历史注记 + `_backlog/_archived/settled_issues/2026-11-14-verification-oracle.md`）。
4. **已修**：修复判据满足、证据已记录、审查或跳过已记，且四分离对账（能加载 / 有行为证据 / 能安装 / 已获批准各归其面）——状态行追加结论，`git mv` 进 fixed 池，同次变更。修复后回归 = 引用旧卡的新卡，不重开已修卡。

**批修复。** 多张活跃卡同批修时，先做批聚类（卡 → 症状 → 表面/边界 → 共同根因候选），按根因决定一次修/拆修；共同根因或共享决定 → 一篇批 Note，每卡记 `去向：implemented — 批 Note`，卡与 Note 同变更归档；每卡仍有自己的 `fix-evidence` 与复现例，共享守卫不能替代单卡证据（细则 = [方法 §批模式](../methods/bug-to-fix.md)）。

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
