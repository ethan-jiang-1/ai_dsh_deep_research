---
topic: post-05-live-ui-audit-experiments
intent: 记录 E1–E5 实验查证、据此落地的结构性修复与验证结果，以及仍待口径/未复现、不动的项
---

# 实验与修复落地（2026-12-31 晚）

> 上级题名页：[README.md](README.md) · 首轮发现：[2026-12-31-findings-and-systemic-framing.md](2026-12-31-findings-and-systemic-framing.md)
> 触发：用户「没把握的先调查清楚后等有信心再动手，可以做实验，帮助你增加信心」。

## 0. 判定（实验后）

| ID | 结论 | 处置 |
|---|---|---|
| **F02** Recommended 后缀对账 | 真实 ask 往返 5/5 复现原 mismatch；候选归一 5/5 通过；改后 5/5 通过；e5 再跑 `hitl-answer` → **exit 0 意图对账通过** | **已修** |
| **F04** RUNNING 被当 TIMEOUT 唤醒 | 13:10 前缀重放 = `turnOpen=true / hitlPending=false / stalled=false`；`planAfterWatch(TIMEOUT)=wake`、`RUNNING=continue`；冻结时钟重放 `watch-run` 打印 `STATE: RUNNING` exit 0 | **已修** |
| **F10** gap 卡被当 CRITICAL | 去掉 6 张 gap 卡 → CRITICAL 5→0、MAJOR 22→9；改后真 bundle 113 证据 + 6 gap、CRITICAL 0 | **已修** |
| **F01** ps EPERM 误判 foreign | `ps` 在本沙箱 EPERM；`lsof -p 44504 -FpR` 得 R11822 → 11822 → 11770（owner），链上含 owner；改后 `run-driver up` 通过归属校验、真的开始停/重建；展开见 F13 | **根因已修**（余 F13） |
| **F05** 首帧 badge 写「未开始」 | 加 `firstReadLoading` 分支 + RTL 回归（红→绿） | **已修** |
| **F06** `idle` prop 死路径 | 传给 `StatusActivitySection`；`research-tabs` 既有断言改为「尚未开始研究活动」 | **已修** |
| F03 首次点会话行 10s 超时 | 新开 e5 实例首答：click **成功**（只中 F02）；未复现 | **不动**，观察 |
| F07 搜索把 covered run 也列「研究档案」 | 有测试钉死「搜索全量过滤」语义（`runs-view-ownership.spec`）→ 设计如此，非 bug；最多是 UX 建议 | **不动** |
| F08 全仓改动被算作已编辑 | vendor `workspace-changes` 有意 `git rev-parse --show-toplevel`（repo 根）→ 不是产品 bug，是 e2e 实例嵌在宿主仓的隔离边界 | **不动产品**；记边界 |
| F09 文案 | 「左卡」/两套版本号；待口径 | **不动** |
| F11 node-gate 预期红混实质红 | 修完 F10 后门 A 仍 RED（矩阵格 12 条）；仍待设计 | **不动** |
| F12 同文仍标「当前工作稿」 | 上一轮已裁；需产品口径 | **不动** |

## 1. E1–E5 实验

### E1 · Recommended 后缀真值表（`runtime/post05-ui-audit/e1-suffix.ts`）

- 取本轮 lead 的 4 个 `ask_user_question` call：3 题 HITL1（3 题）、计划确认（1）、HITL2（1）；
  1 个 call 是 HITL2 第一次被 guard 拒的（`timeout:-1` 没传）→ 无 answer 批，是预期负样本。
- 修前：`intentReconcile({pick:'recommended'})` 对 5 道有批的题**全部** mismatch，expected 含
  ` (Recommended)`、landed 不含 —— 与 13:06 现场一致。
- 候选归一（镜像 vendor `parseRecommendedLabel` + `submittedLabel` 两个分支）：**5/5 通过**。
- 合成边界 7 例（英/中后缀、无后缀、小写 recommended、尾部空白、撞名）全部通过。
- 改后重跑：5/5 全 true，`mismatches=0`。
- 附带：`intentReconcile` 修之后旧的 synthetic fixture `定稿（Recommended）` 必须换成真 UI 的 `定稿`；
  已同步改；新增「撞名时保留后缀」的负控。

### E2 · 状态前缀重放（`runtime/post05-ui-audit/e2-state-replay.ts`）

- 把本轮 session log 截到 seq 219（13:10:43.969，刚好在「继续」splice seq 220 之前），用
  `encodeSessionLog` 写临时 zstd log，`runStateOf({..., now: 13:10:43.970})`：
  `turnOpen=true`, `hitlPending=false`, `health.stalled=false`, `runSettled=false`。
