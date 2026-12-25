---
status: 推敲中
opened: 2026-12-25
---

# 推敲：Story Charter 驱动的端到端探索第一轮产出与后续

> 立卡：2026-12-25 ｜ 状态：推敲中 ｜ 类型：Task ｜ 结论倾向：未定 ｜ 可关闭：否

**问题与期望结果：** 最近 8 轮 classics 探索（379 张卡）来源几乎全是 contract / gate / audit / toolchain，`e2e` 来源 0 张、`runtime` 2 张——「从用户旅程走一遍」的发现通道没有开。2026-12-25 用户直派用 Story Charter 做一轮端到端探索并「要报 BUG 出来」。期望：用真浏览器走核心研究链路，找到 contract 扫描看不到的缺陷；找到后按仓规落卡、留证，并判断能否下沉成便宜回归。

**当前情况：** 第一轮已跑完并落卡（研究题 = [story-e2e-round1](../research/story-e2e-round1/README.md)）；BUG-1235 已按 P2 自授权修复（C6 补 partial → counts.unverified 0；`showcase-fixture.spec.ts` 加 `readinessOfSources` 守卫，红→绿）：
- 5 条 Story Charter → 实跑 SC-01/02/03/04（部分）/06，SC-05 未跑；
- **产出 [BUG-1235](../_archived/fixed_bugs/BUG-1235-showcase-readiness-contradiction.md)**（P2 · e2e，已修）：showcase-home 标杆夹具 `review/readiness.json` 自报 PASS 但 `counts.unverified=1` → 被 BUG-872 判非法 → 驾驶舱显示「审查未定——无法确认最新审查结论」；修法 = C6 补 partial verdict（claims 仍 2 条风险）→ counts.unverified 0，`showcase-fixture.spec.ts` 新增 `readinessOfSources` 守卫（先红后绿）。
- SC-01（终稿读台/专注阅读/滚动/版本对抗）、SC-02（归档恢复）、SC-03（研究档案跨会话打开终稿）、SC-04（开题默认写盘+reload 读回+坏文件告警）均绿；SC-04 的 auto 清空未复验。
- 本轮下沉 1 条 cheap 守卫（`tests/cockpit/lib/run/showcase-fixture.spec.ts` 的 readiness 对账），无慢资产被吸收/退役。

**未决问题：** ① 是否把 Story Charter 模板写进 [exploratory-verification SKILL](../../.agents/skills/exploratory-verification/SKILL.md) 并固化；② 下一轮补 SC-05 / SC-02 reload / SC-03 孤儿续跑 / SC-04 auto 清空；③ 是否把「夹具语义对账」做成常规守卫（本轮只做了 showcase readiness 这一条）。

**下一步：** BUG-1235 已修并归档（[卡](../_archived/fixed_bugs/BUG-1235-showcase-readiness-contradiction.md)）。② 下一轮补未跑边界；①③ 的取舍见研究题 [执行记录](../research/story-e2e-round1/2026-12-25-execution.md)。

## 已知与未决

- **历史 ADR 与否决边界核对：** [docs/testing.md](../../docs/testing.md) §2.4 E2E 发现雷达宪章（探索 → 下沉 → 同 diff 退役）；[docs/contracts/client-ui.md](../../docs/contracts/client-ui.md) §2.6 终稿精读台 / §2.3 开题默认；BUG-872 的 PASS 计数规则（`tests/pack/contract/core-decoupling.spec.ts`）；`notes/rejected/` 无相关否决。showcase 夹具由 [showcase-fixture.spec.ts](../../tests/cockpit/lib/run/showcase-fixture.spec.ts) 验结构但不调 `readinessOfSources`。
- **边界：** 本轮只报不修；SC-05 未跑；高负载下 Preview Notice 迟到造成的假红已用 `clearOverlays` 规避（详见执行记录「教训」）。
