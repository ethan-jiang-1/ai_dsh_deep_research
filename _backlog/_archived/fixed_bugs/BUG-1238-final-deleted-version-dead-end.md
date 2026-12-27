---
status: 已修
severity: P1
opened: 2026-12-27
source: e2e
---

# BUG-1238：终稿页签删除当前选中版本后陷入失败态：重试永远失败、版本切换器消失，无法回到其它可用版本

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 D 修复，审查：agent，去向：none — 结构性批修）

## 抓法
e2e：`withExploratorySession` 真 DSH Web + 真 Chromium（seed `tests/fixtures/client-load-home`），
脚本 `runtime/story-e2e-round2/probe-04-version-failure.ts`，日志 `/tmp/story2-probe04.log`。
步骤：终稿页签（seed 交付 `final/v1.md`）→ 写 `final/v2.md` → 等 30s 类型级轮询出现版本切换器 →
点 `v2`（`审计版 · v2`，正文 V2-MARKER）→ `rm final/v2.md` → 等轮询 → 观察失败态。

## 症状
选中 v2 后删除 `final/v2.md`：30s 轮询触发重载，页签落入失败态，只剩
`读不到终稿文件（可能已被移动或归档）` + `重试` + `← 返回对话`。
- 此时 `[data-testid="final-toolbar"]` 不在 DOM（版本切换器随之消失），无法选择仍然存在的 `v1`；
- 点 `重试` 仍以同一个 `selectedVersion=2` 的 plan 重读，**永远再失败**；返回对话再重开才可能恢复。
- 与「失败态保留退出通道」不冲突，但没有任何把用户带回可用版本的出口。

## 分诊与授权
- 严重级：P1 — 用户被卡在确定性的失败循环里（重要路径的恢复死胡同；非数据损毁）。
- 表面 / 边界：client / 浏览器（真浏览器 + 盘上文件观察）
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 终稿页签（`useFinalBundleLoader` 的 selectedVersion 生命周期）
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 D P1 自授权
- 批：D — 终稿 UI 状态与 print（同批：BUG-1238、1258、1259、1260）

## 复现
复现状态：稳定 — `node --import tsx/esm runtime/story-e2e-round2/probe-04-version-failure.ts`
边界：client / 浏览器（真 DSH Web，seed 工作区；keyless）
1. 打开 seed 绑定会话终稿页签（`审计版 · v1`）。
2. `writeFileSync(<workspace>/drt_unsc-p5-members/final/v2.md, v1 + "V2-MARKER …")`，等 ≤31s 出现 `[data-version-option=2]`。
3. 点 v2 → 正文出现 `V2-MARKER`，工具栏 `审计版 · v2 v1 v2 · 已补查更新`。
4. `rmSync(final/v2.md)`，等 30s 轮询。
5. 失败态：`message="读不到终稿文件（可能已被移动或归档） 重试← 返回对话"`，`hasToolbar=false`，`buttons=[]`。
（日志第 11 行：`after delete v2 {... "buttons":[], "toolbar":null, "message":"读不到终稿文件…", "retry":["重试","← 返回对话"], "hasToolbar":false}`）

## 根因（假设 → 已证）
`useFinalBundleLoader` 的 `selectedVersion`（`useFinalBundleLoader.ts:52`，97-101）在版本文件消失后
只在 `[address, sessionId]` 变化时清零（`useFinalBundleLoader.ts:62`）；`plan` 继续指向
`final/v2.md`（54-60 行）。`loadFinalBundleArtifacts` 对这个显式版本地址读不到内容后返回
`finalUnreadable`（`brief-status.ts`），reducer `load-failed` → `ResearchFinalTab.tsx:263-282`
的失败分支在 toolbar 之前 return——可用版本信息（`availableVersions=[1]`）也随 failed 态一起没有渲染。
**未验证的旁支**：若 `finalTargetOf` 在显式版本缺失时就能回落到 latest，也只会掩盖本条；当前它仍返回 v2 path。
根因证据：代码路径 + 上述实测失败态（`hasToolbar=false`、`buttons=[]`）。
DSH 不变量：fail-loud 正确触发；缺口在「失败后没有可用的版本回退/切换出口」。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 —「依赖盘上文件存在的持久选择（selectedVersion）在目标消失后不回收」；
  同族：`selectedVersion` 指向被删版本、逐文档 stale 态、档案 hub 的 `ownership` 仍写死的路径。
- 横切排查方向：其它「逐文档选择」状态（view/claimsFilter/inspectedEvidence）是否也应随可用性回退？

## 修法
最小修法（待拍板）：`availableVersions` 变化时若 `selectedVersion` 不在其中，清零 `selectedVersion`
并重载（回落 `final.md` 的默认最新规则）；或在 failed 态的 UI 增一个「查看可用版本 v1」出口
（需要 toolbar 之外的最小版选择器）。**不要**只加 `retry` 重试循环。

## 修复判据
在「选 v2 → 删 v2 → 轮询」序列下，页签必须停止指向不存在的 v2，并能回到 v1（或显式给出版本选择器）。
邻接变体：删 v1 但 v2 在且当前选 v1 时同理；空文件 v2（存在但空）要按 finalEmpty 给出失败态并可从 v1 选回。
负控：v1、v2 都在时不得改变用户已选的 v2；不得把 `final.md` 当作已交付版本来冒充。

## 修复关联

none — 批 D 结构性修复（无独立 Note）；同批卡：BUG-1238、1258、1259、1260。

## 修复落地（2026-12-27）

审查：agent — 批 D 兄弟调用点扫描 + 全量 L0/typecheck；真浏览器 probe-04b：删 v2 后回到 v1 工具栏/正文，空 v2 失败态显示 v1/v2 版本出口。未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/brief-status.ts",
    "packages/deep-research-pack/src/client/research-final/useFinalBundleLoader.ts",
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "tests/cockpit/client/research-final/final-loading-state-machine.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-final/final-loading-state-machine.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 4 failed | 2 passed (6) — BUG-1238 删除选中版本用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-final/final-loading-state-machine.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/cockpit/client/research-final/final-loading-state-machine.spec.ts" }
}
```
