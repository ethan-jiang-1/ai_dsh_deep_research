---
status: 已结
opened: 2026-12-25
---

# 推敲：Story Charter 驱动的端到端探索第一轮产出与后续

> 立卡：2026-12-25 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：none — 本轮产出 = 研究题 + 3 张 BUG 卡 + 门禁/流程改动（无独有持久决定 Note）

**问题与期望结果：** 最近 8 轮 classics 探索（379 张卡）来源几乎全是 contract / gate / audit / toolchain，`e2e` 来源 0 张、`runtime` 2 张——「从用户旅程走一遍」的发现通道没有开。2026-12-25 用户直派用 Story Charter 做一轮端到端探索并「要报 BUG 出来」。期望：用真浏览器走核心研究链路，找到 contract 扫描看不到的缺陷；找到后按仓规落卡、留证，并判断能否下沉成便宜回归。

**当前情况：** 第一轮已跑完并落卡（研究题 = [story-e2e-round1](../../research/story-e2e-round1/README.md)）；BUG-1235 已按 P2 自授权修复（C6 补 partial → counts.unverified 0；`showcase-fixture.spec.ts` 加 `readinessOfSources` 守卫，红→绿）：
- 5 条 Story Charter → 实跑 SC-01/02/03/04（部分）/06，SC-05 未跑；
- **产出 [BUG-1235](../fixed_bugs/BUG-1235-showcase-readiness-contradiction.md)**（P2 · e2e，已修）：showcase-home 标杆夹具 `review/readiness.json` 自报 PASS 但 `counts.unverified=1` → 被 BUG-872 判非法 → 驾驶舱显示「审查未定——无法确认最新审查结论」；修法 = C6 补 partial verdict（claims 仍 2 条风险）→ counts.unverified 0，`showcase-fixture.spec.ts` 新增 `readinessOfSources` 守卫（先红后绿）。
- SC-01（终稿读台/专注阅读/滚动/版本对抗）、SC-02（归档恢复）、SC-03（研究档案跨会话打开终稿）、SC-04（开题默认写盘+reload 读回+坏文件告警）均绿；SC-04 的 auto 清空未复验。
- 本轮下沉 1 条 cheap 守卫（`tests/cockpit/lib/run/showcase-fixture.spec.ts` 的 readiness 对账），无慢资产被吸收/退役。

**第二轮（2026-12-25「都进来弄完吧，BUG 先报，暂时别修」）：**
- 未跑边界补齐：SC-05 语言切换 → **BUG-1236**（live 切 en 后已打开终稿页签标题不跟随）；SC-02 归档 reload / SC-04 auto 清空 / SC-03 孤儿续跑 / 真安装 已跑（见 [第二轮记录](../../research/story-e2e-round1/2026-12-25-round2-boundaries-and-candidates.md)）。
- 流程/门禁候选落地：全 Chromium 入口共享零 4xx/5xx 底线（`createHttpFailureWatch` + 4 个入口断言 + test-lanes 静态守卫）、registry `noClaim`（35 条）、flake 归因条款（testing.md §2.4-7）、Story Charter 模板入 [exploratory-verification SKILL](../../../.agents/skills/exploratory-verification/SKILL.md)。
- 慢资产退役审计：35 条 smoke、无 sunset 条件满足 → 不退役（[审计](../../research/story-e2e-round1/2026-12-25-slow-asset-audit.md)）。
- 顺带：跑 cockpit-locale 时发现 **BUG-1237**（S30 的 `/Shortcuts/i` 正则误伤通用设置分组 → 恒假红）。
- BUG-1236、BUG-1237 同日已修并归档（用户 2026-12-25「开始修发现的所有BUG」）：终稿/证据 title slot 响应式；settingsLeakHits 纯函数。

**未决问题：** 无（本轮收口）。

## 已知与未决

- **历史 ADR 与否决边界核对：** [docs/testing.md](../../../docs/testing.md) §2.4 E2E 发现雷达宪章（探索 → 下沉 → 同 diff 退役）；[docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md) §2.6 终稿精读台 / §2.3 开题默认；BUG-872 的 PASS 计数规则（`tests/pack/contract/core-decoupling.spec.ts`）；`notes/rejected/` 无相关否决。showcase 夹具由 [showcase-fixture.spec.ts](../../../tests/cockpit/lib/run/showcase-fixture.spec.ts) 验结构但不调 `readinessOfSources`。
- **边界：** 本轮只报不修；SC-05 未跑；高负载下 Preview Notice 迟到造成的假红已用 `clearOverlays` 规避（详见执行记录「教训」）。
