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

## 活跃列表

（2026-12-23 classics 第六轮探索〔RE-51 × RE-31 全仓深扫 + 第五轮修复复审〕：BUG-1079–BUG-1134 共 56 张〔P0×7 + P1×49〕；来源 contract 49 / toolchain 7；全部活跃 `排查中`，用户直派先报不修。）

（2026-12-22 classics 第四轮探索：BUG-945–BUG-995 共 51 张〔P1×32 + P2×19〕；来源 contract 39 / audit 10 / toolchain 2；已修入库 51 张：945–995；余 0 张活跃，用户 2026-12-22 直派全面修复。）

（2026-12-20 第一轮 classics 探索批：BUG-856–BUG-888 共 33 张〔P0×11 + P1×22〕；来源 contract 19 / audit 9 / toolchain 5。已修入库 33 张：856–888；余 0 张活跃，用户 2026-12-20 直派全面修复。）

（2026-12-21 classics 第三轮探索：BUG-910–BUG-944 共 35 张〔P1×16 + P2×19〕；来源 contract 26 / audit 6 / toolchain 3；已修入库 35 张：910–944；余 0 张活跃，用户 2026-12-21 直派全面修复。）

（2026-12-22 classics 第五轮探索〔post-MCP-V2 全仓深度扫描，C1–C8〕：BUG-996–BUG-1078 共 83 张〔P0×11 + P1×72〕；来源 contract 67 / audit 15 / toolchain 1；已修入库 83 张：996–1078〔Wave 0 `dfbf98dc` / Wave 1 `c817efda` / Wave 2 `d853401d` / Wave 3 `4be352fe`〕；余 0 张活跃，用户 2026-12-22 直派全面修复。）

