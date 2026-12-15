---
status: 已定性
opened: 2026-12-15
---

# DSH 0.2.2 → 0.3.0 插件迁移：本仓适配面调研

> 状态：已定性
> 问题：DSH 从 `0.2.2-rc.5`（当前 pin）升到 `$V030_REF`（0.5 文 §1 口径：0.3.0-rc.2）时，本仓 `packages/deep-research-pack` 有哪些真实破坏面、需要什么适配、哪些是误报无需动？
> 消费者：[2026-12-15-dsh-030-vendor-pin-migration.md](../../settled_issues/2026-12-15-dsh-030-vendor-pin-migration.md)（用户 2026-12-15 直派研究）
> 产出的卡：[2026-12-15-dsh-030-vendor-pin-migration.md](../../settled_issues/2026-12-15-dsh-030-vendor-pin-migration.md)（已结）
> 结论：DSH 0.3.0 对本仓是必须适配、适配面中等（非重写非零改动）：P0 引擎范围/构建/钉值，P1 冷会话投影读面重写 + 深研 Web 凭据迁移 + 客户端 `/client` 入口/React 19/状态类型迁包，P2 设置槽/预设次序/组合死行/测试与台账；全部已按 [0.3.0 升 pin Note](../../../../notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md) 落地并留下 L0–L2/浏览器/快照证据。
> 归档：2026-12-15

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-15-dsh-vendor-030-migration.md](2026-12-15-dsh-vendor-030-migration.md) | 研究正文：官方迁移手册对照 + 逐面源码核验（Host / Client / 组合 / 门禁 / 测试 / Node），产出分级适配清单与不做什么 | 2026-12-15 |
