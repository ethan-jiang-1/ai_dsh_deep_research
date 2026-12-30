---
status: 已定性
opened: 2026-12-30
---

# cockpit-ui-ux-full-audit：研究驾驶舱全界面 UI/UX 探索式扫描

> 状态：已定性（2026-12-30 完成 Round 1 全量实机 S01–S10 78 张截图 + Round 2 隔离沙箱动态/HITL/打印/英文 27 张截图逐张审阅与源码根因核验，定性 53 项发现并 promote 至 Wave 1–4 修复卡）
> 问题：对当前已启动的研究驾驶舱全部页面、交互态、视口、双主题、双语与打印媒体执行系统性扫描，找出既有自动化门禁漏掉的低级 UI Bug 与深层 UX Bug，先完整显性化并核实修复路径再落地
> 消费者：用户 2026-12-30 直派「深挖够、有自信如何修后更新 research 并 promote 为详尽 issue，按 issue 推动整个修复落地」
> 产出的卡：[2026-12-30-cockpit-ui-ux-remediation.md](../../settled_issues/2026-12-30-cockpit-ui-ux-remediation.md)
> 结论：已确认 **53 项发现**（31 UI Bug [`UI-11 #4` 核清非 Bug] + 19 UX Bug + 3 探针/上游边界项），核心根因均已对源码实证并区分 `pack-local` / `DSH-public-slot`（如 `conversation.input.placeholder`）/ `upstream-boundary`。用户已拍板 `D1=A/D2=A/D3=A/D4=A`，Wave 1–4 实施、双轴审查修复与复验均已完成，产出修复卡已结归档，本调研目录同步归档。
> 归档：2026-12-30

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-30-methodology-and-surface-map.md](2026-12-30-methodology-and-surface-map.md) | 扫描方法论、为何现有门禁漏检、S01–S10 与 Round 2 隔离沙箱补盲覆盖矩阵及交互/打印遥测 | 2026-12-30 |
| [2026-12-30-ui-ux-findings.md](2026-12-30-ui-ux-findings.md) | 53 项已确认 UI/UX/探针与上游边界发现清单、源码级根因与 Wave 1–4 映射表 | 2026-12-30 |

运行期原始证据（gitignored，未入库）：`runtime/ui-ux-full-audit/`（含 `sweep.ts`、`sweep-missed.ts`、`sweep-remaining.ts`、`sweep-round2.ts`、`report.json`、`missed-report.json`、`remaining-report.json`、`round2-report.json`、`shots/` 与 `shots-r2/` 全量实机截图）。
