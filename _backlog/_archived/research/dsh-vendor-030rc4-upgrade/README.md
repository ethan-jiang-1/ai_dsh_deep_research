---
status: 已定性
opened: 2026-12-18
---

# vendor/dsh 升 0.3.0-rc.4：安全升级路径研究

> 状态：已定性
> 问题：`vendor/dsh` 从 `0.3.0-rc.2` 升到 `0.3.0-rc.4` 时，本仓有哪些真实兼容面、按什么顺序升级才安全？
> 消费者：用户 2026-12-18 直派研究
> 产出的卡：[2026-12-18-dsh-030rc4-vendor-pin-migration](../../settled_issues/2026-12-18-dsh-030rc4-vendor-pin-migration.md)（已结）
> 结论：只有一处确定的运行时适配——rc.4 的 CUA 默认开启会在 macOS 上给 7 个研究 preset/worker 注入 `cua_run_code` 与 `computer-use` skill，须在 pack 的 `cordis.patch.yml` 用 `ui-cua.enabled: false` 钉回旧行为；其余是机械的钉值/版本范围/文档/测试/tsconfig 引用更新，按 `bumping-vendor-pin` 的 clean build → 全档证据顺序执行。
> 归档：2026-12-19

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-18-dsh-vendor-030rc4-upgrade.md](2026-12-18-dsh-vendor-030rc4-upgrade.md) | 研究正文：rc.2→rc.4 相关 diff 逐面核验、CUA 默认开启链路、必须改/不用改清单与安全升级顺序 | 2026-12-18 |
