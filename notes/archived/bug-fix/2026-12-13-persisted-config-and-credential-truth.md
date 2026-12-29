# Agent Note: 持久配置与凭据诊断只认真实来源（BUG-802 / BUG-809）

Status: implemented
Archived: 2026-12-30

## Problem

启动设置与 doctor 预检各自用“看起来像”代替“实际是”：

1. **BUG-802**：`runStartup` 对 `DEEP_RESEARCH_WORKSPACE` 临时覆盖无差别 `writeSettings`，单次试用会把持久
   `settings.json` 的 workspace/sessionId 覆盖成临时目录；`resolveDshHome` /
   `resolveStartupWorkspace` 直接 `path.resolve('~/...')`，`~/` 被拼成 `<cwd>/~/...`。
2. **BUG-809**：`/research-defaults` 的 `safeTarget` 先 `existsSync` 再 `lstatSync`——悬空 symlink 的
   `existsSync=false` 让快路径直接放行，`show`/`clear` 返回成功且把悬空链接留在工作区。
   `doctor/credentials-status` 的 `yamlValue` 不 trim 引号内空白、用无结构 `^\s*KEY` 匹配任意嵌套键
   （`disabled:` 下的假键也 ok），并把 DSH 根本不加载的 `workspace/.env` 当有效凭据源。

两条都是“来源/实体类型”没有如实核对：ephemeral 覆盖被当成持久决定，文件存在性被当成文件类型，
诊断口径被当成宿主加载链。

## Decision

1. **持久化只在来源允许时**：`runStartup` 在 `resolved.source === 'env'` 且已有持久工作区与本次不同
   时跳过 `writeSettings`（单次试用不覆写默认）；首次运行、`source === 'settings'`、env 指向同一
   工作区仍正常更新 sessionId。
2. **`~/` 单源展开**：startup 的 `resolveDshHome`/`resolveStartupWorkspace` 复用
   `doctor/dsh-home.ts#expandHomePath`，并按注入 `env.HOME`/`USERPROFILE`（再回落 `homedir()`）展开。
3. **实体类型先于存在性**：`safeTarget` 直接 `lstatSync`；只有 `ENOENT` 视为“无对象”，悬空 symlink
   是 symlink → `error unsafe symlink`，其余 lstat 失败 → `error io`。
4. **doctor 口径 = DSH 实际加载链**：`.credentials.yaml` 只认顶层键与 `refs:` 子块，引号内值 `.trim()`
   后判空；`.env` 只认启动目录 `cwd/.env`，`workspace/.env` 与 `$DSH_HOME/.env` 不再报绿；错误文案
   明示实际来源链。

## Alternatives considered

- **env 覆盖只在“文件不存在”时写**：env 指向同一工作区时无法更新 sessionId；按来源/工作区比较更精确。
  否决。
- **在 startup 里再写一份 `~` 展开**：`doctor/dsh-home` 已是同语义正本；复制会漂移。否决。
- **`existsSync` 后再补 `lstatSync` 判断**：悬空 symlink 的 `existsSync` 仍 false；必须先 lstat。
  否决。
- **doctor 继续接受 workspace/.env 作为“宽松来源”**：那不是 DSH 实际读入链，正是假绿来源。否决。

## Consequences

- 临时 env 试用不再破坏用户默认工作区/会话绑定；`~/` 配置可用。
- 悬空 symlink 在工作区配置的 show/set/unset/clear 全部 fail-loud，不留安全哨兵盲区。
- doctor 对空白 key、非 refs 嵌套键、workspace/.env 报 `ok:false`；合法顶层/`refs`/启动目录 `.env`
  仍通过。
- 新增启动/诊断路径复用 `expandHomePath` 与 DSH 加载链口径，不另写宽松判定。

## Verification

- `node_modules/.bin/vitest run --project spec tests/pack/startup/startup.spec.ts tests/pack/defaults/defaults-command.spec.ts tests/pack/scripts/credentials-status.spec.ts`
  （注入旧无条件写/去 tilde、旧 `existsSync` 快路径、旧 YAML/workspace-env 判定后转红，还原后绿）。
- `node checks/verify/verify.ts`、`pnpm test`、`pnpm typecheck`。

## Related

- BUG-802（`_backlog/_archived/fixed_bugs/BUG-802-startup-settings-clobbers-saved-on-env-override-and-misses-tilde.md`）
- BUG-809（`_backlog/_archived/fixed_bugs/BUG-809-defaults-command-skips-dangling-symlink-and-doctor-credentials-false-green.md`）
