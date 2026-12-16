---
name: running-a-research-run
description: Use when starting, babysitting, or resuming a deep-research run — boot the run channel, drive HITL1, hold silence until delivery, read the observation dashboard, and land the finished bundle as a drt_ directory.
---

# 跑一次研究 run

本技能是 **guidance，不是 checklist**：按实际 diff 与风险选择动作，完成判据在各步末；相关技能：[`.agents/skills/adding-a-research-role`](../adding-a-research-role/SKILL.md)。

run 的操作面是**文件 + 会话通道**，不是代码。启动器、观察面、交付落位的细则在
[guides/run-ops.md](../../../docs/guides/run-ops.md)；本技能给顺序与判断点。

## 1. 开跑前

- 题面：一次调研 = 一个 run bundle（`research-workspace/drt_<slug>/`）。同名/前缀相关
  bundle 已在（**含 `archive/` 归档**，同手册立项预检）→ 先问用户，不擅自另起（bundle 身份 = 方向契约）；
- **开跑前先扫未归档 run**：`research-workspace/drt_*/`（`archive/` 除外）——根目录下**每个** bundle
  都要报出来，分两类：(a) 无 `final/` 或 `review.md` 不是 `readiness: PASS` = 在飞 → 问**接续它还是
  新开**（接续做法 = §3）；(b) 有 `final/` 且 PASS = 交付线已在盘但未归档 → 问**先归档再新开，还是
  补研究**。两类都带 slug + mtime，**都不自己挑**；
- **端到端试跑不是用户真 run**：用 `node tools/channel/run-e2e.ts`——它在
  `runtime/instances/<name>/{home,workspace}` 隔离实例里跑完整 run；**不要**为测试往
  `research-workspace/` 建 `drt_*` 或往 `harness-home` 写测试会话（口径 = [runtime-layout](../../../docs/contracts/runtime-layout.md) §3）
- 起通道：**`node tools/channel/run-driver.ts up`**（起/复用通道 → 验浏览器面 → 打印呈交块；exit 0 = 可呈交 /
  1 = 红不得呈交 / 2 = 未跑）。它内部就是 `bash tools/channel/boot-run.sh`（幂等：组合校验 → 漂移检测 →
  boot web（`DSH_RUN_PORT`，缺省 3083）→ 仪表盘）+ `cdp-probe --open-status`。**呈交纪律 = 先自跑
  自修（红了当场修）+ 验浏览器面全绿，才把 URL 交给用户**（正本 = guides/run-ops.md §0 启动请求的呈交纪律）。
  **代理在 harness 里代跑** = `source tools/env.sh && node tools/channel/run-driver.ts up`（`bash` 工具，仓根
  `workdir`）；只用默认 **`workspace-write`**，**禁止** `sandbox_permissions: danger-full-access`——隔离
  `DSH_HOME` 在仓内 `runtime/harness-home/`，不需要宿主全权；误申会弹出与任务无关的全权审批。用户说
  「启动/重启/起一下插件」= 当轮已授权（[dev-loop.md §0](../../../docs/guides/dev-loop.md)），**不得**再向用户要
  「批准启动」；沙箱仍拒时才按 dev-loop §0 用最窄升权，红了自修后重跑同一条。
  通道已在飞时 `up` 直接复用不另起；只想重验面 = `node tools/channel/run-driver.ts probe`。
  **启动加速（边界不变）**：boot-run 默认用 vendor **构建产物** `lib/bin.js`（≈3s；`DSH_RUN_RUNTIME=source`
  退回 tsx 源码 ≈13s），仍是同一条 `dsh --profile` 启动面；`up` 对同一 pack 源 + 同一 runtime 构建的最近
  GREEN 在 30 分钟内复用（**冷启动也命中，≈10s**；命中前做 HTTP 就绪检查；`--force-probe` 强制真验），
  缓存只存 GREEN（正本 = guides/run-ops.md §0）。
  **冷启动按三分支走**（正本 = guides/run-ops.md §0）：通道活 + 镜像一致 → 复用（缓存 ≈1s / 首验 ≈15s）；
  host 漂移（活/死都一样）→ `up` **自愈**：在飞守卫（5 分钟内写过且回合未收口）放行就自己停通道
  （SIGTERM → 等进程退出与所有权交还 → 超时才 SIGKILL）、重建 profile 镜像、同一条启动面同端口重起，
  交新 URL（≈2–3 min，不是卡死）；守卫指出在写回合 → 照它打印的一条 `up --rebuild` 放行；
  client/文档漂移不重启（`--sync-mirror` 热载）。**不要手搓 kill + rm -rf**——那是命令还没做完的时代。
  **exit 0 的唯一交付物 = 呈交块里的 URL（含 token）原样交给用户**，不是"起好了"；**exit 1 的红先看 checks 与最近 verdict 历史**，再用人话判据（preset 四角色 +
  右栏「研究状态」页签）复核插件——先分清是探针判据还是插件没挂上，再动手；
  环境不变式：隔离 dev home（`DSH_DEV_HOME` 可换，绝不用日用 `~/.dsh`）+ 与用户安装同形的载入路径
  （CLI 建 profile → `plugin add file:<tgz>` → `dsh --profile`；差异以 tools/README parity 表为准）；
  **启动次序不得重排**：profile → plugin add（roster，成员变更必须重启）→ `dsh --profile` 起 web →
  工作区/会话；缓存与探针只跳过重复验证，不跳过任何一步（正本 = guides/run-ops.md §0）。
  **不许自创**：不手起 `dsh --profile deep-research`、不重复 `--from-default-profile`、不手写 roster、
  roster 变更不跳过重启；
  改了 pack 文本（persona/skill/手册）必须重启通道——**web 进程缓存 boot 时的文本**；
