---
status: 已修
severity: P1
opened: 2026-12-01
---

# BUG-506：研究产品的权限面把「免审批宿主全权」当预设发给了用户

> 状态：已修 — 权限表收窄为 read-only/workspace-write（`approval: ask`，缺省 workspace-write）+ Host 守卫阻断 `sandbox_permissions` 升级（D64）；四例权限面合同 + guards ⑥ 绿。（去向：implemented — notes/implemented/bug-fix/2026-12-01-permission-surface-and-sandbox-escalation.md；审查：agent — 交付自审七问）（2026-12-01）｜严重级：P1（安全面 / 用户可感知）

**症状（用户视角）：** 安装本包后，`/permission` 菜单与右下角权限控件里与 `read-only` /
`workspace-write` 并列地出现一条 **`danger-full-access`**：选中它即把 sandbox 换成
`danger-full-access`、**同时把 approval 策略写成 `never`**（`vendor/.../permission-presets/src/index.ts:193`
的出厂表）。后果是双向的：① 此后模型对**任意**宿主路径的写/执行都不再询问；② 该状态写进会话日志
（`permission/preset` → `sandbox/mode` → `approval/policy`），重启后仍在。研究产品的全部产物都住在
run 工作区（D17），全权访问没有任何合法用途，这条预设是货真价实的「一键失去文件围栏」。

同时，模型侧还有第二条通道：`write` / `edit` 在装配了 confining 后端时会广告
`sandbox_permissions` 字段（enum 含 `danger-full-access`）。它本意是「被拒后经用户批准重试一次」，
但在本产品里同样没有合法用途——工作区内本来就能写，写到区外应当如实报告而不是升级。

**根因（两层）：**

1. **产品不给权限面出声明**：`packages/deep-research-pack/cordis.patch.yml` 此前没有任何
   `permission` 行，于是 bundle 层直接继承 vendor 的整张出厂表（含 `danger-full-access` +
   `approval: never`）。「安全默认」只靠用户不去点。
2. **模型侧无硬边界**：`src/guards/` 的 `ctx.tools.guard` 管了 Critic 只读、present 前置与 Team
   通道，唯独没管 `sandbox_permissions`——升级请求会一路走到 approval 层。

**机械红证（修复前实跑，两件均红）：**

```text
TSX_TSCONFIG_PATH=packages/deep-research-pack/tsconfig.client.json \
  node --import tsx/esm --test tests/pack/guards/guards-effect.spec.mjs tests/pack/contract/permission-surface.spec.mjs
✖ guards ⑥：write/edit 携带 sandbox_permissions（含 danger-full-access）一律单调阻断
    AssertionError: danger-full-access 升级请求必须被守卫拦下（false !== true）
✔/✖ permission-surface ①–④：`permission` 行缺席 / defaultPreset=undefined → ①②③ 红
```

另有一手证据说明这条路径不是纸上风险：出厂的 `approval` 行本身就是环境变量的开关
（`DSH_PERMISSION_MODE === 'danger-full-access' ? 'never' : 'ask'`），即「选全权 = 静默关掉全部审批」
是设计内行为。

**修法（同 diff）：**

1. `cordis.patch.yml` 新增 `permission` replace 行：只保留 `read-only` 与 `workspace-write`
   （均为 `approval: ask`），`defaultPreset: workspace-write`。产品面从此不提供全权预设。
2. `src/guards/policy.ts` 新增 `validateSandboxEscalationGuard`，`src/guards/index.ts` 在
   guard 首段调用：`write` / `edit` / `bash` / `pwsh` 只要带 `sandbox_permissions`（任何取值）一律
   阻断并给出 `[guard:no-sandbox-escalation]` 的可执行修法（写回工作区；被拒就报告）。
3. 双语 README 的「host 级行」披露同 diff 补 `permission` 收窄（`readme-bilingual` 门禁要求）。

**判据（修复后实跑）：**

