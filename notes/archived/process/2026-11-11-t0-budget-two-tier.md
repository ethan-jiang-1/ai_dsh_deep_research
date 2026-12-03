# Agent Note: T0 常驻面预算：触发 10,000 / 硬顶 12,288 双档单源

Status: implemented
Archived: 2026-12-03

## Problem

`content/manual.md` 的常驻面预算此前把 10,000 与 12,288 两个数分别写在测试与门禁里，改一处仍会漂移，诊断前的双数字歧义没有执行面。若统一到 10,000，硬顶余量变成不可达、12,288 的历史上限作废；若统一到 12,288，10,000 的「该下放了」触发就没有执行面。本决定把两个数收进 `scripts/lib/content-budget.mjs` 单源、测试与门禁各自 import：10,000 是下放触发，12,288 是失控硬顶。

## Decision

`content/manual.md` 的常驻面预算按两级合同落：下放触发 `10,000` 由
`tests/pack/contract/content-disclosure.spec.mjs` 把守；失控硬顶 `12,288` 由 `content-shape` 门禁把守。
两个数只住 `checks/lib/repo/content-budget.mjs`，测试与门禁各自 import。

文档同步为当前读数：manual 9,996；触发余 4；硬顶余 2,292。`docs/contracts/presets.md` 的
12,038 / 12,288 旧读数删除；`docs/testing.md` 的 `content-shape` 行写明两档。

## Alternatives considered

- **统一到 10,000**：硬顶余量变成不可达，等于把 12,288 的历史上限作废；首刀后只剩 4 字符，
  任何编辑都直接红，触发与硬顶的区分消失。
- **统一到 12,288**：10,000 的“该下放了”触发没有执行面，回到诊断前的双数字歧义。
- **保留两处字面量、只改文案**：下一次改一处仍会漂移；测试/门禁各写一份数字就是这次的 gap。

## Verification

- `node -e` 读 manual → `length 9996`；`node --test tests/pack/content-disclosure.spec.mjs` → pass。
- `node scripts/verify/verify.mjs` → 全绿（`content-shape` 用硬顶常量）。
- `pnpm test` → 全绿（navigability 的 lib 表消费列对账包含 `content-budget`）。

## 环境状态

macOS；Node 22.23.1；pnpm 11.7.0。工作树改动未提交、未 push。

## Consequences

- **代价 = 触发余量只剩 4 字符**：manual 9,996 对触发 10,000，下一次编辑就会吃掉这 4 字符余量；换来的是
  10,000 的「该下放了」从口号变成可执行触发（`tests/pack/content-disclosure.spec.mjs` 把守），
  而 12,288 硬顶仍留 2,292 余量给紧急修补。
- **代价 = 两个数字 + 两个消费者**：常量只住 `scripts/lib/content-budget.mjs`，测试与门禁各自 import；
  换来的是改一处不再漂移（此前测试与门禁各写一份数字就是这次的 gap），navigability 的 lib 表消费列
  把 `content-budget` 记进对账。
- **代价 = 文档旧读数被删**：`docs/contracts/presets.md` 的 12,038 / 12,288 旧读数删除、`docs/testing.md` 的
  `content-shape` 行改写为两档；换来的是台账只剩一个当前读数，诊断前的双数字歧义不再有第二个落点。
- **代价 = 读的人要分清自己撞的是哪一档**：下放触发与失控硬顶是两级合同，红的意义不同；换来的是
  统一到任一个数都会造成的两种失效被避开——只留 10,000 时硬顶余量不可达（首刀后只剩 4 字符，
  任何编辑直接红），只留 12,288 时下放触发没有执行面。

## Related

- 内容预算与手册合同 = [presets](../../../docs/contracts/presets.md)；门禁 = `content-shape` / `checks/lib/repo/content-budget.mjs`。

- Oracle: [content-budget.mjs](../../../checks/lib/repo/content-budget.mjs) — 两档预算常量；`content-shape` 门禁。
