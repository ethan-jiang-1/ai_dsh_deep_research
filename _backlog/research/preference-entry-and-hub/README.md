---
status: 已定性
opened: 2026-12-15
---

# 方法与档案：两对象心智、统一方法推荐与 V7 驾驶舱定稿

> 状态：已定性（2026-12-15：已收口为单一 V7 定稿架构、三维状态容错规范与交互原型，并全量同步晋升至活跃 Issue 待落地推进）
> 问题：首屏「自动托管 · 偏好」菜单与全会话常驻「研究默认」胶囊把用户点进混合了默认表单、方法库与页底视角抽屉的大工作台，制造「研究前先学配置」与「改这次还是改下次」双重困惑；同时内置与自建方法不同构（扩展到 10–30 条时无从按题推荐 Top-3，还在默认面板留下只读方法行），且断续打断、Agent/人犯错时存在 2B 误判、停机假绿灯与孤儿档案断路。如何在 DSH 原生三栏约束下把交互、方法组织与底层状态一次做对？
> 消费者：[2026-12-15-v7-final-ux-architecture-closure.md](../../issues/2026-12-15-v7-final-ux-architecture-closure.md)（`待落地`；用户 2026-12-15 直派与定调）
> 产出的卡：[2026-12-15-v7-final-ux-architecture-closure.md](../../issues/2026-12-15-v7-final-ux-architecture-closure.md)
> 结论：确立唯一 V7 定稿（详见 [2026-12-15-v7-architecture.md](2026-12-15-v7-architecture.md) 与 [2026-12-15-state-data-and-fault-tolerance.md](2026-12-15-state-data-and-fault-tolerance.md)）——① 顶层对象封顶为「我的研究」与「方法与档案（平铺 研究档案 | 方法库 | 开题默认）」，8 种分析视角退出一级导航；② 内置与自建方法统一为「2 字段路由头（一句话+何时用）+ 4 字段执行体」Meta Format，按 Tier 1 轻索引在 HITL1 Q1 动态推荐 Top-3 + 自由补充、Tier 2 按需精读，`〔默认偏好〕` 收紧为同题默认偏好，直接移除「开题默认」只读方法行；③ 按协议提交快照边界隔离本场 Steer 与下场开题默认，协议未锁且输入活跃时三态门控 + 原生 Modal + 全链路 fail-loud，协议锁定后 Host 停注动态默认；④ 修通 `hitl1_plan` 归属与写盘即扫、`resolveRunLenses`、停机/8 连败熔断熄灭假绿灯、`orphan` 半截档案一键预填续跑与控制 JSON 写后自愈；⑤ 锁定双语词表并立 L0 禁词门禁。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-15-v7-architecture.md](2026-12-15-v7-architecture.md) | **唯一 UX 与方法架构规范**：`0.4.17` 现场与根因、两对象 IA、DSH 三栏分工、6 字段方法 Meta + Top-3 推荐、M1–M13 契约总表、五条 UI/UX 铁律、锁定双语词表与否决备选 | 2026-12-15 |
| [2026-12-15-state-data-and-fault-tolerance.md](2026-12-15-state-data-and-fault-tolerance.md) | **状态与容错系统规范**：四层数据平面、三维正交状态机（`Stage × Liveness × Health`）、M6–M13 源码缺口与 20 条三类逆境恢复走查 | 2026-12-15 |
| [prototype-v7.html](prototype-v7.html) | **交互规范原型**：DSH 三栏真实态 + Top-3 方法推荐 + 3 态开题默认 + 运行/熔断/自愈容错切换 + 孤儿档案续跑（纯演示，不写盘） | 2026-12-15 |
| [assets/2026-12-15-green-box-screenshot.png](assets/2026-12-15-green-box-screenshot.png) | `0.4.17` 现场基线截图（首屏偏好菜单 + 输入框旁研究默认胶囊） | 2026-12-15 |

## 读序

1. 先读 [2026-12-15-v7-architecture.md](2026-12-15-v7-architecture.md)（架构、方法 Meta + Top-3 与五条铁律）与 [2026-12-15-state-data-and-fault-tolerance.md](2026-12-15-state-data-and-fault-tolerance.md)（底层状态与断续容错）；
2. 打开 [prototype-v7.html](prototype-v7.html) 按右上角两排状态开关与底栏场景交互核验三栏行为；
3. 实施推进以已同步晋升的下游执行卡 [2026-12-15-v7-final-ux-architecture-closure.md](../../issues/2026-12-15-v7-final-ux-architecture-closure.md)（`待落地`）为准。

## 边界

- **等待整目录随卡归档**：本题因尚有活跃消费者（`待落地` Issue 卡），按 `_backlog/README.md` 保留在活跃 `research/`；待 Issue 卡按 5 切片交付验收并写 Note 关闭时，连同本目录整体 `git mv` 归档至 `_backlog/_archived/research/`。
- **不重开红线**：`vendor/dsh/` 绝对只读；不增第三道 HITL；不破坏 `research-defaults.json` 3 轴 schema、`protocol.json` `method.fields` 与 `library_fields_sha256`、`flock` 写锁协议；老 4 字段方法条目 100% 向后兼容；`/method` `/lens` 保持 A2 草稿语义；左栏「研究报告」与全量「研究档案」保持区分。
- **与既有历史的关系**：[V5.5 零困惑](../../_archived/research/zero-confusion-native-research-ux/README.md) 清理底座与四处重复，[V6.0 稳态阅读](../../_archived/research/calm-report-reading/README.md) 确立右栏并读与书架，[V6.2 运行态定制](../../_archived/research/customization-two-goals/README.md) 确立对话沉淀优先与方法库单写锁；V7 在此之上将入口、方法 Meta + Top-3 推荐、三栏机制、状态容错与词表门禁一次性收口。
