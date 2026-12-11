---
status: 已定性
opened: 2026-12-11
---

# 开发态实验插件隔离与通道复用防串台借鉴调研

> 状态：已定性
> 归档：2026-12-12
> 问题：姊妹仓 `ai_dsh_assitant`（`@ 1af856da`）的「开发态实验插件隔离加固与发布零依赖闭环」有哪些在本仓真正值得借鉴、哪些需要按本仓现状改造、哪些本仓已具备而无需照搬？
> 消费者：[2026-12-11-dev-experimental-isolation-and-channel-reuse.md](../../settled_issues/2026-12-11-dev-experimental-isolation-and-channel-reuse.md)（活跃实施推敲卡；用户 2026-12-11 直派调研后立卡）。
> 产出的卡：[2026-12-11-dev-experimental-isolation-and-channel-reuse.md](../../settled_issues/2026-12-11-dev-experimental-isolation-and-channel-reuse.md)
> 结论：有实质借鉴价值，但**不应照抄**。经逐源实查，本仓命中 2 处真实缺口 + 1 处小文档补齐点：① `tools/channel/run-driver.ts` 存在与姊妹仓同根且更隐蔽的 `--inspector` ↔ 普通通道**双向静默复用串台 Bug**（高优先级，含 `captureFetch: true` 明文凭据抓包与 `/api/session.export` 暴露面）；② 现有 `pack-deps`/`row-deps` 只验依赖闭包不验实验包资格，建议复用动态扫 `vendor/dsh/packages/experimental/*/package.json` 思路并入既有 `pack-deps`，但须采用显式 allowlist 容纳本仓唯一有意采纳的实验包 `@deepseek-ai/dsh-tool-session-query`（不可照搬“一刀切零依赖”）；③ `docs/guides/run-ops.md` 与 `probe-playbook.md` 可补齐 `--inspector` 明文抓包与模式切换纪律。已产出活跃 issue 卡承接落地，详见 [2026-12-11-assistant-isolation-borrowing-audit.md](2026-12-11-assistant-isolation-borrowing-audit.md)。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-11-assistant-isolation-borrowing-audit.md](2026-12-11-assistant-isolation-borrowing-audit.md) | 姊妹仓源件拆解、本仓代码/门禁/通道/文档逐项实查对账、决策表与建议切片 | 2026-12-11 |
