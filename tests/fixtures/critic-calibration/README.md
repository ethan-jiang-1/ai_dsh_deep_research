# critic-calibration — Critic（生产 Judge）对抗校准样本集（R3）

- **样本规模与分桶**：24 条（10 条应放行负例 `supported` + 14 条应打回/降级正例 `partially_supported` / `unsupported` / `unverifiable`），每条均取自 `research-workspace/drt_*` 真实历史 Critic 裁决切片并自包含 `evidence_excerpt` 与 `fetched_source_text`。
- **失败类覆盖**：
  - 正常通过类（多域逐字匹配 / 一手公告 / 诚实保留空白 / 限定 scope / 摘要边界）；
  - 误放与边界退化类（错贴另一项目网页、删样本或主体限定、分母与指标口径偷换、丢法条排除例外、工程推测冒充原文结论、一手 SDK 反证推翻、沉默当免费、句内自相矛盾 + C 级单源、半真过推、算术不可复算、隐藏同句反例、同页互斥基准混用）。
- **消费者**：[judge-calibration.spec.mjs](../../run/probes/judge-calibration.spec.mjs)（keyless 契约 + 空操作/零区分度/正负反抵消门禁自测）与 `probes/behavior/critic-calibration-probe.mjs`（REAL_MODEL 混淆矩阵 + `@deepseek-ai/dsh-llm-pi-ai` 异源评委路由）。