- 同一时刻：`planAfterWatch('TIMEOUT') → wake`（旧链），`planAfterWatch('RUNNING') → continue`。
- 改后把 `outDir` 的 prefix 放进假 `DSH_HOME`（组 `g`），用 `--import` 的假时钟
  （`fake-clock.mjs`：从 1798693843969 起走）重跑 `watch-run --timeout-min 0.05` → 它打印
  `STATE: RUNNING（观察窗到点，turn 仍开着且未 stall——继续盯，不唤醒）`、exit 0。
- 结论：只要 watch-run 把「到点仍 turnOpen 且未 stalled」叫 RUNNING 而不是 TIMEOUT，run-e2e
  的 `continue` 分支就自然不再 wake；wake 预算留给真 `stalled` / `turnOpen=false` 的。

### E3 · gap 卡与 evidence-audit（`runtime/post05-ui-audit/e3-findings.ts`）

- 原：119 份 evidence · CRITICAL 5 · MAJOR 22 · INFO 77。
- 试验 A：把 bundle 复制到 tmp、删掉 6 张 `isGapCardText` 为真的卡 → 113 份、CRITICAL 0、MAJOR 9；
  MAJOR 9 = 8 条 `重复 source_url` + 1 条 `仅域名可溯源`（与 gap 无关的既有项）。
- 试验 B（代码）：`evidence-audit-core` 入口用 `isGapCardText(raw)` 直接 `continue` 并把 gap
  另计 `gapCards`；真 bundle 输出 113 / gapCards 6 / CRITICAL 0 / MAJOR 9 / INFO 77。
  新增单测：gap 卡不进 findings、不算 evidence、report 多一行「缺口卡 1 份」。
- 复跑 `evidence-audit --write` 更新 `audit.md` 后，`node-gate` 只剩 **门A RED**（矩阵格），
  不再有「audit.md CRITICAL 5」那句——F11 还留着。

### E4 · ps EPERM 的 lsof 回退（`runtime/post05-ui-audit/e4-ps-eperm.ts`）

- 同进程实测 `spawnSync('ps')` → `EPERM`；`lsof -p 44504 -FpR` → `p44504\nR11822`；
  沿 R 链：44504 → 11822 → 11770(= `run-driver.pid`) → 1 → 归属为真。
- 改后 `run-driver up`：
  - 通过了 `stopChannelForRebuild` 归属校验，打印 `已停 pid 44504（SIGTERM）；重建 profile 镜像…`；
  - 重建完成、boot-run 起 web……然后在 `startOwnedChannel` 的既有 120s「启动超时」处被收束（exit 2）；
  - 紧接着同一条 `run-driver up` 再跑一次 → **exit 0**，浏览器面全绿。
- **F13（E4 新见，未修）**：`startOwnedChannel` 的 120s 启动总预算把「profile 重建 + 冷启」
  一起算；文档明说冷重建 ≈2–3 min，实测首次自愈正是 120s 到点才被 cancel（`run-driver-boot.log`
  停在 `boot web…`，随后 `start-channel: cancelled by SIGTERM`）。第二次（镜像已重建）即成功。
  → F01 的归属误判已解，但「一条 `up` 自愈完成」这个承诺还差这一环；需单独定 120s 怎么改
  （只延长，还是把 rebuild 与 boot 的预算拆开；未拍板不动）。

### E5 · F03 未复现（`runtime/post05-e5-*`）

- 新实例 `post05-e5`，quick_factual 短题：`run-e2e` 的第一次 `hitl-answer` **没有超时**，直接
  走到盘侧复核 3/3（随后仍因 F02 旧链 exit 1；当时还没打补丁）。
- 所以 F03 仍是「1 次先验、未复现、缺完整 call log」。没有动代码；若要继续查，先给
  `hitl-answer` 打全 Playwright error string（现在截 90 字符）再造一张真 HITL1。
- 同时用打了 F02 补丁的 `hitl-answer` 在 e5 的 HITL2 上复跑：`意图对账通过——answer 批与
  pick=recommended 逐题一致`，exit 0 → lead 写出 v1、present、`RUN-SETTLED`（state 见
  `runtime/post05-e5-watch.log`）。这是 F02 修复后的**第二次真运行**验收。

## 2. 改了什么（工作树，未 commit）

- `checks/lib/channel/ask-drive.ts`：新增 `submittedOptionLabel()`（vendor submittedLabel 同义），
  `intentReconcile` 的 expected 走它；`tests/run/channel/ask-drive.spec.ts`：改旧 fixture + 2 个新测试。
- `probes/analyze/watch-run.ts`：到点先看 `turnOpen && !stalled` → `STATE: RUNNING` exit 0；
  更新头注。`checks/lib/channel/run-e2e.ts`：`planAfterWatch('RUNNING')=continue`；
  两处 tests。`probes/INDEX.generated.md` 随头注重生成。
