---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-579：`BriefView` 为非法/路径穿越 `evidenceRef` 渲染可点击跳转按钮而非禁用拒绝

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — BriefView 经 normalizeEvidenceRelPath 校验证据引用，非法路径渲染禁用 span 而非 button，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当 `brief-vN.json` 中的 `kpis[].evidenceRef`（或同类卡片引用字段）包含路径穿越或非 `evidence/*.md` 地址（如 `../../etc/passwd`）时，`BriefView` 仍将其渲染为可点击的 `Trace: ../../etc/passwd` 按钮，点击后才触发无效证据卡报错，而不是在卡片渲染层校验并阻止跳转动作。

## 分诊与授权
- 严重级：P2（损坏或模型误填的路径穿越 `evidenceRef` 会生成诱导点击的可交互按钮，点击必然出错）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-final/BriefView.tsx`
- DSH 不变量：证据跳转动作入口应先经 `normalizeEvidenceRelPath` 等安全路径白名单校验，非法引用不得作为可激活链接
- 触及面：`packages/deep-research-pack/src/client/research-final/BriefView.tsx`、`lib/run/brief-schema.ts`
- 授权：待定（需确认在 schema 层清洗还是在 `BriefView` 退化为只读不可点击标签）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch3c.mjs` `C3_briefDeckAndHover`。

实测输出（传入 `evidenceRef: '../../etc/passwd'`）：
```json
{
  "briefRendersUnsafeTraceButton": true
}
```

## 根因（假设 → 已证）
已证：`BriefView.tsx` 渲染证据溯源按钮前未通过 `normalizeEvidenceRelPath` 校验 `evidenceRef`，仅判断字符串非空即渲染 `<button>`。

## 牵出的失败类
外部 JSON 产物字段只做非空判定即直接挂载点击打开事件，未复用现成的 `normalizeEvidenceRelPath` 守卫。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/BriefView.tsx",
    "tests/cockpit/client/research-final/brief-view.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-579：../secret.md 等越界 evidenceRef 被渲染为可点击 button"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/brief-view.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