- `guards-effect.spec.mjs` 10/10 绿（新增 ⑥：升级请求被拦、对照组不带字段放行）；
- `permission-surface.spec.mjs` 4/4 绿（行在场、无全权预设、缺省 workspace-write、pack 全部 YAML
  取值零处 `danger-full-access`）；
- `pnpm typecheck` 0 error；`pnpm lint` 0 warning / 0 error；`tests/pack/contract/*` 全绿；
- `pnpm verify`：见下方 fix-evidence（`docs:gen` 与 `_dist` 重建后收口）。

**不证明（边界）：**

- 不拦部署方通过环境变量 `DSH_PERMISSION_MODE=danger-full-access` 显式越权——那是显式选择，
  不是产品默认面；要连它也收掉需另立决定（会改变部署语义）。
- 不改变 vendor `write`/`edit` 仍向模型广告该字段的事实（字段属上游合同）；本修法在 Host 守卫层
  把它变成不可用，而非从 schema 里删除。
- 未跑真模型档：本卡证据均 keyless（guard 用真 `ToolRuntime` 进程内装配；权限表用 YAML 合同）。

## 修复判据

1. `cordis.patch.yml` 存在 `permission` replace 行，`presets` 只含 `read-only` / `workspace-write`
   （均 `approval: ask`），`defaultPreset: workspace-write`；
2. `write` / `edit` / `bash` / `pwsh` 携带 `sandbox_permissions`（任何取值）一律被
   `[guard:no-sandbox-escalation]` 阻断；不带该字段的同类调用照常放行；
3. pack 全部 YAML 的取值行零处 `danger-full-access`（注释可解释它，取值不可出现）；
4. 双语 README 均披露 `permission` 收窄（`readme-bilingual` 门禁）；
5. `pnpm verify` 与 `pnpm test` 绿（本卡新增/触及面）。

## 修复落地

```json fix-evidence
{
  "changes": [
    "_backlog/_archived/fixed_bugs/BUG-506-permission-surface-ships-danger-full-access.md",
    "packages/deep-research-pack/cordis.patch.yml",
    "packages/deep-research-pack/src/guards/index.ts",
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/README.md",
    "packages/deep-research-pack/README.zh.md",
    "tools/record/research.overlay.yml",
    "tests/pack/guards/guards-effect.spec.mjs",
    "tests/pack/contract/permission-surface.spec.mjs",
    "docs/decisions.md",
    "notes/implemented/bug-fix/2026-12-01-permission-surface-and-sandbox-escalation.md"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=packages/deep-research-pack/tsconfig.client.json node --import tsx/esm --test tests/pack/guards/guards-effect.spec.mjs tests/pack/contract/permission-surface.spec.mjs",
    "exit": 1,
    "output": "guards ⑥ 红（danger-full-access 升级未被拦：false !== true）；permission-surface ①②③ 红（`permission` 行缺席、defaultPreset=undefined）"
  },
  "green": {
    "command": "同上 + pnpm typecheck + pnpm lint + node --test tests/pack/contract/*.spec.mjs",
    "exit": 0,
    "output": "guards-effect 10/10；permission-surface 4/4；typecheck 0 error；lint 0 warning/0 error；pack contract 全集绿"
  },
  "guard": { "path": "tests/pack/contract/permission-surface.spec.mjs" }
}
```

## 证据与边界

| 关键事实 | 证据状态 | 来源 |
|---|---|---|
| 出厂预设表把 `danger-full-access` 与 `approval: never` 绑在一起 | 已读源码 | `vendor/dsh/packages/interaction/permission-presets/src/index.ts:193` |
| bundle 层此前无 `permission` 行 → 整表继承 vendor | 已读源码 + 红证 | `cordis.patch.yml`（修复前 grep 零命中） |
| 升级字段只在 confining 后端下广告；被拒返回 `[sandbox: …]` 提示 | 已读 vendor README | `vendor/dsh/packages/fs/tool-fs/README.zh.md §Model Experience` |
| 真会话历史上从未出现升级调用（SSOT：1332 场会话零 `sandbox_permissions` 调用） | 已扫盘 | `runtime/agent-b/scan-denials.mjs`（一次性扫描件） |
