# _fixed_bugs/ · 已修复缺陷卡

> 归档层宪章与容错速查 = [`../AGENTS.md`](../AGENTS.md)；冷史（已出树编号区间与永久守卫）见 [冷归档账本](../ledger.json)，按需还原正文：`pnpm backlog:history <BUG-NNN>`。
> 从 [`../../bugs/`](../../bugs/README.md) `git mv` 迁入；文件名不变、内容不重写。
> 编号规则唯一权威 = [../../bugs/README](../../bugs/README.md)（新号 = `max(活跃 bugs/ ∪ fixed/suspended 热窗 ∪ ../ledger.json watermark.nextBugIdFloor) + 1`，运行 `pnpm backlog:gc --next-bug-id`）；本表维护工作树热窗内已修卡，历史守卫路径由 `ledger.permanentGuards` 持续护卫。

| Bug | 标题 | 修复 commit | 日期 |
|---|---|---|---|
| [BUG-995](BUG-995-n19-stage-wakeup-assertion-too-loose.md) | N19 的「阶段跃迁即时唤醒」断言只是 dt<2000ms：删掉 liveStage 唤醒条件，原 24 个测试仍绿（任务 120ms 就结束） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-994](BUG-994-n15-absent-readiness-negative-control-vacuous.md) | N15「非 quick_factual 缺失/损坏 readiness 必须 fail-closed」的测试没有非 quick 的 absent 输入：放行所有 absent 后原 T0 24/24 仍绿 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-993](BUG-993-contributing-version-stale.md) | 0.4.22 发布后 CONTRIBUTING.md 仍写 “not part of the 0.4.21 release” | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-992](BUG-992-select-preferred-final-diverges-canonical.md) | selectPreferredFinalFiles 的 >= 规则与 canonical finalTargetOf 相反：有 v2 审计时读到孤儿 readable-v3 而不是拒绝/取 v2 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-991](BUG-991-readiness-round-at-lax-validation.md) | readiness.json 的 round / at 校验过松：round:1e100、2^53 被接受，at:'banana'/'2026-99-99' 被接受并进 MCP readinessDetails | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-990](BUG-990-domain-dts-assertion-conditional-vacuous.md) | core-decoupling 对 ./domain 的 d.ts 闭包断言包在 if (existsSync) 里：lib 是 gitignored，没有 d.ts 时也照样去绿 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-989](BUG-989-summary-meta-line-cjk-boundary.md) | 同款 CJK \b：extractExecutiveSummary 的「> 方法：…」中文元信息引用行永不跳过，摘要只剩元信息行 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-988](BUG-988-executive-summary-cjk-heading-regex.md) | extractExecutiveSummary 的中文结论标题永不命中：SUMMARY_SECTION_RE 末尾的 \b 对 CJK 不成立 → 摘要取到正文前言 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-987](BUG-987-mcp-contract-suite-dev-only-no-vendor-trigger.md) | T1–T3 的 mcp-contract 套件是 dev-only 且 mcp.yml 的 paths 无 vendor/dsh——DSH 升 pin 不会触发唯一真消费者契约；docs/testing 也没点名它 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-986](BUG-986-deals-firewall-oracle-copy-diverges.md) | T0 的 deals 写动词防火墙 oracle 是自抄的副本（漏 execute 与紧凑名/前缀规则）——research_execute 会通过 T0，却被真实下游防火墙拦 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-985](BUG-985-status-error-leaks-host-absolute-path.md) | bootstrap 失败的 error.message 经 research_status 泄漏宿主绝对路径（README/AGENTS 却承诺默认隐藏本机路径） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-984](BUG-984-abort-delivered-job-says-resumed.md) | 对已 delivered 的 job 调 research_answer(action='abort')：返回 successful + nextAction「Answer accepted and job ... resumed」 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-983](BUG-983-maxchars-exceeded-by-truncation-note.md) | schema 说 maxChars 是「单次返回字符上限」，实际 content 还在切片后追加 ~218 字的截断尾注：maxChars=256 → content 474 字 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-982](BUG-982-final-artifact-resourceuri-serves-readable.md) | research_report(artifact='final') 的 resourceUri/resource_link 是 /report，但 /report 模板服务的是 readable——链接读到的不是刚返回的审计终稿 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-981](BUG-981-inquire-idempotent-hint-false.md) | research_inquire 的 annotations.idempotentHint=true，但不带可选 idempotencyKey 时同参调用每次都开新 job | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-980](BUG-980-doctor-existence-only-false-green.md) | doctor 的 required 门只做 existsSync：文本文件当 pack-source、目录当 dsh-bin、目录名 .credentials.yaml 都 PASS/exit 0 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-979](BUG-979-doctor-node-version-gate-out-of-range.md) | doctor 的 node-version 只看 major≥24：24.0.0 / 24.22.2 / 25.0.0 都 PASS，但 package engines 是 ^24.22.3 \|\| >=26.13.1 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-978](BUG-978-cli-boolean-equals-flags-ignored.md) | `--http=true` / `--probe-mock=true` / `--fake-runner=true` 被静默忽略（parseArgs 存成字符串，代码用 === true） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-977](BUG-977-close-timer-keeps-event-loop-alive.md) | SdkJsonRpcClient.close() 的 graceMs setTimeout 从不 clear：close 返回后事件循环还被吊 3s（3s→共 6.2s 才 exit） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-976](BUG-976-env-scrub-denylist-leaks-secrets.md) | buildScrubbedChildEnv 是 denylist 而非声明的白名单：DATABASE_URL / SSH_AUTH_SOCK / GOOGLE_APPLICATION_CREDENTIALS / KUBECONFIG 全透传给 SDK worker 子进程 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-975](BUG-975-bootstrap-swap-window-nonatomic.md) | 「原子」目录切换其实是 rename(dest→backup) + rename(stage→dest) 两步：中间 destDir 不存在，并发 ensure 会 ENOENT / ENOTEMPTY | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-974](BUG-974-bootstrap-stamp-ignores-content-files.md) | bootstrap 内容戳只哈希 7 个探针文件 + preset/worker patch：改 lib/service.js、content/generic/*、locale 等不会被看见，ensureSdkProfile 早退保留 stale pack | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-973](BUG-973-duplicate-host-header-accepted.md) | 重复 Host 头（第一个合法、第二个 evil）被接受并返回 200——RFC 9110 要求 400 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-972](BUG-972-bracketed-ipv6-host-listen-enotfound.md) | `--host [::1]` 被当成 loopback/宽容放行，但 server.listen 用带方括号的串 → ENOTFOUND [::1] | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-971](BUG-971-cors-preflight-rejects-allowlisted-origin.md) | 配了 allowedOrigins 也不能被浏览器用：OPTIONS 预检 401、200 响应无 Access-Control-Allow-Origin | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-970](BUG-970-get-head-bypass-body-limit.md) | GET/HEAD 走 nodeHandler 前不读 body 也不限长：chunked GET 983,040 字节从未 413（返回 405） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-969](BUG-969-host-userinfo-passes-validation-500.md) | Host: evil.example@127.0.0.1 通过 validateHostHeader，随后 toWebRequest 抛错变 500（本该 403） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-968](BUG-968-http-bearer-scheme-case-sensitive.md) | Bearer 认证方案名大小写敏感：RFC 6750/7235 合法的 `bearer <token>` 也得 401 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-967](BUG-967-tracker-health-quadratic-refold.md) | SdkResearchRunner 每个 health 事件都全量重折事件数组（tracker.health() = evaluateRunHealth(events)）→ O(n²)：8k 事件 7.8s 同步阻塞 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-966](BUG-966-duplicate-question-ids-bad-answer.md) | 重复 question id 原样进入 auto answers → 同一 id 回两次 → SDK parseHostAnswer 以 BAD_ANSWER 拒绝（提问工具直接失败） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-965](BUG-965-recommended-matcher-matches-negated-option.md) | 「推荐」正则还测 option.description：描述写「不推荐」的那个选项被当成推荐并自动选中 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-964](BUG-964-empty-recommendation-use-recommended-accepted.md) | 无选项问题得到 selected:[] 的推荐；interactive_bridge 以 mustAskUser=false 挂起，use_recommended 照收并喂 Lead「(default)」 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-963](BUG-963-hitl-text-anchor-classifier-auto-answers-clarification.md) | classifyHitlCard 的文本锚点把普通澄清当 HITL1/HITL2：含 finalize/修订计划/研究类型 的澄清被自动答或 finalize_partial，永不 suspend | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-962](BUG-962-hitl-fallback-first-wrong-option.md) | fallbackToFirst 把语义题的「第一选项」当推荐：计划选了「修订计划」却记 auto_hitl1_plan_approved，FAIL 重研选了「定稿」却发补研 custom | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-961](BUG-961-unicode-evidence-names-dropped.md) | unicode 证据卡文件名被 ASCII evidenceId 正则过滤：canonical 认为是合法卡，MCP 的 evidenceCount/evidence_list 里整张消失且不可读 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-960](BUG-960-partial-unverified-banner-missing-resource-mirror.md) | partial_unverified 的 UNVERIFIED 大横幅只在 tool 的 report/final 有——resources 的 findings/review 没有；tool 的同样 artifact 却有 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-959](BUG-959-unreadable-verdict-round-falls-back-stale-root.md) | 读不动的 review/verdicts-rN.json 被静默跳过并回退旧 verdicts.json——claimsSummary 报 stale supported，canonical 却是 unreadable | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-958](BUG-958-pagination-splits-surrogate-pairs.md) | paginateArtifactText 按 UTF-16 code unit 切片——一页以孤立高代理收尾，下一页以孤立低代理开头（UTF-8 化即 U+FFFD） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-957](BUG-957-mcp-markdown-outline-section-fence-escape.md) | mcp 的 outline/section 读者只用 ``` 手写开关，波浪线/四反引号/缩进/HTML 注释里的假标题会泄漏进大纲或章节 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-956](BUG-956-empty-reader-shadows-audit-final.md) | 0 字节的 final/readable-vN.md 会遮蔽有效的 final/vN.md——默认 report 读回 totalChars=0/content:'' | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-955](BUG-955-hitl-log-delta-dropped-after-live-event.md) | 只要 onHitlEvent 报过一次，outcome.hitlLogDelta 里剩下的条目就被整包丢弃 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-954](BUG-954-wait-misses-disk-stage-transition.md) | waitForStatusChange 只在持久化字段变化时醒；盘面推导的 stage 变了（review→reader_prep）但 waiter 仍被挂到超时 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-953](BUG-953-abort-overwrites-delivered-terminal.md) | 晚到 abort 覆盖已落盘的 delivered：waiter 先看到 delivered，最终 record 变 aborted（终态→终态） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-952](BUG-952-verified-projection-disagreement.md) | 同一个 delivered job：research_list 说 verified=true，research_status/research_report 说 false | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-951](BUG-951-idempotency-fingerprint-server-defaults.md) | 幂等指纹绑定的是补完服务默认值后的请求：defaultHitlMode 改了，同一 payload 的 key 重试被判 IDEMPOTENCY_CONFLICT | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-950](BUG-950-resume-stale-hitl2-pending-stage.md) | answer() 恢复后 status=running，progress.stage 仍停在 hitl2_pending（直到下一次 onProgress） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-949](BUG-949-report-nextaction-drops-section-evidenceid.md) | 分页 nextAction 丢掉 section / evidenceId：按提示续读会读错段或直接 MISSING_EVIDENCE_ID | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-948](BUG-948-answer-validation-ignores-question-ids.md) | answer(answers[]) 不校验子题 id / 覆盖率 / 选项合法性，prompt 却宣称「已按题号回答全部问题」 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-947](BUG-947-answer-bypasses-queued-cap.md) | answer() 恢复挂起 job 时绕过 maxQueuedJobs——排队等待队列可被推到任意长 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-946](BUG-946-dispose-leaves-queued-zombies.md) | dispose() 清空 queue 却把排队的 job 永久留在 queued——不再执行也无人能再推进 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-945](BUG-945-dispose-waiters-not-woken.md) | dispose() 不唤醒已挂起的 waitForStatusChange 等待者——长轮询一直挂到 waitSeconds 超时 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-944](BUG-944-present-reader-first-order-not-enforced.md) | present guard 不检查 reader-first 顺序——audit-first 的 files 也能过，但报错文案/技能契约都说读者版「须置首位」 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-943](BUG-943-cold-snapshot-preset-ignores-selected.md) | cold reconcile 的 fallback snapshot 只读 header.agentPreset、忽略 agent-preset/selected——冷会话摘要停在 method-editor，占位标题「方法编辑」永不升级 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-942](BUG-942-nested-drt-owner-guard-scope-reset.md) | guards 的 owner/critic 作用域被嵌套 `drt_*` 目录重置——`drt_demo/final/drt_notes/v1.md` 对非 lead 变成可写（BUG-859 修复的反向洞） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-941](BUG-941-evidence-audit-quote-section-fence-suppresses-major.md) | evidence-audit 的「原文摘录」节扫描不 mask 围栏——围栏里的 `## 其他` 标题能吞掉其后真实摘录，伪造引文不再报 MAJOR 转写不符 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-940](BUG-940-startcard-recent-runs-seeded-fork-duplicate.md) | StartCard「最近研究」仍把 seeded fork 当独立最近 Run——BUG-852 同类修复漏掉的第 4 个消费面（同 slug 两行、fork 在前） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-939](BUG-939-count-workspace-runs-inflated-by-drt-prefix.md) | countWorkspaceRuns 把任意 `drt_` 前缀条目（普通文件、空/非法 slug）都算研究档案——首屏计数 4 而 Hub 合法 run 仅 1 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-938](BUG-938-inbox-migrated-method-coach-missing.md) | 收件台用「锚点专用」isInternalMethodSession 判据，把已迁入正式研究的 method-coach 报告挡在首屏之外（侧栏书架仍展示） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-937](BUG-937-evidence-feedback-timer-shared-stuck-copied.md) | ResearchEvidenceTab 的 copy / insert 共用同一个 feedbackTimerRef——copy 后 insert 会清掉 copy 的重置计时，「已复制」永久卡住 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-936](BUG-936-graph-follow-error-hidden-once-bound.md) | 已绑定 slug 后 graph follow 错误不可见，且 followAttempt 成功后永不重置——重试预算耗尽后的流错误既无横幅也无重试 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-935](BUG-935-focus-reading-scroll-restore-lost.md) | 「专注阅读」→ 返回丢失阅读位置——保存的 scrollTop 在进入切换时被对旧 body 消费并清空 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-934](BUG-934-defaults-panel-stale-family-toggle-lost.md) | DefaultsPanel 用陈旧渲染快照算下一次 source-family 补丁——快速连点 academic→official，academic 被静默覆盖 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-933](BUG-933-set-default-method-malformed-duplicate-accepted.md) | setDefaultMethodEntry 只数 well-formed 同名标题——1 合法 + 1 畸形同名时接受设默认，产出 2 条同名条目（upsert 对同文本拒绝） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-932](BUG-932-parse-method-section-fenced-heading.md) | parseMethodSection 不 mask 代码围栏——围栏里的 `## 研究方法` / `- 采用:` 冒充「本次研究」采用方法 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-931](BUG-931-method-library-edit-during-save-lost.md) | 保存 pending 期间表单仍可编辑——verified 结算时 `setDraft(null)` 静默吞掉这段编辑 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-930](BUG-930-method-library-save-preflight-discard-still-sends.md) | 保存预检在途（preparing）不受 operationLocked 保护——用户选另一条目确认丢弃草稿后，旧草稿的保存指令仍被派发 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-929](BUG-929-seeded-fork-projection-inherited-state.md) | BUG-903 只修了 run-state，research-projection 的 seeded fork 仍折叠继承前缀——fork 投影仍报 hitl_pending / delivered | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-928](BUG-928-evidence-ref-uppercase-md-unresolved.md) | research-references 拒绝大写 `.MD` 证据卡——`@drt_x/evidence/Evidence.MD` 永远解析不出，但 discovery/read policy 都接受它 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-927](BUG-927-rerun-kind-case-label-undefined.md) | run-version 的 RERUN_DECLARATION_RE 有 /i 但 kind 不归一化——`Polish` 原样进入大小写敏感字典，标签渲染成 `undefined` | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-926](BUG-926-research-projection-null-data-throw.md) | research-projection 在 pending HITL ask 有真实 callId 时遇到 `tool/result data:null` 直接抛 TypeError（契约说 malformed → 原样返回） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-925](BUG-925-follow-retry-tail-snapshot-resets-pending-hitl.md) | BUG-909 的 clean-end 重订把 useStatusFeed 的 events 换成了 50 条尾部快照（hasMore 被丢）——更早的 HITL ask 静默消失 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-924](BUG-924-precommit-route-skips-doc-budgets-owner-file.md) | pre-commit 改动面路由漏了 doc-budgets 的 owner 文件——改 `checks/doc-budgets.json` 后钩子不跑已红的 doc-budgets | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-923](BUG-923-dist-manual-source-missing-vacuous-pass.md) | dist-manual-version 在源手册缺席时静默跳过正文比较——删掉 `tools/release/product-manual.md` 后门禁仍 PASS | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-922](BUG-922-dist-manual-marker-missing-vacuous-body-check.md) | dist-manual-version 的正文新鲜度在 `## 一、` 锚点缺席时变空跑——indexOf -1 → slice(-1) 只比最后一个字符 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-921](BUG-921-version-range-spaced-operator-build-metadata.md) | satisfiesVersion 把 `>= 0.3.0`（运算符后空格）与带 `+build` 的合法 semver 判 false | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-920](BUG-920-doctor-whitespace-workspace-env-mismatch.md) | 纯空白 DEEP_RESEARCH_WORKSPACE——doctor 当成已设置并报不存在，startup trim 后回落 settings 工作区 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-919](BUG-919-doctor-profile-name-rejects-vendor-valid.md) | doctor 的 validateProfileName 比 vendor 严——合法 profile 名（含空格/中文/_ 开头）直接 exit 2，且反向接受 node_modules | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-918](BUG-918-doctor-workspace-accepts-startup-rejected.md) | doctor 的工作区校验只 existsSync——startup 会拒绝的 HOME / DSH_HOME / packRoot / 非目录，doctor 仍报 ok | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-917](BUG-917-brief-schema-silent-enum-coercion.md) | parseBriefDocument 对非法枚举/类型静默改写成合法值——`stance:"bullish"`→mixed、`verifiedCount:"12"`→0、`blindspot.status:"made_up"`→unavailable | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-916](BUG-916-review-coverage-gap-cards-counted.md) | review-contract 的 coverage 统计把 gap 卡当有效证据——矩阵说 0 张卡，覆盖门禁却接受「1 卡」 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-915](BUG-915-evidence-matrix-duplicate-supports-double-count.md) | foldEvidenceMatrix 按 supports 逐项累加不去重——同一张卡写两次 T1 被计为 2 张（cellCards 也重复） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-914](BUG-914-plan-gate-deps-only-snapshot-false-red.md) | planGate 的 factsOf 漏 deps（及 question/output/owner_role/task_id）——只改依赖的 v2 计划重写被当成「同图快照」误红 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-913](BUG-913-research-status-title-clean-end-stops-updates.md) | BUG-909 漏了活标题 ResearchStatusTitle——follow clean end 后 HITL 标题永不重订，停在 tabStatus | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-912](BUG-912-audit-critical-count-fenced-report-accepted.md) | auditCriticalCount 不剥 markdown 围栏——整份结构化审计报告放进代码块仍判 valid / CRITICAL=0 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-911](BUG-911-strategy-wave-fence-workflow-without-wave.md) | strategyOf 的 hasWave 正则不剥围栏——plan 里的示例 `## Wave 执行` + `research-wave` 把 spawn 计划派生为 workflow，并让「workflow 无 Wave 拓扑」判据放行 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-910](BUG-910-verdict-audit-fenced-topic-claim-bypass.md) | verdict-audit 的 topicIds 仍裸扫 topicsText——围栏里的 `## T9` 能冒充合法 topic 让 claim-topic 判据放行 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-909](BUG-909-follow-clean-end-silently-stops-multiple-client-consumers.md) | follow 流 clean-end 后多路消费者静默停更（watchDelivery 已执行复现；useStatusFeed / HeaderPill / FinalTab / MemberActivity / GraphFeed 同型） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-908](BUG-908-version-range-caret-zero-zero-accepts-past-semver-bound.md) | `satisfiesVersion` 的 caret 对 `^0.0.x` 只比 minor 不比 patch——`^0.0.3` 错误接受 `0.0.4`/`0.0.9` | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-907](BUG-907-graph-5s-poll-plan-loading-blanks-loaded-plan.md) | 研究图 5 秒轮询每次都 `plan-loading` 把已加载 plan 清成 null——图/节点每 5 秒闪空一次 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-906](BUG-906-finalmissing-gate-only-partial-other-status-projections-say-delivered.md) | BUG-887 的 `finalMissing` 门控只补了一部分——状态页的 focusPhase / 步骤条 / 版本面 / anchor / stalled / graph 仍把「终稿已删盘」当已交付 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-905](BUG-905-final-path-of-within-windows-containment-case-sensitive.md) | `finalPathOfWithin` 的 Windows cwd containment 大小写敏感——盘符/路径大小写不同即拒（合法交付被丢） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-904](BUG-904-doctor-credentials-parser-false-greens-vendor-rejected-yaml.md) | doctor 的手写凭据解析器仍把 vendor 会拒绝的 YAML 判绿——重复键 / 非字符串标量 / 带额外键的平面布局 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-903](BUG-903-seeded-fork-inherited-hitl-ask-lead-candidate.md) | seeded fork 继承的未答 HITL ask 仍被 `runStateOf` / `leadHitlCandidate` 当成本会话挂起——`hitl-answer` 会把答复投给 fork 副本 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-902](BUG-902-run-trajectory-tool-errors-reads-pre-v4-iserror.md) | `run-trajectory` 的 `toolErrors` 读 `data.isError`（v4 在 `data.message.isError`）——真实 v4 日志上工具错误恒 0 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-901](BUG-901-event-summary-reads-pre-v4-field-paths.md) | `eventSummary` 读 v3 字段路径（`data.isError` / `data.message.content` / `data.agentPreset`）——v4 真日志上错误/用户文本/preset 三处全静默错 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-900](BUG-900-hitl-fold-late-user-question-reply-never-clears-pending.md) | HITL 两套折叠器只把 `source.kind==='user'` 当「已应」——迟到的 `user-question-reply` 永不清 pending，普通 user 消息反而清掉 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-944](BUG-944-present-reader-first-order-not-enforced.md) | present guard 不检查 reader-first 顺序——audit-first 的 files 也能过，但报错文案/技能契约都说读者版「须置首位」 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-943](BUG-943-cold-snapshot-preset-ignores-selected.md) | cold reconcile 的 fallback snapshot 只读 header.agentPreset、忽略 agent-preset/selected——冷会话摘要停在 method-editor，占位标题「方法编辑」永不升级 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-942](BUG-942-nested-drt-owner-guard-scope-reset.md) | guards 的 owner/critic 作用域被嵌套 `drt_*` 目录重置——`drt_demo/final/drt_notes/v1.md` 对非 lead 变成可写（BUG-859 修复的反向洞） | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-941](BUG-941-evidence-audit-quote-section-fence-suppresses-major.md) | evidence-audit 的「原文摘录」节扫描不 mask 围栏——围栏里的 `## 其他` 标题能吞掉其后真实摘录，伪造引文不再报 MAJOR 转写不符 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-940](BUG-940-startcard-recent-runs-seeded-fork-duplicate.md) | StartCard「最近研究」仍把 seeded fork 当独立最近 Run——BUG-852 同类修复漏掉的第 4 个消费面（同 slug 两行、fork 在前） | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-939](BUG-939-count-workspace-runs-inflated-by-drt-prefix.md) | countWorkspaceRuns 把任意 `drt_` 前缀条目（普通文件、空/非法 slug）都算研究档案——首屏计数 4 而 Hub 合法 run 仅 1 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-938](BUG-938-inbox-migrated-method-coach-missing.md) | 收件台用「锚点专用」isInternalMethodSession 判据，把已迁入正式研究的 method-coach 报告挡在首屏之外（侧栏书架仍展示） | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-937](BUG-937-evidence-feedback-timer-shared-stuck-copied.md) | ResearchEvidenceTab 的 copy / insert 共用同一个 feedbackTimerRef——copy 后 insert 会清掉 copy 的重置计时，「已复制」永久卡住 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-936](BUG-936-graph-follow-error-hidden-once-bound.md) | 已绑定 slug 后 graph follow 错误不可见，且 followAttempt 成功后永不重置——重试预算耗尽后的流错误既无横幅也无重试 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-935](BUG-935-focus-reading-scroll-restore-lost.md) | 「专注阅读」→ 返回丢失阅读位置——保存的 scrollTop 在进入切换时被对旧 body 消费并清空 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-934](BUG-934-defaults-panel-stale-family-toggle-lost.md) | DefaultsPanel 用陈旧渲染快照算下一次 source-family 补丁——快速连点 academic→official，academic 被静默覆盖 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-933](BUG-933-set-default-method-malformed-duplicate-accepted.md) | setDefaultMethodEntry 只数 well-formed 同名标题——1 合法 + 1 畸形同名时接受设默认，产出 2 条同名条目（upsert 对同文本拒绝） | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-932](BUG-932-parse-method-section-fenced-heading.md) | parseMethodSection 不 mask 代码围栏——围栏里的 `## 研究方法` / `- 采用:` 冒充「本次研究」采用方法 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-931](BUG-931-method-library-edit-during-save-lost.md) | 保存 pending 期间表单仍可编辑——verified 结算时 `setDraft(null)` 静默吞掉这段编辑 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-930](BUG-930-method-library-save-preflight-discard-still-sends.md) | 保存预检在途（preparing）不受 operationLocked 保护——用户选另一条目确认丢弃草稿后，旧草稿的保存指令仍被派发 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-929](BUG-929-seeded-fork-projection-inherited-state.md) | BUG-903 只修了 run-state，research-projection 的 seeded fork 仍折叠继承前缀——fork 投影仍报 hitl_pending / delivered | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-928](BUG-928-evidence-ref-uppercase-md-unresolved.md) | research-references 拒绝大写 `.MD` 证据卡——`@drt_x/evidence/Evidence.MD` 永远解析不出，但 discovery/read policy 都接受它 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-927](BUG-927-rerun-kind-case-label-undefined.md) | run-version 的 RERUN_DECLARATION_RE 有 /i 但 kind 不归一化——`Polish` 原样进入大小写敏感字典，标签渲染成 `undefined` | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-926](BUG-926-research-projection-null-data-throw.md) | research-projection 在 pending HITL ask 有真实 callId 时遇到 `tool/result data:null` 直接抛 TypeError（契约说 malformed → 原样返回） | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-925](BUG-925-follow-retry-tail-snapshot-resets-pending-hitl.md) | BUG-909 的 clean-end 重订把 useStatusFeed 的 events 换成了 50 条尾部快照（hasMore 被丢）——更早的 HITL ask 静默消失 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-924](BUG-924-precommit-route-skips-doc-budgets-owner-file.md) | pre-commit 改动面路由漏了 doc-budgets 的 owner 文件——改 `checks/doc-budgets.json` 后钩子不跑已红的 doc-budgets | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-923](BUG-923-dist-manual-source-missing-vacuous-pass.md) | dist-manual-version 在源手册缺席时静默跳过正文比较——删掉 `tools/release/product-manual.md` 后门禁仍 PASS | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-922](BUG-922-dist-manual-marker-missing-vacuous-body-check.md) | dist-manual-version 的正文新鲜度在 `## 一、` 锚点缺席时变空跑——indexOf -1 → slice(-1) 只比最后一个字符 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-921](BUG-921-version-range-spaced-operator-build-metadata.md) | satisfiesVersion 把 `>= 0.3.0`（运算符后空格）与带 `+build` 的合法 semver 判 false | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-920](BUG-920-doctor-whitespace-workspace-env-mismatch.md) | 纯空白 DEEP_RESEARCH_WORKSPACE——doctor 当成已设置并报不存在，startup trim 后回落 settings 工作区 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-919](BUG-919-doctor-profile-name-rejects-vendor-valid.md) | doctor 的 validateProfileName 比 vendor 严——合法 profile 名（含空格/中文/_ 开头）直接 exit 2，且反向接受 node_modules | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-918](BUG-918-doctor-workspace-accepts-startup-rejected.md) | doctor 的工作区校验只 existsSync——startup 会拒绝的 HOME / DSH_HOME / packRoot / 非目录，doctor 仍报 ok | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-917](BUG-917-brief-schema-silent-enum-coercion.md) | parseBriefDocument 对非法枚举/类型静默改写成合法值——`stance:"bullish"`→mixed、`verifiedCount:"12"`→0、`blindspot.status:"made_up"`→unavailable | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-916](BUG-916-review-coverage-gap-cards-counted.md) | review-contract 的 coverage 统计把 gap 卡当有效证据——矩阵说 0 张卡，覆盖门禁却接受「1 卡」 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-915](BUG-915-evidence-matrix-duplicate-supports-double-count.md) | foldEvidenceMatrix 按 supports 逐项累加不去重——同一张卡写两次 T1 被计为 2 张（cellCards 也重复） | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-914](BUG-914-plan-gate-deps-only-snapshot-false-red.md) | planGate 的 factsOf 漏 deps（及 question/output/owner_role/task_id）——只改依赖的 v2 计划重写被当成「同图快照」误红 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-913](BUG-913-research-status-title-clean-end-stops-updates.md) | BUG-909 漏了活标题 ResearchStatusTitle——follow clean end 后 HITL 标题永不重订，停在 tabStatus | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-912](BUG-912-audit-critical-count-fenced-report-accepted.md) | auditCriticalCount 不剥 markdown 围栏——整份结构化审计报告放进代码块仍判 valid / CRITICAL=0 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-911](BUG-911-strategy-wave-fence-workflow-without-wave.md) | strategyOf 的 hasWave 正则不剥围栏——plan 里的示例 `## Wave 执行` + `research-wave` 把 spawn 计划派生为 workflow，并让「workflow 无 Wave 拓扑」判据放行 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-910](BUG-910-verdict-audit-fenced-topic-claim-bypass.md) | verdict-audit 的 topicIds 仍裸扫 topicsText——围栏里的 `## T9` 能冒充合法 topic 让 claim-topic 判据放行 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-909](BUG-909-follow-clean-end-silently-stops-multiple-client-consumers.md) | follow 流 clean-end 后多路消费者静默停更（watchDelivery 已执行复现；useStatusFeed / HeaderPill / FinalTab / MemberActi | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-908](BUG-908-version-range-caret-zero-zero-accepts-past-semver-bound.md) | `satisfiesVersion` 的 caret 对 `^0.0.x` 只比 minor 不比 patch——`^0.0.3` 错误接受 `0.0.4`/`0.0.9` | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-907](BUG-907-graph-5s-poll-plan-loading-blanks-loaded-plan.md) | 研究图 5 秒轮询每次都 `plan-loading` 把已加载 plan 清成 null——图/节点每 5 秒闪空一次 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-906](BUG-906-finalmissing-gate-only-partial-other-status-projections-say-delivered.md) | BUG-887 的 `finalMissing` 门控只补了一部分——状态页的 focusPhase / 步骤条 / 版本面 / anchor / stalled / graph 仍把「终稿已删盘」当 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-905](BUG-905-final-path-of-within-windows-containment-case-sensitive.md) | `finalPathOfWithin` 的 Windows cwd containment 大小写敏感——盘符/路径大小写不同即拒（合法交付被丢） | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-904](BUG-904-doctor-credentials-parser-false-greens-vendor-rejected-yaml.md) | doctor 的手写凭据解析器仍把 vendor 会拒绝的 YAML 判绿——重复键 / 非字符串标量 / 带额外键的平面布局 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-903](BUG-903-seeded-fork-inherited-hitl-ask-lead-candidate.md) | seeded fork 继承的未答 HITL ask 仍被 `runStateOf` / `leadHitlCandidate` 当成本会话挂起——`hitl-answer` 会把答复投给 fork  | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-902](BUG-902-run-trajectory-tool-errors-reads-pre-v4-iserror.md) | `run-trajectory` 的 `toolErrors` 读 `data.isError`（v4 在 `data.message.isError`）——真实 v4 日志上工具错误恒 0 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-901](BUG-901-event-summary-reads-pre-v4-field-paths.md) | `eventSummary` 读 v3 字段路径（`data.isError` / `data.message.content` / `data.agentPreset`）——v4 真日志上错误/用户 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-900](BUG-900-hitl-fold-late-user-question-reply-never-clears-pending.md) | HITL 两套折叠器只把 `source.kind==='user'` 当「已应」——迟到的 `user-question-reply` 永不清 pending，普通 user 消息反而清掉 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-899](BUG-899-final-path-of-within-dot-slash-absolute-bypass.md) | `finalPathOfWithin` 对 `./` 前缀的绝对路径不走 cwd containment → 跨 workspace 同 slug 终稿被别名成当前 cwd 的 bundle | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-898](BUG-898-eof-name-case-sensitive-evidence-md-truncated-unreadable.md) | `EOF_NAME` 对 `evidence/*.md` 大小写敏感，而 discovery/policy 都接受 `.MD` → 大写证据卡被 40 行截断成 unreadable | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-897](BUG-897-witness-scan-binds-slug-without-cwd-cross-workspace-hitl2-pass.md) | 门③ witness 扫描只按 slug 绑定、不按 cwd/工作区——另一工作区同名 `drt_x` 的 lead HITL2 答复可给本 bundle 判 PASS | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-896](BUG-896-hygiene-abs-path-regex-misses-windows-forward-slash.md) | `hygieneOf` 的 `ABS_PATH_RE` 不认 Windows 正斜杠绝对路径 `C:/Users/…`（guard 自己归一出的形态） | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-895](BUG-895-secret-scan-all-misses-review-json-and-zero-file-green.md) | `secret-scan --all` 从不枚举 `review/*.json`（claims/readiness/verdicts），且 0 文件时仍 exit 0「干净」 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-894](BUG-894-portable-bundle-path-symlink-realpath-basename-label.md) | `portableBundlePath` 对 symlink 的 bundle 目录用 realpath basename 当标签（`data-v2/…` 而非 `drt_x/…`）→ symlink | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-893](BUG-893-home-path-regex-misses-json-escaped-windows-paths.md) | `HOME_PATH` 不认 JSON 转义后的 Windows 本机路径（`C:\\Users\\…`）与 `<`/`[` 边界——path-hygiene 漏放 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-892](BUG-892-markdown-structure-predicates-accept-fenced-headings-and-decisions.md) | Markdown 结构判据不过 `maskMarkdownLines`——代码围栏里的标题/决策行能冒充真实 §Protocol、§Decisions、final 六节 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-891](BUG-891-parse-session-facts-ignores-selected-after-header.md) | `parseSessionFacts` 只在 header 缺席时才读 `agent-preset/selected`，preset 切换后仍返回 header 旧值 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-890](BUG-890-lead-log-and-run-state-ignore-agent-preset-selected.md) | `isLeadLog` / `runStateOf` 只看会话头 `agentPreset`，不认 `agent-preset/selected` → 合法 lead 会话的 HITL/present | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-889](BUG-889-runtype-fenced-field-and-template-placeholder-quick-factual.md) | `runTypeFromQuestionText` 把代码围栏内的「研究类型」字段与未填模板默认值判成 `quick_factual`，打开整套编制/审查豁免 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-888](BUG-888-method-watcher-clean-end-loop-and-stream-store-subscriber-leak.md) | clean-end 指数退避+上限；stream-store 错误路径 cleanup | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-887](BUG-887-inbox-hub-sidebar-status-drift-on-version-and-workspace.md) | brief 版本排序/收件台过滤；sidebar cwd+slug；Hub 版本/状态；悬空回执与 finalMissing | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-886](BUG-886-final-html-view-unreachable-in-studio-and-policy-split.md) | Studio 渲染 HTML；发现/policy 同源（非 ASCII/大写）；按版本选 HTML/watch | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-885](BUG-885-final-tab-hitl-notice-never-wired-and-header-pill-misses-cwd.md) | final tab 注入 follow（全屏 HITL 提示条）；HeaderPill 折事件带 cwd | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-810](BUG-810-llm-socket-isolation-misses-request-lowercase-method-and-spaced-root.md) | Request/string/URL 全形态、大小写无关 POST、精确 host/path、纯 fs 扫描 undici | （W13 批） | 2026-12-13 |
| [BUG-801](BUG-801-method-library-ignores-agent-preset-selected-transitions.md) | 投影消费 `agent-preset/selected`；工具经 `agentPresets.presetForSession` 授权 | （W12 批） | 2026-12-13 |
| [BUG-802](BUG-802-startup-settings-clobbers-saved-on-env-override-and-misses-tilde.md) | env 覆盖不覆写持久 settings；`~/` 复用 `expandHomePath` | （W11 批） | 2026-12-13 |
| [BUG-809](BUG-809-defaults-command-skips-dangling-symlink-and-doctor-credentials-false-green.md) | `safeTarget` lstat 先行；doctor 顶层/refs/trim/启动目录 `.env` | （W11 批） | 2026-12-13 |
| [BUG-796](BUG-796-final-tab-dedupe-collides-on-parent-drt-substring.md) | 页签去重改用段锚定 `finalFamilyPathOf`/`bundleDirOf` | （W10 批） | 2026-12-13 |
| [BUG-799](BUG-799-research-final-misses-brief-json-and-receipt-allows-cross-bundle-path.md) | `brief*.json` 认领 + 回执 `present.path` 同 slug 终稿族校验 | （W10 批） | 2026-12-13 |
| [BUG-795](BUG-795-watch-method-mutations-skips-reconnect-and-deadlocks-after-stream-end.md) | watcher 流结束复位、重连 history 按高水位补一次增量 | （W9 批） | 2026-12-13 |
| [BUG-797](BUG-797-defaults-store-pending-stuck-loading-drop-and-dispose-leak.md) | defaults store pending 计数、loading 写等待、dispose 清理 | （W9 批） | 2026-12-13 |
| [BUG-798](BUG-798-session-stream-store-yields-after-abort-and-leaks-listener.md) | session-stream-store 终态先于缓冲、清队列与 abort 监听 | （W9 批） | 2026-12-13 |
| [BUG-803](BUG-803-health-wipes-error-on-interrupted-turn-and-research-turn-ignores-v4-result-and-delete.md) | interrupted/aborted turn 保留错误；v4 `message.toolCallId`/`isError` 撤里程碑；delete 不算产物 | （W8 批） | 2026-12-13 |
| [BUG-804](BUG-804-multi-file-apply-patch-triggers-false-reopened-and-drops-second-bundle.md) | 多 bundle 补丁按当前 `writeSlug` 过滤；前缀空白与 `parsePatch` 一致 | （W8 批） | 2026-12-13 |
| [BUG-805](BUG-805-node-gates-reject-dotted-slug-and-hitl-ask-gate-misses-apply-patch-or-cross-session.md) | 点号 slug 对齐 `RUN_SLUG_RE`；HITL writer 用 `WRITE_TOOLS`/`toolWritePathsOf` | （W7 批） | 2026-12-13 |
| [BUG-806](BUG-806-protocol-audit-crashes-on-missing-method-and-skips-tampered-fields-or-blank-quality.md) | method 缺失结构化红、哈希下明文仍核对、空白评级红、deviations 精确 token | （W7 批） | 2026-12-13 |
| [BUG-807](BUG-807-schema-scan-fails-delivered-quick-factual-and-frontmatter-drops-yaml-list.md) | `quick_factual` 交付段继承豁免；YAML 块列表折叠为标量 | （W7 批） | 2026-12-13 |
| [BUG-808](BUG-808-verdict-audit-accepts-citation-only-claim-non-critic-preset-and-missing-final.md) | 空壳 claim / 非 critic 验证批 / 交付态缺终稿均红 | （W7 批） | 2026-12-13 |
| [BUG-789](BUG-789-research-final-blob-window-open-xss.md) | 终稿 HTML 只沙盒内嵌 + `<a download>`，删除同源 `window.open` 出口 | （W6 批） | 2026-12-13 |
| [BUG-794](BUG-794-fetch-fallback-exfiltrates-non-public-urls-to-api.md) | 回退外发前校验公网主机/IP（含 DNS all），非公网目标跳过并原样返回本地结果 | （W5 批） | 2026-12-13 |
| [BUG-790](BUG-790-fallback-session-title-breaks-v4-relationships.md) | fallback title 引用真实 `user/message` seq，`restoreReleasedV4Artifact` 可恢复 | （W4 批） | 2026-12-13 |
| [BUG-800](BUG-800-projection-safe-events-emits-dataless-turn-start-crashing-projections.md) | 冷恢复合成 canonical `turn/start|end` 与 `session/title`，投影不崩 | （W4 批） | 2026-12-13 |
| [BUG-791](BUG-791-guards-fail-to-expand-tilde-home-prefix.md) | 写守卫 `~/` 展开对齐 DSH `fs-local`，Critic/MethodEditor/工作区配置四面收口 | （W3 批） | 2026-12-13 |
| [BUG-792](BUG-792-guards-collapse-dotdot-lexically-before-symlink.md) | 写守卫逐段物理 `namei`：symlink 先解引用再消费 `..` | （W3 批） | 2026-12-13 |
| [BUG-793](BUG-793-staged-change-pairing-strips-git-index-file-env.md) | `staged-change-pairing` 保留 `GIT_INDEX_FILE`、隔离索引/部分提交真实检查 | （W1 批） | 2026-12-13 |
| [BUG-811](BUG-811-md-utf8-newline-skips-raw-invalid-utf8-and-pin-agreement-breaks-with-git-dir.md) | `md-utf8-newline` 去掉 `EF BF BD` 死代码前置；`pin-agreement` 子模块调用剥 `GIT_*` | （W1 批） | 2026-12-13 |
| [BUG-776](BUG-776-relative-path-guard-bypass-when-cwd-inside-bundle.md) | `cwd` 切入 `drt_<slug>/` 后 Critic / Method Editor 相对路径结合 `cwd` 校验 | `487b2ce9` | 2026-12-13 |
| [BUG-775](BUG-775-workspace-config-guards-miss-nonlead-and-defaults.md) | 全预设禁止裸写工作区根 `method-library.md` 与 `research-defaults.json` | `487b2ce9` | 2026-12-13 |
| [BUG-774](BUG-774-apply-patch-omitted-from-write-tools-and-post-execute.md) | `WRITE_TOOLS`、`toolWritePathsOf` 与 `post-execute` 全链路纳入 `apply_patch` | `487b2ce9` | 2026-12-13 |
| [BUG-773](BUG-773-apply-patch-leading-whitespace-bypasses-guards.md) | `patch-targets.ts` 对齐 DSH `parsePatch` 剪枝/heredoc/Move-to 封堵 P0 绕过 | `487b2ce9` | 2026-12-13 |
