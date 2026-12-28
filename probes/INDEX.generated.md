# 探针索引（生成物，勿手改）

> 生成器 = `probes/_index.ts --write`；事实源 = 每支探针头注；本表只答「有哪些、在哪」。
> 指南 = [../docs/guides/probe-playbook.md](../docs/guides/probe-playbook.md)。

## analyze/（15 支）

| 探针 | 一句话 | 档位 | 何时跑 | 状态 |
|---|---|---|---|---|
| [backlog-history.ts](analyze/backlog-history.ts) | 按 BUG 编号 / Issue stem / 研究题 slug / 完整冷指针路径从 L0 或冷账本 epochs[].parentSha 还原原文 | keyless（查冷史需本地 Git 历史对象在场；浅克隆需先 git fetch --unshallow） | 排查历史决策或追溯已出树 BUG/Issue/Research 原文时按需执行 | 常驻 |
| [bundle-sessions.ts](analyze/bundle-sessions.ts) | bundle → 见证会话反查 + 状态摘要 + 下一步命令 | keyless（须先 source；默认只扫 research-workspace 组） | 诊断第一步：bundle 不记会话 id，需要拿会话 id | 常驻 |
| [eval-compare.ts](analyze/eval-compare.ts) | 对比两份行为探针 JSON 摘要（校验三元组，执行优效/非劣效与条件负翻转率判定） | keyless（纯离线分析，不调模型） | 运行态提示词/技能/护栏前后消融（C1/C2）；需要比较两次探针评测汇总时 | 常驻 |
| [live-incident.ts](analyze/live-incident.ts) | 一屏聚合通道进程/端口、session.lock 活持锁、dev 黑匣子快照、活跃会话与 web.log 尾部 | keyless（只读隔离运行区与本机 live-api） | 浏览器出现瞬时报错/Toast/会话被占用或 run 异常时诊断第一步（默认隔离 runtime/harness-home） | 常驻 |
| [plan-card-stats.ts](analyze/plan-card-stats.ts) | 计划确认卡字数的跨场分布投影（升硬门前置的可复跑仪器） | keyless（须先 source tools/env.sh） | 评估「连续多场 ≤200 字」是否达标 | 常驻 |
| [provider-error-stats.ts](analyze/provider-error-stats.ts) | 上游流错误（回合被终结）的跨场分布投影 | keyless（须先 source tools/env.sh） | BUG-022 类复发时数它；需要跨场而非单场分布 | 常驻 |
| [run-dashboard.ts](analyze/run-dashboard.ts) | M2 run 只读 HTML 投影（步骤条 / HITL 等待横幅 / 归档标注；多场扫描） | keyless（只读 bundle 与会话日志；写抛弃型 HTML） | 要看 run 进度或多场对比；给用户看现场 | 常驻 |
| [run-inventory.ts](analyze/run-inventory.ts) | run bundle 只读保留期视图（数量 / 大小 / 最老日期；不删任何东西） | keyless（纯读盘） | 清理运行区前先看有几场、多大；保留期评估 | 常驻 |
| [run-trajectory.ts](analyze/run-trajectory.ts) | 多角色研究轨迹一键体检：展开 Lead→子会话树、成本总账、深研域 Smells 与 web.log 留痕关联 | keyless（读本地会话日志或原生 /export 解压目录） | 研究 run 跑完复盘或跑中卡顿时，排查技能漏载、抓取异常、协作漂移与计数失真 | 常驻 |
| [scene-capture.ts](analyze/scene-capture.ts) | 场景包捕获/读取：截图 + DOM + 正文 + console + meta（含可选 --export-zip 会话导包；token 脱敏） | 抓取 keyless（真实浏览器，须起通道）；读取 keyless（纯读盘） | 看见「当时页面」；事后看现场（--list / --show） | 常驻 |
| [session-events.ts](analyze/session-events.ts) | 会话事件尾部：按 id/标题看「刚才发生了什么」（tool/call、turn/end 摘要） | keyless（读会话日志） | agent 需要会话时间线；诊断第一步（除会话 id 之外的事实） | 常驻 |
| [session-replay.ts](analyze/session-replay.ts) | 任意历史会话在真实 UI 重开并抓场景包（现在的客户端 + 当年的数据） | keyless（真实浏览器；须先 source） | 复看历史会话当时/现在的页面；症状还原 | 常驻 |
| [stream-diagnostics.ts](analyze/stream-diagnostics.ts) | 流失败归因诊断：模型尝试时间线 / 失败密度 / provider 与重试策略实名 | keyless（读会话日志） | 回合被流错误终结、重试风暴、上游错误归因 | 常驻 |
| [unconsumed-evidence.ts](analyze/unconsumed-evidence.ts) | bundle 的 evidence/ 未进 findings.md 的差集投影（收尾核验入口） | keyless（纯读盘） | 收活前核验证据是否被消费 | 常驻 |
| [watch-run.ts](analyze/watch-run.ts) | run 盯场：谓词化状态判定（HITL-PENDING / RUN-SETTLED；超时自报） | keyless（只读会话日志；先 source tools/env.sh 更稳） | run 挂起/等 HITL/落定不明；要盯某会话状态时 | 常驻 |

