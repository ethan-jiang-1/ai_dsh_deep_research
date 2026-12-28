---
status: 已定性
opened: 2026-12-28
---

# 左栏点击/刷新剧烈变动与冷会话投影体系深度调研：把宿主缓存、客户端消费与工作区边界全部挖透

> 状态：已定性 ｜ 立题：2026-12-28
> 问题：为什么插件启动后点击左栏条目或刷新页面会导致左栏大面积跳动与重排？除了表层的 researchRun stateVersion 过期外，宿主冷对账生命周期、DSH 0.3.0-rc.4 缓存与唤醒机制、客户端全消费面、单/多工作区边界（含真实 ~/.dsh 跨 profile 影响）及测试门禁盲区还有哪些隐蔽深坑？
> 消费者：[2026-12-28-cold-projection-backfill-and-sidebar-stability.md](../../settled_issues/2026-12-28-cold-projection-backfill-and-sidebar-stability.md)
> 产出的卡：[2026-12-28-cold-projection-backfill-and-sidebar-stability.md](../../settled_issues/2026-12-28-cold-projection-backfill-and-sidebar-stability.md)
> 结论：已定性——主根因为 `researchRun` `stateVersion: 1 → 2` 升级后 DSH 逐列跳过过期行但仍返回部分快照，导致 `reconcileColdSessions` 仅判 `snapshot === undefined` 而漏补全部 39/50 份旧缓存，点击冷会话时双上游唤醒链现场重算触发跨区大搬家；并完整查清 Host 冷对账 8 处深坑、客户端 8 条跳动向量与 9 处消费面断链、共享 `$DSH_HOME` 跨 profile 泄漏及 3,000+ 测试与 `client-load` 7 处盲区。已随 `0.4.27` 通过上述 issue 卡完成 S1–S4 落地与归档。
> 归档：2026-12-28

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-28-forensics-and-host-cache-lifecycle.md](2026-12-28-forensics-and-host-cache-lifecycle.md) | 09:08–09:13 现场取证、主根因链、Host 冷对账 8 处深坑与 DSH 0.3.0-rc.4 双唤醒链实证 | 2026-12-28 |
| [2026-12-28-client-shift-vectors-and-consumers.md](2026-12-28-client-shift-vectors-and-consumers.md) | 客户端左栏 8 条跳动向量、9 处 researchRun 消费面断链与真实 ~/.dsh 跨 profile 泄漏审计 | 2026-12-28 |
| [2026-12-28-test-blindspots-and-fix-blueprint.md](2026-12-28-test-blindspots-and-fix-blueprint.md) | 3000+ 测试与 client-load 7 处盲区分析、四切片修复蓝图（S1–S4）与待拍板决策（D1–D4） | 2026-12-28 |

## 证据边界与零改动声明

- **核验基准**：所有源码路径、行号、磁盘计数与上游机制均直接实测自当前仓库工作树、钉版只读上游 `vendor/dsh/`（`dsh-v0.3.0-rc.4` @ `22a53e17f6`）与现场运行态证据（`runtime/smoke-workspace/run-driver-status.{png,html}`、`runtime/smoke-workspace/dev-blackbox.jsonl`、`runtime/harness-home/storages/session_projcache/sessions/*.json`、`runtime/harness-home/sessions/*/*/session.v4.jsonl.zstd`、`runtime/harness-home/storages/workspace.json`）。
- **零改动声明**：本研究阶段仅新建本目录文档与更新 `_backlog/research/README.md` 索引，**未修改**任何生产源码（`packages/`）、测试（`tests/`）、门禁（`checks/`）、活文档（`docs/`）、`notes/`、`vendor/dsh/` 或 `runtime/` 数据。
- **引用规范**：本调研材料内对源码、上游、运行态及历史归档卡（如 `BUG-813`、`BUG-881`）的引用统一使用反引号行内代码定位，仅同目录材料互链使用 Markdown 相对链接。
