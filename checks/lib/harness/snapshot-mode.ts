// Snapshot smoke 的模式判据（W1-1）——把「回放只读 / 刷新写期望」从 argv 分支抽成纯函数，
// 既让 smoke 壳变薄，也让互斥/缺 --why 的行为可被 keyless 直测。
export function resolveSnapshotMode(
  { argv, env = {} }: { argv: string[]; env?: Record<string, string | undefined> },
) {
  const updateExpected = argv.includes('--update-expected')
  const updateWorkspaceExpected = argv.includes('--update-workspace-expected')
  const refreshSidecars = argv.includes('--refresh-sidecars')
  const whyIndex = argv.indexOf('--why')
  // BUG-164：`--why` 的下一个 argv 必须是载体 token；缺值时后面的 flag（--port/--case…）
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
