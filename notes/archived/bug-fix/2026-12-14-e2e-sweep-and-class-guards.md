# Agent Note: 2026-12-14 端到端补猎的 P1/P2 收口与类级守卫

Status: implemented
Archived: 2026-12-30

## Problem

2026-12-13 两批 40 张 P0/P1 修复后，12-14 的独立端到端/变异狩猎又确认了一批
「同一事实、不同消费者」的漏口：

1. **HITL2 否定标签被当批准**：`/定稿|finalize|deliver as[- ]is/` 只做包含匹配，
   `不定稿（继续调研）`、`do not finalize` 仍判 PASS。
2. **schema 畸形行退化成旧形态**：`- **schema**: 2` / `- schema: 2 draft` 被
   `runSchemaOf` 当成「无 schema」，配合残留 `contract:` 让 R/A/C 走 PRE-CONTRACT；
   `created` 回拨还能让 verdict/protocol 单门「不适用」。
3. **present 跨工作区/`../`/symlink 终稿**：`validatePresentGuard` 用 `finalPathOf`
   抽后缀，外部 bundle 的 HITL2 反而能满足本 run 前置；投影随后把这条件记成 delivered。
4. **run 门派生件 symlink 写穿**：`audit.md`/`node-gate.md`/`protocol-audit.md`/
   `verdict-audit-rN.md`/`acceptance.md`/`delivered.json` 直接 `writeFileSync` 跟随链接。
5. **写守卫 symlink 双向**：`drt_demo -> data-v2` 与 `method-library.md -> shared/lib.md`
   让 Critic/Method-Editor/配置守卫丢 `drt_`/受保护名身份。
6. **客户端生命周期**：`watchDelivery` 缺 BUG-795 的 finally 复位；`SessionStreamStore`
   正常结束清掉已入队尾帧；pre-aborted 信号留下 subscriber。
7. **门禁邻接面**：protocol 指纹行加空格/ZWSP/删除可降级成 warn；verdict `verifier-wrote`
   漏 `multiedit`；schema-scan 绝对路径白名单漏 `/usr`、`/Library`、`/etc`、`..\drt_`；
   path-hygiene 只扫固定文件表；acceptance-check 把目录当文件。
8. **fetch-fallback IPv6 邻接形态**：IPv4-translated、local-use NAT64、文档/ORCHID/
   段路由/丢弃前缀被当公网。

## Decision

1. **HITL2 只认肯定式**：新增 `approvalLabelOf`，先定位正向词，再检查前缀否定词与整句
   「继续/再调研/暂不/待定」；正负矩阵覆盖中英、`finalize? no` 与「定稿（不修改）」。
2. **schema 解析 total**：`runSchemaOf` 允许列表符/加粗/全角冒号；**行在场但值非法返回
   NaN**，`schemaIssueOf` 判红，绝不回落 contract。schema 在场即现行契约：verdict/protocol
   不再按 `created` 日期豁免（`requiresClaimCoverage` / `requiredByProtocolContract({schemaPresent})`）。
3. **present 归属锚定工作区根**：`validatePresentGuard` 改用 `finalPathOfWithin(p, cwd)`，
   并显式要求 `bundleDir` 在 cwd 内；真实工具守卫传 `workspaceRoot`（不是 `workingDirectory`）。
   投影状态新增 `cwd`，绝对 present 路径必须落在会话 cwd 内；`finalFamilyPathOf` 的后缀
   提取补段边界。
4. **派生件唯一安全写接缝**：新增 `checks/lib/shared/safe-write.ts`；symlink/目录/hardlink
   拒绝，父目录 realpath 必须在 bundle 内，temp + rename 写入。四个门与 `run-accept`/
   `run-receipt` 全部迁移；`run-accept.e2e` 增加 acceptance/audit symlink 反证。
5. **写守卫候选保留原始拼写**：`writeTargetsForExec` 不再先归一；`rawGuardCandidates` 把
   原始词法路径与物理落点一起交给 Critic/Method-Editor/配置守卫；真实 `runTool` 回归覆盖
   `drt_ -> data-v2` 与 `method-library.md -> shared/lib.md`。
6. **客户端终态分模式**：`watchDelivery` 消费协程 `finally` 复位；stream store 区分正常结束
   （只置 ended、drain 尾帧）与 abort/dispose（清队列）；pre-aborted follow 立即释放订阅。
