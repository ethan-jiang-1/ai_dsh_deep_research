# Agent Note: 门禁 CLI 解析与会话本地瞬态（BUG-404…411）：位置参数、唯一正本、代次与「未知不冒充方向」

Status: implemented
Archived: 2026-12-30

## Problem

门禁壳各自手写位置参数过滤：两个壳用 `argv.find((a) => !a.startsWith('--') && a !== sessionsRoot)`，而 `sessionsRoot` 是 `resolve()` 后的绝对路径、raw argv 多为相对路径，比较永不相等 → 会话目录被当成 bundle 审，门 R 明明 RED 却 exit 0 假绿。门禁读结构字段时也有读错路径的：`plan-gate` 读 `node.budget`（`PlanNode` 上不存在，真路径是 `node.cells.budget.value`），预算维度恒为空，只调 budget 的合法重写被判「无差异」RED；`acceptance-check` 另有一份 LF-only frontmatter 影子正则，CRLF 证据卡被整卡判缺字段。观察面同批还留着硬编码 `view: 'reader'`、错调整库 `reload()`、「未知冒充具体值」与把读不到折成默认值的形态。这些缺陷的共同点是同一事实存在第二份解释，不把「唯一正本」「按代次作废」「未知不冒充方向」写成决定，修一处会在下一处复述。

## Decision

1. **CLI 位置参数与带值选项必须由同一份解析器分离**（BUG-406）。`checks/lib/shared/cli-entry.ts`
   新增 `cliArgsOf(argv, { valueFlags })`：`--sessions` 消费下一个 token 作值，值不进 positional；
   缺值/值被下一个选项顶掉 = 结构化错误（壳 exit 2），不再是未捕获 `TypeError`。node-gate /
   evidence-audit / verdict-audit 三壳统一接入——此前各写一份过滤，两个壳用
   `argv.find((a) => !a.startsWith('--') && a !== sessionsRoot)`，`sessionsRoot` 是 `resolve()` 后的
   绝对路径、raw argv 多为相对路径，比较永不相等 → 会话目录被当成 bundle 审，门 R 明明 RED 却
   exit 0 假绿。

2. **门禁消费结构字段时只认声明过的路径**（BUG-405）。`plan-gate` 的 BUG-328 快照事实比对读
   `node.budget`（`PlanNode` 上不存在，真路径是 `node.cells.budget.value`）——预算维度恒为空，
   只调 budget 的合法重写被判「无差异」RED。改后与同文件字段门（第 62 行）同源。

3. **frontmatter 解析只有一个正本**（BUG-407）。`acceptance-check` 的 `frontmatter_fields` 曾有
   自己的一份 LF-only 影子正则（`^---\n` + 逐字段 `^k:`），CRLF 证据卡被整卡判缺字段；改为复用
   `splitFrontmatter`（`\r?\n` 兼容），真缺字段仍 FAIL（负控在守卫里）。

4. **「重试」必须命中出问题的那个数据面**（BUG-408）。`useConfigFeed` 新增 `retryAdoption()`
   （`adoptionTick` 进 adoption effect 依赖）；`ResearchConfigTab` 的 question 读失败/空横幅改调它，
   不再错调整库 `reload()`——后者在 COMPACT 界面下刷的是用户看不见的方法库读。

5. **绘制 watcher 基线必须跟随用户正在看的视图**（BUG-404）。`ResearchFinalTab` 新增
   `viewRef`（渲染期同步 + 地址切换重置为 `reader`），`load()` 计算 `watchTargetOf` 时用它——
   硬编码 `view: 'reader'` 会让审计版/工作稿在重读一次后永久失去更新监测。

6. **会话本地瞬态绑 `sessionId`，在途请求按代次作废**（BUG-409）。`StartCard` 的
   `choosing`/`chooseError` 在 `[sessionId]` 变化时复位，目录选择请求带 token（切会话/重复点击后
   旧 promise 的 `.then/.catch/.finally` 一律不写状态）。

7. **失败详情按类型收窄，未知不冒充具体值**（BUG-410）。新增 `lib/shared/error-detail.ts` 的
   `errorDetailOf`：`Error → message(name 兜底)`、字符串原样、`{message}`/`{code}` 取可读项、
   其它非 null 值 `String()`、null/undefined → fallback。三处消费点（起步卡、方法库写队列、
   抓取回退编排）统一——`(error as Error).message` 曾把非 Error 拒绝值渲染成字面量 `undefined`。

8. **流式入参的「读不到」是三态，不是默认值**（BUG-411）。`tool-card.ts` 新增
   `stringFieldOfArgsRaw`（从截断前缀里提取已到达的字符串字段，按 JSON 转义解码）；工具卡的
   `defaultAction` 改成 `set | clear | null`，`null` 用新增中性键 `toolDefaultRunning`
   （zh/en）——运行窗口不再把 set 说成「正在清除默认偏好」。

## Alternatives considered

- **给两个壳补 `argv[i - 1] !== '--sessions'`（verdict-audit 的旧写法）**：仍无法处理
  「`--sessions` 值恰好是另一个 flag」「缺值」「值带空格」；三份手写filter 会继续漂移。
- **`--sessions` 值缺失时退回默认 sessions 根**：会让一条本该参数报错的命令悄悄审错 home，
  正是 BUG-406 那类「假 PASS」的近亲；宁可 exit 2。
- **让 `acceptance-check` 的正则加 `\r?`**：仍是第二份 frontmatter 语法（字段名规则、重复键、
  值裁剪都会再漂）；复用正本没有额外成本。
