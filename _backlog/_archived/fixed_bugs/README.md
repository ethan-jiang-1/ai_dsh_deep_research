# _fixed_bugs/ · 已修复缺陷卡

> 归档层宪章与容错速查 = [`../AGENTS.md`](../AGENTS.md)；冷史（已出树编号区间与永久守卫）见 [冷归档账本](../ledger.json)，按需还原正文：`pnpm backlog:history <BUG-NNN>`。
> 从 [`../../bugs/`](../../bugs/README.md) `git mv` 迁入；文件名不变、内容不重写。
> 编号规则唯一权威 = [../../bugs/README](../../bugs/README.md)（新号 = `max(活跃 bugs/ ∪ fixed/suspended 热窗 ∪ ../ledger.json watermark.nextBugIdFloor) + 1`，运行 `pnpm backlog:gc --next-bug-id`）；本表维护工作树热窗内已修卡，历史守卫路径由 `ledger.permanentGuards` 持续护卫。

| Bug | 标题 | 修复 commit | 日期 |
|---|---|---|---|
| [BUG-822](BUG-822-coach-watch-clean-end-deaf-coach-never-resubscribes.md) | `watchCoach` clean end 复位句柄与在途操作并给出失败回执 | （0.3.0 扫尾 C5 批） | 2026-12-16 |
| [BUG-823](BUG-823-mutation-watcher-clean-end-no-resubscribe-same-session.md) | `watchMethodLibraryMutations` clean end 在同会话在屏下自动去抖重订 | （0.3.0 扫尾 C5 批） | 2026-12-16 |
| [BUG-824](BUG-824-sidebar-shell-panel-trailing-row-dom-contract-drift.md) | `ResearchSidebarShell` 面板行补齐 `aria-describedby` 与 `.panelTrailing` DOM/CSS | （0.3.0 扫尾 C5 批） | 2026-12-16 |
| [BUG-813](BUG-813-cold-reconcile-no-longer-warms-projcache-and-misses-lower-format-rows.md) | 冷对账 miss 回落 `acceptLowerFormatVersion` 并校准 `folded` 日志/注释 | （0.3.0 扫尾 C4 批） | 2026-12-16 |
| [BUG-814](BUG-814-cold-snapshot-lastpromptat-counts-non-human-messages.md) | `coldSnapshotFromEvents` 过滤 `source.kind === 'user'` 对齐 `lastPromptAt` | （0.3.0 扫尾 C4 批） | 2026-12-16 |
| [BUG-852](BUG-852-fork-child-inherits-delivery-events-outclaims-and-duplicates-bookshelf-row.md) | `isSeeded`/rewind 继承会话让出认领、退入 `other` 且跳过 Teams | （0.3.0 扫尾 C4 批） | 2026-12-16 |
| [BUG-827](BUG-827-guards-cwd-get-vs-tool-ensure-drift-on-deleted-dir.md) | deleted `cwd` 时写守卫回退 `header.cwd` 对齐 0.3.0 `ensure()`（P0） | （0.3.0 扫尾 C3 批） | 2026-12-16 |
| [BUG-853](BUG-853-abort-results-count-into-failure-streak-circuit.md) | `ToolFailureStreakTracker` 排除 caller abort 类错误（`WorkflowTimeoutError` 仍计） | （0.3.0 扫尾 C3 批） | 2026-12-16 |
| [BUG-854](BUG-854-failure-streak-guard-check-lags-post-execute-in-parallel-dispatch.md) | `pre-execute` 在飞等清 + `execute` `finally` 即时记账，并发批当步触达熔断 | （0.3.0 扫尾 C3 批） | 2026-12-16 |
| [BUG-855](BUG-855-noncritic-identities-can-write-critic-owned-delivery-artifacts.md) | `[guard:artifact-owner]` 单调守护 critic 审查件与顶层 lead 交付族 | （0.3.0 扫尾 C3 批） | 2026-12-16 |
| [BUG-828](BUG-828-fetch-fallback-credential-env-fallback-violates-service-authority.md) | `resolveCredential` 对齐 vendor「服务在场即权威」，无值/空串不回落 env | （0.3.0 扫尾 C2 批） | 2026-12-16 |
| [BUG-829](BUG-829-fetch-fallback-endpoint-construction-skips-vendor-baseurl-guard.md) | `resolveFetchEndpoint` 复刻 `baseURL` parse/origin/userinfo 守卫防凭据外泄 | （0.3.0 扫尾 C2 批） | 2026-12-16 |
| [BUG-832](BUG-832-retry-closed-set-misses-invalid-tool-arguments.md) | `INVALID_TOOL_ARGUMENTS` 并入 `llm-deepseek` 重试集与 `STREAM_FAILURE_CODES` | （0.3.0 扫尾 C2 批） | 2026-12-16 |
| [BUG-833](BUG-833-fetch-fallback-closed-set-misses-web-fetch-transport-codes.md) | `fallbackForError` 改开集语义覆盖 `WEB_FETCH_*` 运输码并守住 `NEVER` 黑名单 | （0.3.0 扫尾 C2 批） | 2026-12-16 |
| [BUG-847](BUG-847-method-library-smoke-still-drives-removed-working-directory-tool.md) | `method-library-tool` 夹具迁移 0.3.0 `workingDirectory.set()` 并禁止已删工具 | （0.3.0 扫尾 C1 批） | 2026-12-16 |
| [BUG-848](BUG-848-stream-fault-smoke-composition-missing-deepseekauth.md) | `stream-fault.e2e` 补挂 `DeepSeekAuth` 与 `deepseek-official` 前置断言 | （0.3.0 扫尾 C1 批） | 2026-12-16 |
| [BUG-850](BUG-850-boot-composition-check-wipes-profile-patch-and-vacuous.md) | `boot-run-body.sh` 改 plain `--dump-config`、禁静默重建并备份恢复用户 patch | （0.3.0 扫尾 C1 批） | 2026-12-16 |
| [BUG-851](BUG-851-team-preflight-tdz-kills-real-model-team-lane.md) | `team-preflight` 消除 `isUnknownArray` 顶层 TDZ + 全 smoke AST TDZ 守卫 | （0.3.0 扫尾 C1 批） | 2026-12-16 |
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
| [BUG-812](BUG-812-playwright-enotdir-guard-red-prefix-bypass-and-ledger-unhashed-epoch-injection.md) | 浏览器缓存普通文件不再抛 `ENOTDIR`；历史 epoch 冻结、新 epoch 必须带哈希；留证正则加边界与注释锚定 | （W2 批） | 2026-12-13 |
| [BUG-793](BUG-793-staged-change-pairing-strips-git-index-file-env.md) | `staged-change-pairing` 保留 `GIT_INDEX_FILE`、隔离索引/部分提交真实检查 | （W1 批） | 2026-12-13 |
| [BUG-811](BUG-811-md-utf8-newline-skips-raw-invalid-utf8-and-pin-agreement-breaks-with-git-dir.md) | `md-utf8-newline` 去掉 `EF BF BD` 死代码前置；`pin-agreement` 子模块调用剥 `GIT_*` | （W1 批） | 2026-12-13 |
| [BUG-788](BUG-788-browser-entries-exit-1-instead-of-2-when-chromium-missing.md) | `playwright.ts` `BrowserPrerequisiteError` + 全浏览器入口缺 Chromium 统一 `NOT-RUN` exit 2 | （Wave 6 入口契约） | 2026-12-13 |
| [BUG-786](BUG-786-protocol-audit-skips-method-library-check-when-sha256-is-null.md) | `protocol-audit` 对 `kind=library`（含 `sha256=null`）核对库条目与四字段，非 `library` 禁带库字段 | `07515efb` | 2026-12-13 |
| [BUG-779](BUG-779-goal-a-quick-factual-readback-fails-silent-zone-audit.md) | `silent-zone-core` 增加 `quick_factual` 派工前单条有界约束回读豁免并钉住五重负控 | `07515efb` | 2026-12-13 |
| [BUG-787](BUG-787-lead-method-library-tools-missing-client-toolview-and-i18n.md) | `keys.ts`/`apply.ts`/`MethodLibraryToolCard` 接入 3 枚 Lead 工具卡 + 英文 `presentCall` | `d8fac807` | 2026-12-13 |
| [BUG-783](BUG-783-method-library-tool-lead-mode-deadlocks-without-session-projections.md) | `method-library-tool` 顶层 `inject` 收窄 `['tools']`，避免 headless `lead` 死锁 | `d8fac807` | 2026-12-13 |
| [BUG-782](BUG-782-official-method-guide-demo-heading-violates-library-syntax.md) | 示范方法名与 `method-library-guide.md` / locale 同源规范化为无括号名 | `d8fac807` | 2026-12-13 |
| [BUG-781](BUG-781-defaults-store-stale-after-lead-method-library-mutation.md) | `defaultsStore`、`watch-method-mutations.ts` 与 `MethodLibraryView` 写库联动刷新 | `d8fac807` | 2026-12-13 |
| [BUG-780](BUG-780-method-library-readback-runs-after-commit-no-rollback-and-cf-mismatch.md) | `mutateMethodLibrary` 锁内 `verify` 回滚、`provenance` `\p{Cf}` 剥除与本地日期 | `d8fac807` | 2026-12-13 |
| [BUG-785](BUG-785-defaults-context-conflict-silence-corrupt-drop-and-stale-cache.md) | `defaults/context` 多默认冲突显式警示、坏 JSON 保留库默认与 `ino`/`ctimeMs` 缓存 | `044e1ab9` | 2026-12-13 |
| [BUG-784](BUG-784-research-defaults-prompt-leaks-lead-hitl1-to-all-presets.md) | `host/assembly-preset.ts` 单源解析，`research:defaults` 仅注入 top-level `lead` | `044e1ab9` | 2026-12-13 |
| [BUG-776](BUG-776-relative-path-guard-bypass-when-cwd-inside-bundle.md) | `cwd` 切入 `drt_<slug>/` 后 Critic / Method Editor 相对路径结合 `cwd` 校验 | `487b2ce9` | 2026-12-13 |
| [BUG-775](BUG-775-workspace-config-guards-miss-nonlead-and-defaults.md) | 全预设禁止裸写工作区根 `method-library.md` 与 `research-defaults.json` | `487b2ce9` | 2026-12-13 |
| [BUG-774](BUG-774-apply-patch-omitted-from-write-tools-and-post-execute.md) | `WRITE_TOOLS`、`toolWritePathsOf` 与 `post-execute` 全链路纳入 `apply_patch` | `487b2ce9` | 2026-12-13 |
| [BUG-773](BUG-773-apply-patch-leading-whitespace-bypasses-guards.md) | `patch-targets.ts` 对齐 DSH `parsePatch` 剪枝/heredoc/Move-to 封堵 P0 绕过 | `487b2ce9` | 2026-12-13 |
| [BUG-778](BUG-778-pruned-bug-pointer-ignores-slug.md) | `ledger.json` `fixed_bug_hashes` 精确核对冷归档 slug 哈希并 fail-closed | `28fcb78f` | 2026-12-13 |
| [BUG-777](BUG-777-three-digit-bug-regex-breaks-bug-1000-pairing-and-liveness.md) | 全仓 BUG 编号/暂存配对正则统一收口为 `BUG-\d{3,5}` | `28fcb78f` | 2026-12-13 |
| [BUG-772](BUG-772-delivered-final-missing-still-shows-report-ready.md) | 终稿文件已不在盘的交付不再亮「报告已就绪」/不再占书架（可用性单一事实） | （单张） | 2026-12-09 |
| [BUG-771](BUG-771-delivered-rerun-still-shows-report-ready.md) | 交付后重跑：侧栏/圆点/胶囊同源显示「重跑中」 | （单张） | 2026-12-09 |
| [BUG-768](BUG-768-builtin-method-two-step-loop.md) | 内置方法一次点击直接进访谈 | （BUG-727…770 第五轮 P2 收口） | 2026-12-09 |
| [BUG-769](BUG-769-studio-meta-contrast-371.md) | 证据路径/TOC L3 小字对比度 | （BUG-727…770 第五轮 P2 收口） | 2026-12-09 |
| [BUG-770](BUG-770-defaults-select-clipped.md) | 项目默认 select 宽度 190px | （BUG-727…770 第五轮 P2 收口） | 2026-12-09 |
| [BUG-763](BUG-763-claims-filter-resets-on-view-switch.md) | 核查清单筛选跨视图保持 | （BUG-727…767 第五轮探索收口） | 2026-12-09 |
| [BUG-764](BUG-764-receipt-invalid-detail-missing.md) | delivered.json 非法/空/读失败明细 | （BUG-727…767 第五轮探索收口） | 2026-12-09 |
| [BUG-765](BUG-765-plan-invalid-detail-missing.md) | plan invalid/empty 明细 | （BUG-727…767 第五轮探索收口） | 2026-12-09 |
| [BUG-766](BUG-766-plan-invalid-contradictory-version-unknown.md) | plan 非法时移除矛盾「版本未知」 | （BUG-727…767 第五轮探索收口） | 2026-12-09 |
| [BUG-767](BUG-767-native-status-tab-clipped-390.md) | 390 EN 原生 Status 页签短标题 | （BUG-727…767 第五轮探索收口） | 2026-12-09 |
| [BUG-756](BUG-756-citation-open-resplits-report-to-287px.md) | 分屏引用同 pane 打开证据，不再压窄报告 | （BUG-727…762 第五轮探索 P1 批·收口） | 2026-12-09 |
| [BUG-753](BUG-753-header-pill-hover-promises-brief-opens-final.md) | 交付胶囊 hover 文案与点击目标一致 | （BUG-727…762 第五轮探索 P1 批·续） | 2026-12-09 |
| [BUG-755](BUG-755-readiness-invalid-v1-shown-as-missing.md) | readiness invalid 显示 parser 明细 | （BUG-727…762 第五轮探索 P1 批·续） | 2026-12-09 |
| [BUG-758](BUG-758-final-toolbar-en-tab-clipping-1024.md) | 终稿工具栏 1024 分屏用短标签 | （BUG-727…762 第五轮探索 P1 批·续） | 2026-12-09 |
| [BUG-759](BUG-759-status-view-switch-en-clipping-split.md) | EN 状态视图切换用 Progress/Graph | （BUG-727…762 第五轮探索 P1 批·续） | 2026-12-09 |
| [BUG-760](BUG-760-mobile-sidebar-last-row-under-footer.md) | 移动抽屉末行为 footer 留出空间 | （BUG-727…762 第五轮探索 P1 批·续） | 2026-12-09 |
| [BUG-761](BUG-761-hub-copy-path-clipped-390.md) | Hub「复制路径」按钮 390 不裁字 | （BUG-727…762 第五轮探索 P1 批·续） | 2026-12-09 |
| [BUG-762](BUG-762-status-root-horizontal-scroll-no-affordance.md) | 窄分屏状态根显示横向滚动条 | （BUG-727…762 第五轮探索 P1 批·续） | 2026-12-09 |
| [BUG-754](BUG-754-lens-drawer-buttons-same-accessible-name.md) | 透镜按钮 aria-label 带透镜名 | （BUG-727…757 第五轮探索 P1 批） | 2026-12-09 |
| [BUG-757](BUG-757-en-cockpit-locale-gate-red.md) | EN cockpit-locale 门禁 3/8→8/8 | （BUG-727…757 第五轮探索 P1 批） | 2026-12-09 |