- 观察面两处、同一折算：`node probes/analyze/run-dashboard.ts --latest --out <html>`（或 `--watch`，
  多场扫描的 HTML 投影）与 GUI 右栏「研究状态」页签（会话内实时：步骤条 + HITL 挂起横幅 +
  活标题「研究状态 · ⏳ 等你拍板」）——"这次 run 是否在等我"两处答案一致。

## 2. 只有两个人机交互点

**HITL1（立项对齐，两段卡）**：lead 先问三问（研究类型/深度/口径）；答案落稿、
question.md + topics.md 定稿后**再发计划确认卡**（≤200 字计划要点：按计划开跑〔推荐〕/
修订计划〔意见附加〕/ 放弃；quick_factual 豁免第二段）——拍板与修订意见逐字落
§Decisions 后开工；跳卡 = 诚实降级，journal 立项行记账缺席。
**HITL2（交付审阅）**：lead 呈 review 结论 + 交付稿，用户拍板（定稿 / 补研究 / 改形态）。

**超时语义（0.2.0 timed ask-user，600s）**：ask 挂起 600s 未答 → 工具返回 pending，**问题保持
可答**（横幅仍在——hitl-fold v5 把 timed 超时仍判挂起），lead 可继续有用工作但不把沉默当拍板；
你之后随时可答，答复作为新消息唤醒会话。**不是**按推荐项自动落定。

两点之间**静默自主**：不问"要不要继续"、不汇报中间进度、不等确认。中途用户主动发消息
→ 直接回答，但不改变既定方向与分派。

用户不在场时，交互点由代理**模拟**并显式标注"代理模拟"——记进 bundle 的
`question.md` §Decisions 与 `journal.md`，不隐去。

## 3. 中断与恢复

- 挂起回合（等 HITL）在通道重启后**原样保留**（无终局化补写——2026-10-05 实测：杀通道
  + 重启，日志事件数与内容不变，无 turn/end / end-seed；BUG-009 卡正本）；恢复 = 向该
  会话发恢复 prompt 即唤醒，lead 原样重发问询（实测秒级）——重发后旧 pending 卡由
  末位 ask 语义自然取代（v5 折算），无需手动清理；
- 通道死亡不影响 bundle：**文件即真相**（实测：web 死 2 小时，bundle 零损失）——但
  **会话日志尾部不保证**：在飞写入丢尾实测 303→158 事件（BUG-007 卡正本），盘侧谓词
  消费前先过 `eventsRegressed` 回退检测；
- 会话日志是 zstd **多帧**拼接（逐次 append 一帧），单帧 API 只解出首帧——按魔数
  `28 B5 2F FD` 切段逐帧解压（`probes/analyze/run-dashboard.ts` 有实现）。

## 4. 交付落位（完成判据）

run 交付后，bundle 必须落到正式契约位并在原位补齐：

1. 搬到 `research-workspace/drt_<slug>/`（撤掉任何桥接 symlink）；
2. 补齐契约：`question.md` 追加 §Decisions（人工/代理交互各一条，含时间与选择）、
   critic 的对抗核查报告落 `review.md`、当前版正文与 `final/` 版本记账对齐（
   [研究手册](../../../packages/deep-research-pack/content/manual.md) 的目录约定）；
3. 判据④ 实测：**新开一个 lead 会话，只凭 bundle 文件续跑**（不给聊天记忆），
   验证它能说出研究状态与下一步——这是"文件即真相"的正面证据；
4. 结论：bundle 内 `final` 当前版 + `present` 声明齐 → run 完成。
