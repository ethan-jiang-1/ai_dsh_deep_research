// Snapshot smoke 的模式判据（W1-1）——把「回放只读 / 刷新写期望」从 argv 分支抽成纯函数，
// 既让 smoke 壳变薄，也让互斥/缺 --why 的行为可被 keyless 直测。
//
// 语义：
// - 默认 = 回放（readOnly=false 但脚本本身不写；显式 readOnly 用于 CI 环境级声明）；
// - `--read-only` 或 `DSH_SNAPSHOT=replay` → readOnly=true；
// - `--update-expected` → updateExpected=true（ui 渲染金标准），必须带非空 `--why`；
// - `--update-workspace-expected` → updateWorkspaceExpected=true（workspace.expected 终态世界树，
//   vendor 规则下的**独立 oracle**：--update-expected 不碰它，必须单独显式声明），同样必须带 `--why`；
// - `--refresh-sidecars` → refreshSidecars=true（vendor `refresh` 的本仓落地：keyless 重放已提交脚本，
//   只从 live 组装出的请求回写 persona / 工具表侧车；fixture 正文与录制身份不动），必须带 `--why`；
// - `--read-only`/`DSH_SNAPSHOT=replay` 与三种写模式互斥；
// - `DSH_SNAPSHOT` 只认 `replay`（record 不走本脚本：record 归 record-role-fixture；
//   refresh = --update-expected / --update-workspace-expected / --refresh-sidecars）。
/** @param {{ argv: string[], env?: Record<string, string | undefined> }} opts */
export function resolveSnapshotMode({ argv, env = {} }) {
  const updateExpected = argv.includes('--update-expected')
  const updateWorkspaceExpected = argv.includes('--update-workspace-expected')
  const refreshSidecars = argv.includes('--refresh-sidecars')
  const whyIndex = argv.indexOf('--why')
  // BUG-164：`--why` 的下一个 argv 必须是载体 token；缺值时后面的 flag（--port/--case…）
  // 不能被当成理由。空串/纯空白同判缺值。
  const rawWhy = whyIndex === -1 ? null : (argv[whyIndex + 1] ?? null)
  const why = rawWhy === null ? null : rawWhy.trim()
  const mode = env.DSH_SNAPSHOT ?? ''
  if (mode !== '' && mode !== 'replay') {
    throw new Error(`DSH_SNAPSHOT=${mode} 不支持——本脚本只回放；refresh 用 --update-expected / --update-workspace-expected / --refresh-sidecars，record 用 tools/record/record-role-fixture`)
  }
  const readOnly = argv.includes('--read-only') || mode === 'replay'
  const writes = updateExpected || updateWorkspaceExpected || refreshSidecars
  if (writes && readOnly) {
    throw new Error('--read-only 与 --update-expected/--update-workspace-expected/--refresh-sidecars 互斥——回放不许写期望；刷新时显式去掉 --read-only/DSH_SNAPSHOT=replay')
  }
  const whyMissing = why === null || why === '' || why.startsWith('-')
  if (updateExpected && whyMissing) {
    throw new Error('--update-expected 必须带 --why <载体>（issue/Note/卡的仓内路径或 none）——金标准重录是合同变更，不许无理由重写；值不能是另一个 flag')
  }
  if (updateWorkspaceExpected && whyMissing) {
    throw new Error('--update-workspace-expected 必须带 --why <载体>——终态世界树是独立 oracle（vendor：record/refresh 不重写它），重写是合同变更，不许无理由')
  }
  if (refreshSidecars && whyMissing) {
    throw new Error('--refresh-sidecars 必须带 --why <载体>——persona / 工具表金标准重写是合同变更，不许无理由')
  }
  return { readOnly, updateExpected, updateWorkspaceExpected, refreshSidecars, why }
}
