# Agent Note: 内容组织 T0 首刀：状态/读序/恢复下放 generic

Status: implemented

## Problem

`content/manual.md` 是每个角色都随系统提示加载的 T0，撞顶后此前只有两条路：继续压缩改写，或抬高 `MANUAL_MAX_CHARS` 上限。前者能缓一轮但下一次仍撞顶，后者把债推后——预算不是障碍，注意力才是。状态头、读序、恢复这些跨角色细则里没有一件是「不加载任何 skill 也必须知道」的不变量，把它们留在 T0 只会挤占真正必需的内容；若不做这刀下放，T0 与细则会持续互相挤，也没有「按需读」的缝。

## Decision

- **manual 明确为 T0**：只留“不加载任何 skill 也必须知道”的不变量 + 指针；跨角色细则下放到
  `content/generic/<name>.md`，由 T0 用 `{{research_pack_root}}` 指针按需 read。撞顶处置仍是
  下放 > 压缩 > 升顶，不抬 `content-shape` 上限。
- **首刀 = 状态头/读序/恢复**：`content/generic/state-and-recovery.md` 承接五问、按意图读表、
  交付口径、终局块、旧 run 推导、冲突/过期与恢复步骤；T0 保留 `run.md` 键、声明不是事实、
  五问与指针。manual 从 12,038 → 9,995 字符（余量 2,293）。
- **披露守卫**：`tests/pack/contract/content-disclosure.spec.mjs` 断言 T0 ≤10,000、每个 generic 被 T0 指针
  点名、指针可解析、T0 不复制 generic 的 H1、generic 不依赖未注册插值；`tests/pack/handbook-surface-helpers.mjs`
  让“手册面” = T0 + generic，`run-bundle-charter` 等断言不再因下放假红。
- **不新增内容层/不重排顶层**：`content/{manual.md,generic/,templates/,lenses/,waves/}` 的寿命边界不变；
  下一刀 = 证据文件契约（1,595）或目录约定（3,734），按同一形状增量下放。
- **模型可见变更只动 T0 文本**：未改 persona/skill/研究协议语义；L1 真挂载与 L4-lite 真模型均绿。

## Alternatives considered

- **一次性把三节都下放**：模型可见 diff 太大，snapshot/行为归因困难；首刀失败时无法判断是哪节。
- **只压缩/改写 manual，不建 generic**：能缓一轮，下一次仍撞顶；没有“按需读”的缝。
- **直接抬 `MANUAL_MAX_CHARS`**：预算不是障碍，注意力才是；抬顶把债推后。
- **把细则塞进某个角色的 skill**：证据契约/目录树是跨角色的，只有该角色看得到 = 其他角色失守。
- **把 generic 做成 manifest/索引**：清单会腐；T0 指针 + 盘上枚举足够。

## Verification

- `pnpm test`：1131/1131 全绿（新增 `content-disclosure` 4 例；`handbook-surface` 让既有手册断言
  覆盖 T0 + generic）。
- `pnpm verify`：全绿。
- **L1**：`DSH_SMOKE_REAL=1 node scripts/smoke/preset.e2e.mjs` → ALL PASS（5 preset 真挂载、
  skills 隔离、client 行 served）。
- **L4-lite**：`node scripts/smoke/l4-lite.e2e.mjs` → ALL PASS（全角色 assistant 响应 + scout
  `web_search` 工具调用）。
- **snapshot B**：`node scripts/smoke/snapshot-replay.entry.mjs` → ALL PASS，但回放的是**旧录制对**；
  它不捕获本次 manual 变更，**不作为新手册组装证据**。重录窗口未开，残余风险见下。
- 红证（逐条先红后绿）：
  - 新增 `content/generic/orphan.md` 且 T0 不指针 → `content-disclosure` 红；删除 → 绿。
  - 删 T0 的 `state-and-recovery` 指针 → 红；还原 → 绿。
  - 把 generic 的 H1 抄回 T0 → 红；还原 → 绿。
  - T0 人为超 10,000 字符 → 红；还原 → 绿。
- **残余风险**：L4-lite 证明角色在新手册注入下仍能响应，但没有专门触发“恢复时读 generic”；
  snapshot B 未重录，新手册的组装面没有进入回放基线。下一刀或下一轮模型可见窗口应补重录，
  并在真实恢复场景观察 lead 是否按指针 read。

## Related

来源卡：[2026-11-11-content-organization-t0](../../../_backlog/_archived/settled_issues/2026-11-11-content-organization-t0.md)
组织约定：[design/70](../../../docs/contracts/presets.md) · 研究：[presets/content 测试与内容组织](../../../_backlog/_archived/research/presets-content-test-coverage/README.md)。

## Consequences

- **代价 = 手册面从单文件变成 T0 + generic**：`content/generic/state-and-recovery.md` 承接五问、按意图读表、交付口径、终局块、旧 run 推导、冲突/过期与恢复步骤，T0 只留 `run.md` 键、声明不是事实、五问与指针，manual 从 12,038 → 9,995 字符；换来的是 T0 余量 2,293，下一步仍可按同一形状下放证据文件契约（1,595）或目录约定（3,734）。
- **代价 = 模型可见 diff 只能一刀一刀切**：一次性把三节都下放会让 snapshot/行为归因困难，首刀只动状态头/读序/恢复；换来的是首刀失败时能判断是哪一节，且 `content-disclosure` 四条断言与 `handbook-surface.mjs` 让 T0 与 generic 的边界机械可核（T0 ≤10,000、每个 generic 被指针点名、不复制 H1）。
- **代价 = 不新增内容层、不重排顶层**：`content/{manual.md,generic/,templates/,lenses/,waves/}` 的寿命边界不变，后续下放只能逐节搬文本；换来的是注入面与装配面不扩张，L1 真挂载与 L4-lite 真模型均绿。
- **残留风险**：L4-lite 只证明角色在新手册注入下仍能响应，没有专门触发「恢复时读 generic」；snapshot B 回放的是旧录制对、不捕获本次 manual 变更，新手册的组装面没有进入回放基线，下一轮模型可见窗口应补重录，并在真实恢复场景观察 lead 是否按指针 read。