- `checks/lib/gates/evidence-audit-core.ts`：gap 卡 `isGapCardText` → 不算证据清点、不进四组对账；
  新增 `gapCards` stat + report 一行；`tests/run/gates/evidence-audit.spec.ts` 新测。
  真 bundle 的 `audit.md` 用新代码重写（CRITICAL 0）。
- `tools/channel/run-driver.ts`：`parentPidOf` 在 ps 读不到时用 `lsof -p PID -FpR`；
  `checks/lib/channel/run-channel.ts` 新纯函数 `parentPidFromLsofOutput()`；
  `tests/run/channel/run-driver-contract.spec.ts` 新测。
- `packages/deep-research-pack/src/client/research-status/internal/ResearchStatusTab.tsx`：
  `firstReadLoading = scanStarted && !scanSettled && face === null` → badge 用 `t('reading')`；
  `StatusActivitySection` 补传 `idle={focusPhase === 'idle'}`；
  `tests/cockpit/client/research-tabs.spec.ts` 的旧断言改「尚未开始研究活动」；
  新 RTL 测试（`status-feed-behavior`）验证首帧 loading 徽标。
- generated：`docs/reference/*.generated.md`、`_dist/*`（`pnpm docs:gen` / `export-dist` 之后）；
  `_backlog/research/README.md` 的新研究题目录用 `git add -N` 标 intent-to-add（md-links 门禁要求
  链接目标被 git 跟踪）。

## 3. 验证结果（本地，2026-12-31 16:25 左右）

- `npx vitest run` 6 个受影响 spec 文件：**6 files / 170 tests pass**。
- 全量 `pnpm test`：**383 files / 3555 tests**，3554 pass + 1 fail；唯一失败是
  `tests/cockpit/client/defaults/defaults-store.spec.ts` 的 wall-clock 断言（followCount 5 vs 6），
  单文件重跑 18/18 pass → 记作既有 wall-clock flake（非本次改动；本轮未动 defaults）。
- `pnpm typecheck` exit 0；`pnpm verify` 全绿（md-links / pack-lint / dist-tarball 等修完后）。
- 真数据：`evidence-audit` on `drt_cb-policy-2025` → exit 0（CRITICAL 0）；`node-gate` 仍门A RED
  （F11，不动）。
- 真自愈：修后 `run-driver up` 首次因 120s 超时收束，重跑 exit 0（F13 未修）。
- e5 全链：修后 `hitl-answer` exit 0 → `RUN-SETTLED`；e5 的 evidence-audit = 5 份 / CRITICAL 0；
  node-gate 门A仍 RED（该 quick 场属另一组 matrix/audit.md 缺口，不在本轮）。
- **没有重跑 post05-ui 的完整 2 小时 run**（已用 e5 的 HITL2→settled 与 E2 replay 验证修复语义）。

## 4. 不动清单（等用户定）

- F03：缺完整 call log；只在再出现时补诊断。
- F07：有测试钉住「搜索全量」语义；只是 UX 可读性，不上升为 bug。
- F08：上游 `workspace-changes` 是 repo 根级；要改只能改 e2e 实例位置或产品作用域（另议）。
- F09 / F11 / F12：文案/语义/门禁设计未拍。
- F13：新见 120s 启动预算，需定改法。

## 5. 双轴审核回执（2026-12-31）

- **Standards 轴**：1 硬性 — 新增的 `run-driver-contract` 测试用 `readFileSync` 源码正则断言（违 RS2）
  → 删掉两行 source-regex，只留 `parentPidFromLsofOutput` 的纯函数断言。
  2 个 judgement — ① `firstReadLoading` 与 businessBrief 的 loading 谓词重复 → 提一份、useMemo 复用；
  ② 镜像 vendor `submittedLabel` 的归一 helper 仍是一份副本（vendor TSX、未导出）→ 注释钉来源与语义，
  用例覆碰撞分支。未改。
- **Spec 轴**：3 个 partial → F04 补 `UNREADABLE`（不 wake）+ 到点边界再判 HITL/SETTLED；F05/F06 加
  `loading` prop 让首帧不再落「尚未开始研究活动」；F02 的 recommended 检测也改用同一 suffix 正则
  （中文「（推荐）」不再 fallback 首项）。**验收仍未完全满足**：没有重跑一条从 HITL1 起的
  `run-e2e` 整链到 exit 0（e5 只验了修后 HITL2→settled）；E2 的 watch-run RUNNING 路径仍住 runtime 复放，
  未进 pnpm test。此两项如实记为未覆盖。
- 复验（审查修改后）：6 个受影响 spec **171 tests pass**；`pnpm typecheck` / `pnpm verify` 全绿；
  export-dist 重出。全量 `pnpm test` 两次各遇 1 个与本次改动无关的 wall-clock flake（defaults-store
  followCount、mcp BUG-945 elapsed>5s），**各自单文件重跑均全绿**；余 3555/3556 pass。