7. **门禁邻接收口**：protocol 指纹行可读性（等号空白可解析；行在场但不可解析/删除 → 红）；
   verdict 复用 pack `WRITE_TOOLS` + `bash/pwsh`；schema-scan 扩展系统根、反斜杠 `..\drt_`、
   evidence 下 json/txt；path-hygiene 递归扫文本件；acceptance `file_exists` 要求 `isFile()`。
8. **IPv6 非公网段**：拒 `::ffff:0:0/96`（IPv4-translated）、`64:ff9b:1::/48`、
   `2001:db8/32`、`2001:2/48`、ORCHID、`3ff0::/20`、`5f00::/16`、`100::/64`。
9. **V4 safe 前缀**：损坏 assistant/tool-result 不再原样透传（assistant 丢弃不可投影形状，
   tool/result 补最小 message 保留事件）；`turn/end.reason` 的 `type`/字符串保义为
   `{kind}`；保留 `surfaceOp` 与 `step/*`，并新增 safe 列表直接过 `restoreReleasedV4Artifact` 的断言。

## Alternatives considered

- **只给否定词加白名单**：下一组措辞仍会漏；正向词 + 前缀否定/继续语义才是规则。否决。
- **schema 非法时回退 contract**：正是逃逸口；NaN 必须判红。否决。
- **present 只做字符串前缀校验**：`../`/symlink/绝对外部仍可绕；必须用 `finalPathOfWithin` + cwd。否决。
- **写盘前只 `lstat` 目标**：父目录 symlink 仍可把文件写到 root 外；safe-write 同时校验父目录 realpath。否决。
- **stream 正常结束也清队列**：会丢尾帧；abort/dispose 才允许丢。否决。
- **protocol 缺指纹一律 warn**：删除指纹即可绕过；改为「文件在场即要求行」，删除 audit.md 后 `--write` 重建。否决。
- **IPv6 只补 `::ffff:0:127.0.0.1`**：文档/NAT64/local-use 段仍是同一类；按前缀整族拒绝。否决。

## Consequences

- HITL2 否定选项不再被记成批准；schema/claim/protocol 不再靠回拨 `created` 取得 epoch 豁免
  （**残余**：完全无 schema 的旧形态仍按 `contract` 日期断代，历史运行需显式 `--require` 或补 schema）。
- present 只能交付当前工作区内的终稿族；跨工作区/`../`/symlink 逃逸在守卫层拒收，投影不再
  把外部绝对路径记成 delivered。
- run 门/验收派生件不再跟随 symlink；删除/替换派生件会得到 `REFUSE` 而不是静默写穿。
- 客户端流正常结束会 drain 尾帧；abort/dispose 仍立即丢帧；watcher 流结束后可重订。
- 新增/更新门禁行为：protocol `--write` 首次仍可补（audit.md 缺席/空），但 audit.md 在场
  缺当前指纹行会红，修复方式是删除该 audit.md 后重跑 `--write`。
- V4 safe 前缀对损坏日志更稳健，但只覆盖 cold projection 路径；不是完整 V4 迁移器。

## Verification

- `node checks/verify/verify.ts`（全绿）
- `pnpm test`（spec 2468 + checks 423，全绿）
- `pnpm typecheck`、`pnpm lint:type-aware`（全绿）
- `node checks/smoke/run-accept.e2e.ts`（含 ⑪/⑪b symlink、⑥ schema、⑦ claims、⑨ schema 严格）
- 目标回归：`tests/run/gates/node-gate-witness.spec.ts`、`schema-scan.spec.ts`、`protocol-core.spec.ts`、
  `verdict-audit.spec.ts`、`acceptance-check.spec.ts`、`final-target.spec.ts`、
  `tests/pack/guards/guards-effect.spec.ts`、`tests/checks/shared/safe-write.test.ts`、
  `tests/cockpit/client/{delivery-watch,session-stream-store,defaults/defaults-store}.spec.ts`、
  `tests/cockpit/lib/events/research-projection.spec.ts`、`tests/pack/contract/host-title-state-machine.spec.ts`

## Related

- [docs/testing.md](../../../docs/testing.md)（C6 路径/安全与 E2E 雷达）
- [docs/contracts/run-forms.md](../../../docs/contracts/run-forms.md)（工作区与交付归属）
- [checks/lib/shared/safe-write.ts](../../../checks/lib/shared/safe-write.ts)
- `runtime/exploratory/2026-12-14-why-bugs-leak-and-hunt.md`（本轮完整猎捕证据）