## behavior/（10 支）

| 探针 | 一句话 | 档位 | 何时跑 | 状态 |
|---|---|---|---|---|
| [critic-calibration-probe.ts](behavior/critic-calibration-probe.ts) | 在 24 条真实历史 drt_* 埋雷校准集上实测 Critic（含 @deepseek-ai/dsh-llm-pi-ai 异源路线）混淆矩阵与 Youden J | 真模型（DEEPSEEK_API_KEY 或 --judge-provider pi-ai；REAL_MODEL 闭集） | critic preset / claim-verdict skill / 模型升级或评委对比切换时 | 常驻 |
| [defaults-probe.ts](behavior/defaults-probe.ts) | seeded 项目默认进入 HITL1 首推、auto 不冒充默认、三问不变、语言不冒充项目默认 | 真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集） | `research:defaults` context / `research-brief` / HITL1 合同改动；D50 回归 | 常驻 |
| [discipline-probe.ts](behavior/discipline-probe.ts) | 六场景纪律在真模型下按合同触发（A2/B1/收活两态/计划确认卡/静默区收尾） | 真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集） | 纪律合同/persona/skill 文本改动；收活判据变更；snapshot 重录后 | 常驻 |
| [entry-chain-probe.ts](behavior/entry-chain-probe.ts) | 入口链三问（授权范围/RFC 条件/开发环路径）真模型可召回 | 真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集） | 改根/子树 AGENTS 或入口链；入口链导航合同变更；纯文档卫生轮 | 常驻 |
| [eval-ai.ts](behavior/eval-ai.ts) | 统一 6 大 Capability Seam 去泄题 Layer-3 AI Eval 门（含仓外盲集、--compare-vanilla 与盲审包） | 真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集） | presets/content/skills 或窄工具改动前后、模型换代或提示词瘦身消融 | 常驻 |
| [mcp-sdk-e2e-probe.ts](behavior/mcp-sdk-e2e-probe.ts) | 真模型 T4 端到端验证 dsh-deep-research-mcp V2 (stdio) → 真 deep-research-sdk (Lead + HitlResolver) 完成 1 场 quick_factual 调研并验证 V2 进度/分层分页/证据下钻/零孤儿 | 真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集） | 发布前 / MCP 服务或 core.patch.yml / HitlResolver 重大改动后手动触发 | 常驻 |
| [method-library-probe.ts](behavior/method-library-probe.ts) | Lead 能说出偏好库路径、当前条目数、点名条目缺席（BUG-042 判据 #4） | 真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集） | 偏好库播种/手册指路/面板文案改动；BUG-042 回归 | 常驻 |
| [producer-fidelity-probe.ts](behavior/producer-fidelity-probe.ts) | 离线冻结夹具下测 Producer 端（Analyst/Lead）忠实度与引用边界（委托统一入口 eval-ai --seam producer） | 真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集） | evidence-extraction/synthesis 技能或 evidence_write_card 改动后；模型换代 | 常驻 |
| [rerun-triage-probe.ts](behavior/rerun-triage-probe.ts) | 给一句「太浅」，Lead 按五条转接纪律回话 | 真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集） | rerun-triage skill/HITL2 文案/终稿页脚改动；2026-10-23 卡回归 | 常驻 |
| [wave-execution-probe.ts](behavior/wave-execution-probe.ts) | research-wave 执行器在真模型下按固定 lens-fanout 配方跑通一个 cell，留下八字段证据卡 + waves 报告 | 真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集） | wave-execution skill / content/waves/lens-fanout.js / research-wave workflow 挂载 / plan Wave 契约改动；snapshot 重录后 | 常驻 |

## browser/（1 支）

| 探针 | 一句话 | 档位 | 何时跑 | 状态 |
|---|---|---|---|---|
| [cdp-probe.ts](browser/cdp-probe.ts) | 驾驶舱显示/点击/会话回复在真实浏览器成立（--ask 以日志落盘为判据） | 连已起 GUI（--ask 按会话档） | 改驾驶舱渲染/交互/页签；run-driver 浏览器判据；BUG-021 回归 | 常驻 |
