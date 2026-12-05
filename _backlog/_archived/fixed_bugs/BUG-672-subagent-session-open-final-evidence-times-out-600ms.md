---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-672：在队员子会话内点击「打开终稿 / 证据卡 / 顶栏交付胶囊」因 `expectedSessionId` 指向父 Lead 会话而 600ms 超时静默失败

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
用户通过「切入队员会话」或「打开负责人」进入队员子会话（`subagent`）后，`ResearchStatusTab` 与 `ResearchHeaderPill` 均正确观察其父 Lead 会话；但此时用户点击状态页中的「分屏审阅终稿 / 打开终稿」、在 `QualityRadar` 命中格中点击某张证据卡、或点击顶栏绿色的「报告已就绪」胶囊时，右栏毫无反应，控制台报错 `sidebarRight: expected session "<leadSessionId>" did not mount`。

## 分诊与授权
- 严重级：P1 — `BUG-653` 允许在队员子会话观察父研究进度与证据，但所有「打开终稿 / 打开证据卡」跳转全部 600ms 超时静默失效。
- 表面 / 边界：client（`ResearchStatusTab.tsx` + `ResearchHeaderPill.tsx` + `rightbar-nav.ts` + `startup.ts`）/ ② 行为（跨会话资源打开）
- DSH 不变量：Identity, initial state & disposal（目标会话身份与当前右栏挂载会话身份混淆）
- 触及面：none — 右栏资源打开会话匹配修复
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码逻辑必现（`ResearchStatusTab.tsx:64, 246, 256, 346` + `ResearchHeaderPill.tsx:50, 159` + `rightbar-nav.ts:103-116` + `startup.ts:163-175`）
边界：② 行为（队员子会话下调用 `openFinal` / `openEvidence`）
1. 在包含队员与证据卡/终稿的 run 中，点击「切入队员会话」进入子会话 `memberId`；
2. 此时 `sidebarRight.mounted.getSnapshot()` 为 `memberId`，而 `ResearchStatusTab` / `ResearchHeaderPill` 的 `observedSessionId` 解算为父 `leadSessionId`；
3. 点击「打开终稿」、「质量雷达」中的某张证据卡或顶栏「报告已就绪」胶囊：`openFinal(leadSessionId, ...)` / `openEvidence(leadSessionId, ...)` 传入 `rightbar-nav.ts:103-116`；
4. `rightbar-nav.ts` 把同一 `sessionId`（`leadSessionId`）当成 `expectedSessionId` 传给 `openResourceWhenMounted`；`whenSessionMounted` 等 `sidebarRight.mounted.getSnapshot() === leadSessionId`（当前仍是 `memberId`），600ms 后超时中止（注：`BUG-653` 测试用空函数 `openFinal: () => {}` 绕过了该调用链）。

## 根因（假设 → 已证）
`rightbar-nav.ts:103-116` 将 `openFinal(sessionId, path)` / `openEvidence(sessionId, runDir, cardFile)` 中的 `sessionId`（用于构造资源 URI `dsh-resource://file/session/<leadSessionId>/...`）直接复用为 `whenSessionMounted` 的 `expectedSessionId`。但在队员子会话内查看父 Lead 产出的终稿/证据卡时，右栏挂载的仍是 `memberId`（且并非切会话导航），`whenSessionMounted` 永远等不到 `leadSessionId` 挂载。另：`ResearchFinalTab.tsx:60, 137` 也读取 `props.sessionId` 而非已解析资源地址 `file.sessionId`（`ResearchEvidenceTab.tsx:77` 已正确使用 `parsedAddr.sessionId`）。

根因证据：`ResearchStatusTab.tsx:64, 246, 256, 346` + `ResearchHeaderPill.tsx:50, 159` + `rightbar-nav.ts:103-116` + `startup.ts:163-175` + `ResearchFinalTab.tsx:60, 137`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 2 次（`BUG-653` 队员子会话观察面漏掉资源跳转与 `ResearchFinalTab` 地址归属）｜处置：类修（分离「资源所属 `resourceSessionId`」与「预期右栏挂载 `expectedMountSessionId`」，并让 `ResearchFinalTab` 与 `ResearchEvidenceTab` 同构读取地址内 `file.sessionId`）

## 修法
1. 在 `ResearchStatusTab` / `ResearchHeaderPill`（或 `rightbar-nav.ts`）中区分资源所属会话（`observedSessionId`）与期望挂载会话（当前会话 `props.sessionId`），在当前队员子会话直接打开指向 `leadSessionId` 路径的资源（或提供明确的参数区分是否需要先切回父会话）；
2. `ResearchFinalTab` 读取 `runSource` 时优先消费地址解析出的 `file.sessionId`（与 `ResearchEvidenceTab` 对齐）。

## 修复判据
1. 在队员子会话内（`mounted === memberId`）点击状态页「打开终稿」、雷达证据卡或顶栏交付胶囊，均能立即成功打开对应终稿或证据卡页签（零 600ms 超时错）；
2. 跨会话从 Hub 打开其他会话终稿时仍严格等待目标会话挂载完成（不串台）；
3. 负控：未分离 `expectedSessionId` 时在队员子会话调用 `openFinal(leadId, ...)` 超时报错。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/rightbar-nav.ts",
    "packages/deep-research-pack/src/client/research-status/types.ts",
    "packages/deep-research-pack/src/client/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/ResearchHeaderPill.tsx",
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-672\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "mounted === member-1 时 openFinal(lead-1) 等 lead-1 挂载 600ms 超时返回空"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-672\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
