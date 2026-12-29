# Agent Note: 终稿地址族与回执归属走同一个段锚定正本（BUG-796 / BUG-799）

Status: implemented
Archived: 2026-12-30

## Problem

终稿面有两处“地址族”复制品：

1. **页签去重（BUG-796）**：`duplicateFinalTabIds` 用 `path.indexOf('drt_')` 切 run 身份。
   父目录含 `drt_` 子串（`projects/my_drt_workspace/drt_alpha` 与 `.../drt_beta`）时，
   两个不同 run 被归到同一分组，打开第二个终稿会强关第一个页签。
2. **交付回执（BUG-799）**：`research-final` 注册 patterns 漏 `brief*.json`，文件树打开
   `final/brief.json` 落到普通预览；`deliveryFromReceipt` 只核回执顶层 `slug`，不核
   `present.path` 是否属于 `drt_<slug>/` 终稿族——`drt_evil/final/v9.md` 或 `../secrets.txt`
   可原样通过，`probeFinalAvailability` 用别人的终稿伪证本 run 已就绪。

两个问题都是“地址族”第二套弱化规则：一处按子串切，一处按顶字段认。

## Decision

1. **段锚定地址族单源**：`final-target.ts` 新增 `finalFamilyPathOf(addr)`，从任意地址尾部按
   `FINAL_FAMILY_SUFFIX` 提取最后一个合法 `drt_<slug>/...` 终稿族路径（`archive/`、
   `_abandoned/` 前缀保留）；`final-tab-dedupe` 用它 + `bundleDirOf` 分组，key 含地址前缀
   （父目录不同不碰撞），不再 `indexOf('drt_')`。
2. **注册表补 brief**：`RESEARCH_FINAL_PATTERN_BRIEF = 'brief*.json'` 进 `keys.ts` 与
   `apply.ts` patterns；`canOpen: isFinalAddress` 仍按 `finalPathOf` 收窄。
3. **回执路径强校归属**：`decodeDeliveredReceipt` 对非模板 `present.path` 要求
   `finalPathOf` 合法且 `bundleDirOf` 的 slug == 回执 `bareBundleSlugOf(slug)`；跨 bundle /
   穿越 / 非终稿族一律拒绝。`deliveryFromReceipt` 返回规范化后的族路径（绝对路径按后缀折回）。
   模板占位符（`drt_<slug>`）继续可解码，保持写者模板可用。

## Alternatives considered

- **只把 `indexOf` 换成 `lastIndexOf`**：父目录 `drt_` 子串仍会碰撞第二个 run。否决。
- **在 dedupe 里再写一份终稿族正则**：正是本 bug 的第二套规则；必须复用 `final-target`。
  否决。
- **回执只校验路径以 `drt_` 开头**：允许 `drt_evil/...` 串 bundle；必须比对 slug 与族。
  否决。
- **对模板也强制真实路径**：写者模板会被门禁判非法；模板占位符显式跳过归属校验。否决。

## Consequences

- 父目录/工作区前缀含 `drt_` 时不同 run 不再互关页签；同 run 的 `final.md` 优先保留。
- `final/brief.json` / `brief-vN.json` 可从文件树用终稿工作台打开；非 `drt_*/` 根的 brief 仍不认领。
- 回执只能声明自己 slug 的终稿族；跨 bundle、`..` 穿越、非终稿族都被 decode 层拒绝。
- 新增地址/回执消费者复用 `finalFamilyPathOf` / `finalPathOf` / `bundleDirOf`，不另写正则。

## Verification

- `node_modules/.bin/vitest run --project spec tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts tests/cockpit/client/final-tab-patterns.spec.ts tests/run/gates/final-target.spec.ts`
  （注入旧 `indexOf` 与旧回执路径判定后各自转红，还原后绿）。
- `pnpm test`、`pnpm typecheck`、`pnpm build`。

## Related

- BUG-796（`_backlog/_archived/fixed_bugs/BUG-796-final-tab-dedupe-collides-on-parent-drt-substring.md`）
- BUG-799（`_backlog/_archived/fixed_bugs/BUG-799-research-final-misses-brief-json-and-receipt-allows-cross-bundle-path.md`）
