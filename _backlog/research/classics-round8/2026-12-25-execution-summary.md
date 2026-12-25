---
topic: 2026-12-25 classics 第八轮（RE-51 × RE-31）执行摘要与 38 张 P1 缺陷分布
intent: 记录第八轮 12 条轨道的实际产出、oracle 类型、缺陷聚类与未跑边界，供下一轮分诊与修复计划引用
---

# 第八轮执行摘要（只报不修）

锚点 `893d425b`（工作树干净）；用户 2026-12-25 直派「消化 RE-51 × RE-31 → 计划新一轮 → 直接报 `_backlog/bugs`，暂时别修」。
本轮新增 **38 张 P1**：`BUG-1197–1234`，无 P0 分诊。来源分布：contract 13 · gate 12 · audit 10 · runtime 2 · toolchain 1。
`pnpm backlog:gc --next-bug-id` 开工时给出 1197；探索阶段未改生产代码，未改 `vendor/dsh/`，未调用真模型/网络。随后用户 2026-12-25 直派全部修复，六波修复记录见 [2026-12-25-fix-record.md](2026-12-25-fix-record.md)，最终 38/38 已修归档。

## 轨道与产出

| 轨道 | P1 卡 | oracle 形状 |
|---|---:|---|
| T1 markdown mask（mdast 重写） | 1197–1198 | 独立祖先上下文差分、mdast 结构、消费者 plan-index/review-readiness |
| T2 run-lock / replay lifecycle | 1204–1207 | 状态机受控交错、spawn 失败真 child、端口误目标复现、pid 复用 |
| T3 worker / lint budget | 1202–1203 | 假 oxlint 环境观测、stubbed pre-push 优先级读数 |
| T4 JSON 棘轮 / 提交路由 | 1218–1219 | 拼写变体矩阵、routePreCommitScope/CLI 实际选测 |
| T5 第七轮修复复审 | 1208–1214 | 邻接输入重放、否定词/标题/章节变异、scaling 探针 |
| T6 MCP | 1220–1227 | 真 MCP tools/call + resource 往返、hitl-resolver 纯函数、doctor 两读者对账 |
| T7 驾驶舱 client | 1228–1229 | jsdom React 探针（读计数）、24 排列性质测试 |
| T8 run gates | 1215–1217 | 真 protocol-audit / run-accept CLI + 合成 bundle |
| T9 tools/channel | 1231–1232 | chmod 故障注入、死横幅真入口 |
| T10 repo 门禁 | 1233–1234 | 真 oxlint 规则集变异、临时 notes symlink 树 |
| T11 guards / host | 1230 | multiedit 路径投影差分（BUG-1166 残差） |
| T12 shared / port（lead） | 1199–1201 | 临时 sessions 树、PATH 假 lsof、嵌套 symlink 证据树 |

## 聚类（修法候选，未实施）

- **双份事实 / 投影漂移（最多）**：1016 拒绝/豁免文本、1152 容器、1153/1187 解析、1161/1229 比较器、1178/1221 空白 final、1233 规则指纹、1234 notes 树……本轮多为 round-7 修复的「邻接变体」，说明实例修完未收敛成类级判据。
- **fail-open 解析/门禁**：1198 未闭合围栏被接受、1200 收尾 lsof null 当已释放、1202 GOMAXPROCS 环境旁路、1211 豁免文本提及、1218 JSON.parse 拼写、1222/1225 HITL 选项歧义、1226 凭据双口径。
- **生命周期 / 并发**：1204 orphan 窗口、1205 未 spawn 的 pid undefined 被当未确认、1206 错端口 reclaim、1207 pid 复用、1231 rebuild-guard 读失败 fail-open、1232 死横幅误当活通道。
- **安全/路径**：1199 session-log 叶 symlink、1201 嵌套 symlink 证据目录、1227 CJK 边界的宿主路径泄漏。
- **UI 状态机**：1228 BUG-1164 新 effect 依赖造成无限重渲染（round-7 引入）。
- **性能**：1214 反引号扫描 O(N²)。

## 证据与边界

- 所有复现命令在 `runtime/bughunt8/<track>/`（gitignored；每条卡内带最小命令与期望/实际）。
- 开工时的 `node checks/verify/verify.ts` 全绿；探索阶段未跑 `pnpm test`（零生产代码变更）。修复后按波补了红/绿守卫、ledger 与 `backlog:gc --apply`，见 [2026-12-25-fix-record.md](2026-12-25-fix-record.md)。
- Windows 未验证；真模型 / 真浏览器 / 真 tarball 安装本轮未重跑；这些未跑不冒充通过。
- 没有发现可信 P0 分诊：未把普通 P1 抬成 P0。下一轮如果进入修复，应先看本轮聚类与 round-7 同名残余。

## 测试策略判断（消化 RE-51 × RE-31 后）

`docs/testing.md` 已经有完整的五面 L0–L4 + 三环 + C1–C12 失败类 + 最低可见层，缺的不是又一份策略，而是**对守门员本身做对抗**的下一层：

- **oracle 不能复制实现**：`markdown-mask-conformance.spec.ts` 的 mdast oracle 复制同一 direct-parent 规则 → BUG-1197 全绿；guard 的 wiring 测试只用 regex（1202/1223）→ 真实 CLI 洞。
- **类修要覆盖邻接变体**：本轮大量卡片（1208–1214、1219、1222、1224–1225、1230、1232、1233）是 round-7 已修缺陷的兄弟输入；「修了报告里的那个字符串」不等于类修。
- **校验副作用信道**：exit code 0/1/2（1200、1206、1216、1232）、落盘/保留锁（1204、1205、1217）、stderr 文本（1227）都要像主输出一样被断言。
- **同一事实只留一个解析器**：UNIX 边界、轮次标题、否定词、凭据、id→filename、multiedit 路径遍历——双份实现即下一个漂移。
- **下一轮若修复**：先按 `round8-*` 聚类收敛共享 seam（路径身份、否定词、轮次标题、投影身份、生命周期状态），再按卡红绿；不要再逐卡补字符串守卫。