- **把 question 重试也接到 `reload()` 再顺带重读 adoption**：reload 会推进 epoch、abort 在途读，
  且语义是「方法库」，两条数据面耦合；独立 `retryAdoption` 最小且可解释。
- **终稿 watcher 每次 `load()` 后干脆按当前渲染的 `displayed` 路径重算**：要求 load 先完成渲染
  决策，而基线必须在 load 内落定；`viewRef` 是同一事实的更早读取点。
- **`errorDetailOf` 对未知值返回空串**：模板会渲染成「失败：」，仍丢失原因且无法区分
  「没有原因」与「原因为空」；显式 fallback（默认 `unknown`）更诚实。
- **工具卡未知 action 时默认 `set`**：只是把 BUG-411 的方向反过来，仍是冒充；中性文案是唯一
  不撒谎的选项。

## Verification

- **红→绿**（逐卡 `json fix-evidence` 记实跑命令与退出码）：404/408/409/410/411 住
  `tests/cockpit/client/{tabs-fault-matrix,start-card,method-library/method-library-tool-card}.spec.mjs`；
  405/406/407 住 `tests/run/gates/{plan-gate,gate-cli-args,acceptance-check}.spec.mjs`。
  每卡均以「临时还原缺陷 → 定向测试 exit 1」采集红证，还原后同命令 exit 0。
- **真入口（CLI）**：BUG-406 复现脚本——`--sessions` 在 bundle 前/后两种顺序都 exit 1（真红
  bundle）；缺值 exit 2 且无 `TypeError`；evidence-audit 在 sessions-first 下仍数到 bundle 里的
  1 份证据（证明审的是真 bundle）。
- **全套**：`pnpm lint` 0/0；`tsc -b packages/deep-research-pack` 与 `tsc -p tsconfig.scripts.json`
  零诊断；`pnpm build`（pack 双半构建）通过；`pnpm test` spec 1582 + checks 270 全绿；
  `pnpm verify` 全绿（dist 已按新 pack 源重建）；asset ledger 262 资产 / guard ledger 265 卡重算一致。

## 未证边界（留给触发）

- **浏览器真机未跑（NOT-RUN ≠ pass）**：本批 404/408/409/410/411 的行为证据是 JSDOM + RTL；观感与
  真实目录选择器仍在 `client-load.entry` 档。实跑记录：先被「`lib/client.js` 旧于 src」自检拦下
  （已重新 `pnpm build` 后重试），随后主机健康预检拒绝（load/cpu 2.65 > 1.5）；上一批还记录过
  `node-addon-require-builtin` 原生 build 缺席。三项都是机器前置，未在本批修复范围内；
  触发 = 下一次发布前收尾或在能起 dev web 的环境补跑
  `client-load.entry --seed tests/fixtures/client-load-home`。
- **`cliArgsOf` 已由后续批扩至支持 `--flag=value` 形态**（见
  [2026-12-03 SBTM 探索加固 Note](./2026-12-03-exploratory-sbte-class-hardening.md)）：`cliArgsOf`
  现同判 `--flag value` 与 `--flag=value` 且对空值与错置参数 fail-loud（由
  [gate-cli-args.spec.mjs](../../../tests/run/gates/gate-cli-args.spec.ts) 钉住）；壳内仍禁止手写第三份过滤。
- **工具卡的容错字段提取只取字符串字段**：数组/对象字段（如 `queries`）仍走 `parseArgsObject`；
  若将来有卡片需要在流式期展示数组首项，需另加带类型的提取器。

## Related

>
> 批索引/证据 = 逐卡 `json fix-evidence`（归档池 `_backlog/_archived/fixed_bugs/`）；
> 本 Note 记决定理由、输掉的方案、实际验证与未证边界。
> 前置批 = [2026-11-23 读失败与异步收尾](../../archived/bug-fix/2026-11-23-observation-read-failure-and-async-closeout.md)。

- Owner: [gate-cli-args.spec.mjs](../../../tests/run/gates/gate-cli-args.spec.ts) — Constrains gate shells to cliArgsOf positional/value-flag separation.

## Consequences

- **代价 = 三个门禁壳统一接入 `cliArgsOf`**：`--sessions` 消费下一个 token 作值，缺值/被下一选项顶掉 = 结构化错误、壳 exit 2；换来的是不再有「缺值退回默认 sessions 根」这类悄悄审错 home 的假 PASS。
- **代价 = 门禁字段读取只认声明过的路径**：`plan-gate` 改读 `node.cells.budget.value` 并与同文件字段门同源；换来的是只调 budget 的合法重写不再被误判 RED。
- **代价 = frontmatter 解析收成一份正本**：`acceptance-check` 复用 `splitFrontmatter`（`\r?\n` 兼容），不保留自己的影子正则；换来的是 CRLF 证据卡不再整卡判缺字段，真缺字段仍 FAIL（负控在守卫里）。
- **代价 = 会话本地瞬态与在途请求按代次治理**：`choosing` / `chooseError` 随 `[sessionId]` 复位，目录选择请求带 token；`errorDetailOf` 对未知值给显式 fallback，工具卡未知 action 用中性文案；换来的是切会话后旧 promise 不再写状态、非 Error 拒绝值不再渲染成字面量 `undefined`、运行窗口不再把 set 说成「正在清除默认偏好」。
- **残留风险**：浏览器真机未跑（NOT-RUN ≠ pass），404/408/409/410/411 的行为证据是 JSDOM + RTL，观感与真实目录选择器仍在 `client-load.entry` 档；`cliArgsOf` 只支持「带值选项」一种形态（`--flag=value` 暂不识别），工具卡的容错字段提取只取字符串字段——详见 `## 未证边界（留给触发）`。