| 编号 | 严重级 | 来源 | 标题 | 状态 |
|---|---|---|---|---|
| [BUG-1079](BUG-1079-evidence-matrix-proto-pollution-crash.md) | P0 | contract | foldEvidenceMatrix 原型键污染 JS 内建函数并硬崩溃 | 修复落地 |
| [BUG-1080](BUG-1080-guards-dangling-symlink-resolve-collapse.md) | P0 | contract | resolvePhysicalAbsolute 对悬垂相对 symlink 调 path.resolve 词法折叠绕过 method-library/defaults 守卫 | 修复落地 |
| [BUG-1081](BUG-1081-guards-policy-raw-json-parse-bypass.md) | P0 | contract | guards/policy.ts 三处裸 JSON.parse 绕过 parseStrictJson（claims.json/protocol.json 重复键走私） | 修复落地 |
| [BUG-1082](BUG-1082-settings-write-lockless-fallback-aba.md) | P0 | contract | writeSettings 锁超时/悬垂锁 symlink 时静默无锁覆写 + ABA 误删新锁（BUG-1020 未闭环） | 修复落地 |
| [BUG-1083](BUG-1083-mcp-abort-vs-reply-race-orphan-worker.md) | P0 | contract | MCP abortJob 与 reply_question 竞态导致孤儿 SDK worker 失控且任务永久写死 aborted | 修复落地 |
| [BUG-1084](BUG-1084-port-reclaim-cross-repo-sigkill.md) | P0 | toolchain | port-reclaim 忽略 repoRoot/homeDir 跨仓误杀日用 DSH/Node 且缺少 pid > 1 守卫 | 修复落地 |
| [BUG-1085](BUG-1085-export-handoff-forbidden-regex-bypass.md) | P0 | toolchain | export-handoff 禁入正则漏放 research-workspace/drt_* 与 sessions 直子目录 | 修复落地 |
| [BUG-1086](BUG-1086-markdown-mask-list-quote-and-tab-fence.md) | P1 | contract | markdown-mask 漏遮罩列表内嵌套引用 `- > ``` ` 与 `\t` 缩进续行围栏 | 修复落地 |
| [BUG-1087](BUG-1087-raw-json-parse-duplicate-key-cluster.md) | P1 | contract | pack 与 mcp 多处权威 JSON 解码器仍使用裸 JSON.parse（重复键走私与 revision 1e100） | 修复落地 |
| [BUG-1088](BUG-1088-doctor-untrimmed-dsh-home-and-workspace.md) | P1 | contract | doctor 未 trim DSH_HOME 与 DEEP_RESEARCH_WORKSPACE，与 startup/settings 解析分裂（BUG-1019 未闭环） | 修复落地 |
| [BUG-1089](BUG-1089-credentials-status-bom-flow-map-backslash.md) | P1 | contract | doctor credentials-status 对 BOM 版 version:1 误报 FAIL、漏认 YAML flow map refs、尾反斜杠断引号 | 修复落地 |
| [BUG-1090](BUG-1090-method-library-incomplete-nfc-normalization.md) | P1 | contract | method-library 多处漏做 Unicode NFC 归一化，macOS NFD 方法名删/设默认必报 ML_READBACK_MISMATCH（BUG-1033 未闭环） | 修复落地 |
| [BUG-1091](BUG-1091-safe-workspace-file-path-dangling-parent-unc.md) | P1 | contract | safeWorkspaceFilePath 在 ENOENT 时跳过悬垂父目录 symlink 且放行 Windows UNC / 盘符相对路径（BUG-1000 未闭环） | 修复落地 |
| [BUG-1092](BUG-1092-session-id-allows-encoded-slash.md) | P1 | contract | sessionFileOf 与 parseEvidenceAddress 允许 sessionId 内含 %2f/%5c | 修复落地 |
| [BUG-1093](BUG-1093-hitl-fold-vs-projection-empty-call-id-split.md) | P1 | contract | hitl-fold 将空 callId ask_user_question 判为永久 pending，与 research-projection 分裂（BUG-1056 残留） | 修复落地 |
| [BUG-1094](BUG-1094-is-fallback-safe-public-host-noncanonical-ipv4.md) | P1 | contract | 导出辅助函数 isFallbackSafePublicHost 对非规范 IPv4（0177.0.0.1/127.1/0x7f.0.0.1）返回 true | 修复落地 |
| [BUG-1095](BUG-1095-bundle-path-fail-open-and-clean-room-shell.md) | P1 | toolchain | bundle-path realpath 失败 fail-open、..foo 误判越界、clean-room wrapper 未转义 bash 变量 | 修复落地 |
| [BUG-1096](BUG-1096-doctor-patch-regex-and-defaults-cli-delimiters.md) | P1 | contract | doctor expectedPackRowsOf 未锚定且吞双引号；defaults 命令仅认空格并允许重复/超大 revision | 修复落地 |
| [BUG-1097](BUG-1097-source-tier-breakdown-drops-unknown.md) | P1 | contract | sourceTierBreakdownOf 将 unknown 剔出分母，90% 未分级时虚报 100% 一手源 | 修复落地 |
| [BUG-1098](BUG-1098-evidence-matrix-hides-empty-cards.md) | P1 | contract | foldEvidenceMatrix 存在损坏空卡（emptyCards > 0）仍报 state: ok，QualityRadar 静默隐藏 | 修复落地 |
| [BUG-1099](BUG-1099-claims-verdicts-stale-r1-on-corrupt-r2.md) | P1 | contract | verdicts-r2.json 损坏/截断时 UI 仍显示 r1 绿灯 supported 标签与统计 | 修复落地 |
| [BUG-1100](BUG-1100-claims-verdicts-sparse-round-and-dup-id.md) | P1 | contract | readLatestVerdicts 无 list() 回退遇缺 r2 即 break 丢弃 r3，且同文件重复 claim_id 静默后值覆盖 | 修复落地 |
| [BUG-1101](BUG-1101-runs-catalog-path-only-and-invalid-receipt.md) | P1 | contract | scanRunsCatalog 对 path-only 已删终稿仍报 delivered，且将损坏 delivered.json 静默降级为 in_progress（BUG-1055 未闭环） | 修复落地 |
| [BUG-1102](BUG-1102-header-pill-stale-delivered-leak.md) | P1 | contract | ResearchHeaderPill 切换 bundle/损坏回执/删终稿后不清零 diskDelivered，持续亮绿「已交付」 | 修复落地 |
| [BUG-1103](BUG-1103-status-feed-dangling-root-final-and-gap-cards.md) | P1 | contract | useStatusFeed 对根 final.md 误报 danglingReceipt、将 gap 卡计作 empty，嵌入图忽略 finalMissing | 修复落地 |
| [BUG-1104](BUG-1104-graph-feed-cross-bundle-stale-plan-diff.md) | P1 | contract | useGraphFeed 切换同含 plan/v1.md 的 bundle 时残留旧 snapshotPlan，渲染跨 bundle 伪 planDiff | 修复落地 |
| [BUG-1105](BUG-1105-claims-audit-view-remount-clobbers-filter.md) | P1 | contract | ClaimsAuditView 侧栏重挂时重置 userOverrodeRef 并覆写父组件受控 claimsFilter | 修复落地 |
| [BUG-1106](BUG-1106-final-tab-html-blocked-and-cross-session-link.md) | P1 | contract | ResearchFinalTab 在 displayed 为空时阻断合法 HTML 视图，且放行跨会话 dsh-resource:// 证据链接 | 修复落地 |
| [BUG-1107](BUG-1107-citation-hover-async-retry-race.md) | P1 | contract | CitationHoverLayer 缺请求序列号，慢请求 #1 晚于重试 #2 返回时覆写最新预览 | 修复落地 |
| [BUG-1108](BUG-1108-mcp-cross-surface-projection-drift.md) | P1 | contract | MCP artifacts/service 与 domain 跨面分裂：summary 取陈旧稿、final symlink 遮蔽旧版、混拼活/持久化态、evidence symlink 报 ok | 修复落地 |
| [BUG-1109](BUG-1109-guards-post-execute-streak-restore-race.md) | P1 | contract | post-execute block 恢复 priorStreakOnSuccess 遇 guard/abort 仍清零、并发下双倍叠加，且漏检 str_replace_editor/multiedit（BUG-1009 未闭环） | 修复落地 |
| [BUG-1110](BUG-1110-guards-artifact-owner-misses-question-protocol.md) | P1 | contract | artifactOwnerRestriction 未锁定 question.md/protocol.json/delivered.json，worker 可篡改绕过 Critic 与 HITL2 门 | 修复落地 |
| [BUG-1111](BUG-1111-method-library-tool-skips-composed-preset.md) | P1 | contract | method-library-tool.requireAuthorizedSession 漏调 agentPresets.composedPreset(agent.ctx)，与守卫身份判定分裂 | 修复落地 |
| [BUG-1112](BUG-1112-node-gate-cross-ws-and-hitl2-question-bypass.md) | P1 | contract | 第 5 轮跨工作区漏修 + approvalLabelOf 将「定稿吗？/是否定稿/待定稿/finalize?」误判为批准定稿 | 修复落地 |
| [BUG-1113](BUG-1113-delivery-gate-and-review-contract-waivers.md) | P1 | contract | node-gate-delivery-gate 否定句误豁免 Gate A1；review-contract 存在旧表回退、未遮罩脚注与历史轮豁免 | 修复落地 |
| [BUG-1114](BUG-1114-verdict-audit-dup-json-backslash-reparse.md) | P1 | contract | verdict-audit-core 裸 JSON.parse、claim.evidence 漏防反斜杠与 symlink、raw-reparse 放行重复 ID 与额外撤回字段 | 修复落地 |
| [BUG-1115](BUG-1115-evidence-audit-undefined-callid-poison.md) | P1 | contract | evidence-audit-core 中 undefined callId 碰撞污染 webChunks，击穿反自证边界 | 修复落地 |
| [BUG-1116](BUG-1116-provenance-orphan-downgrade-and-raw-json.md) | P1 | contract | provenance 孤儿记录将 MAJOR 降级为 INFO、裸 JSON.parse 拒合法 BOM 且放行空/javascript URL | 修复落地 |
| [BUG-1117](BUG-1117-schema-scan-case-cross-bundle-prose-bypass.md) | P1 | contract | schema-scan-core 忽略小写指令文件名、漏扫 `](../drt_...)`、漏 `file:///Users/...`，且散文误过 readiness 检查 | 修复落地 |
| [BUG-1118](BUG-1118-secret-scan-symlink-and-path-hygiene-empty.md) | P1 | contract | secret-scan 跟随 final/ symlink 或 ENOTDIR 崩溃；path-hygiene 空语料 exit 0 且漏小写 /users/ | 修复落地 |
| [BUG-1119](BUG-1119-run-accept-receipt-silent-zone-gaps.md) | P1 | contract | run-accept/run-receipt 存在未锚定 CRITICAL 正则、--sessions 参数碰撞、裸 readFileSync、漏 BOM；silent-zone 空白/BOM 前导绕过 | 修复落地 |
| [BUG-1120](BUG-1120-write-boundary-cquote-secrets-vendor-case.md) | P1 | toolchain | pre-commit write-boundary 被 C 转义文件名绕过、漏常见私钥/凭据文件、vendor/dsh 大小写敏感与缺失静默 | 修复落地 |
| [BUG-1121](BUG-1121-mcp-sdk-runner-delivered-bypasses-idle-gates.md) | P1 | contract | SdkResearchRunner 在 deliveredPath !== null 时跳过全部 4 道 idle 安全门，FAIL/报错仍标 delivered | 修复落地 |
| [BUG-1122](BUG-1122-mcp-hitl-resolver-negation-and-broad-regex.md) | P1 | contract | hitl-resolver 否定词遗漏叠加 description 回退与宽泛正则，auto_all 会反向误选定稿/暂缓 | 修复落地 |
| [BUG-1123](BUG-1123-mcp-hitl-mixed-card-and-negated-recommended.md) | P1 | contract | hitl-resolver 混合卡仍自动应答敏感澄清子题，且 BUG-1078 残留漏掉 isn't recommended 等否定 | 修复落地 |
| [BUG-1124](BUG-1124-mcp-resources-bypass-report-not-ready.md) | P1 | contract | MCP Resources 仍放行 5/7 未就绪工件且无警示横幅（BUG-1072 未闭环） | 修复落地 |
| [BUG-1125](BUG-1125-mcp-multiselect-and-smuggled-args.md) | P1 | contract | assertSelectedLabelsAllowed 未校验 multiSelect: false，且 use_recommended/abort/JSON 工件静默丢弃多余参数 | 修复落地 |
| [BUG-1126](BUG-1126-mcp-http-server-body-timeout-close-hardening.md) | P1 | contract | http-server 存在 NaN maxBodyBytes 失效上限、Slowloris 无超时、413 连接未关、header 原样透传与 close() 竞态 | 修复落地 |
| [BUG-1127](BUG-1127-mcp-bootstrap-profile-traversal-and-symlink.md) | P1 | contract | bootstrap.ensureSdkProfile 未校验 profileName 路径穿越，cpSync 保留 symlink 直进 dsh --patch；tar 无超时 | 修复落地 |
| [BUG-1128](BUG-1128-run-lock-takeover-race-and-unsafe-release.md) | P1 | toolchain | run-lock 接管两步非原子竞态可双进临界区，releaseRunLock 在 owner.json 短暂不可读时误删他人锁 | 修复落地 |
| [BUG-1129](BUG-1129-method-library-lock-finally-mask-and-reclaim-race.md) | P1 | contract | method-library-io finally 无保护调 inspectLockFile 吞掉主异常/返回值，.reclaim 抢占仍有并发删新锁窗口 | 修复落地 |
| [BUG-1130](BUG-1130-mcp-sdk-and-stdio-client-hang-oom-leak.md) | P1 | contract | sdk-client 断管挂死 30 分钟、exit 早于 close、id:null 误判请求、无界缓冲与仅杀直系 PID；stdio-client notify 抛错 | 修复落地 |
| [BUG-1131](BUG-1131-run-dashboard-xss-proto-and-stale-token.md) | P1 | toolchain | run-dashboard HTML 未转义 XSS、javascript: URL、Invalid Date 崩溃、原型 in 污染与过期 web.log token | 修复落地 |
| [BUG-1132](BUG-1132-session-log-fallback-zstd-bomb-and-fake-completed.md) | P1 | contract | session-log-fallback 解压 Zstd 无上限可 OOM、turn/end 丢错误并伪造 completed、首行 BOM 丢事件 | 修复落地 |
| [BUG-1133](BUG-1133-fetch-fallback-api-key-validation-and-budget.md) | P1 | contract | fetch-fallback 缺 normalizeApiKey trim/CRLF 校验、单次调 3 次 resolve、未约束 totalBudgetMs > localTimeoutMs | 修复落地 |
| [BUG-1134](BUG-1134-export-dist-partial-publish-and-lock-blackbox-gaps.md) | P1 | toolchain | export-dist 打包/清单失败仍覆写 _dist 元数据且误删 .github；session-lock-scan 部分报错 fail-open；dev-blackbox 脱敏漏项 | 修复落地 |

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
