// startup-settings-pbt.spec.ts — home 级产品设置的 fast-check 合并/恢复/隔离属性（Issue 5 / A1）。
//
// 不变量：① 任意合法 patch 序列经 writeSettings 后 readSettings 精确反映最后有效值（旧值不被 undefined 抹掉）；
//        ② 坏 JSON 可恢复路径先留 `.corrupt` 再覆盖；③ 启动工作区 env 优先、settings 次之，且受保护根拒绝。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readSettings,
  resolveStartupWorkspace,
  settingsPath,
  writeSettings,
} from '../../../packages/deep-research-pack/src/startup/settings.ts'

const nonBlank = fc.string({ minLength: 1, maxLength: 40 }).filter(value => value.trim() !== '' && !/[\r\n]/.test(value))

test('PBT: 任意 patch 序列合并写读保真（undefined 不抹旧值，schema 恒为 2）', () => {
  fc.assert(
    fc.property(
      fc.array(fc.record({
        workspace: fc.option(nonBlank, { nil: null }),
        sessionId: fc.option(nonBlank, { nil: null }),
      }), { maxLength: 6 }),
      (patches) => {
        const home = mkdtempSync(join(tmpdir(), 'settings-pbt-'))
        const env = { DSH_HOME: home, HOME: home }
        try {
          let workspace: string | undefined
          let sessionId: string | undefined
          for (const patch of patches) {
            const next = writeSettings({
              ...(patch.workspace === null ? {} : { workspace: patch.workspace }),
              ...(patch.sessionId === null ? {} : { sessionId: patch.sessionId }),
            }, env)
            if (patch.workspace !== null) workspace = patch.workspace
            if (patch.sessionId !== null) sessionId = patch.sessionId
            const read = readSettings(env)
            assert.equal(read.ok, true)
            if (read.ok) {
              assert.equal(read.value.schemaVersion, 2)
              assert.equal(read.value.workspace, workspace)
              assert.equal(read.value.sessionId, sessionId)
              assert.equal(read.value.updatedAt, next.updatedAt)
            }
          }
          if (patches.length === 0) assert.equal(readSettings(env).ok, false)
        } finally {
          rmSync(home, { recursive: true, force: true })
        }
      },
    ),
    { numRuns: 20 },
  )
})

test('坏设置文件：只读不写副作用；quarantineCorrupt 先留 .corrupt 再允许 writeSettings 覆写', () => {
  const home = mkdtempSync(join(tmpdir(), 'settings-pbt-'))
  const env = { DSH_HOME: home, HOME: home }
  try {
    const path = settingsPath(env)
    mkdirSync(join(home, 'deep-research'), { recursive: true })
    writeFileSync(path, '{not-json')
    assert.equal(readSettings(env).ok, false)
    assert.equal(readSettings(env, { quarantineCorrupt: true }).ok, false)
    const backups = readdirSync(join(home, 'deep-research')).filter(f => f.startsWith('settings.json.corrupt.'))
    assert.equal(backups.length, 1)
    assert.equal(readFileSync(join(home, 'deep-research', backups[0]!), 'utf8'), '{not-json')
    writeSettings({ workspace: '/tmp/settings-workspace' }, env)
    const read = readSettings(env)
    assert.equal(read.ok, true)
    if (read.ok) assert.equal(read.value.workspace, '/tmp/settings-workspace')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('启动工作区：env 覆盖 settings；HOME / dshHome / packRoot 受保护', () => {
  const home = mkdtempSync(join(tmpdir(), 'settings-home-'))
  const ws = mkdtempSync(join(tmpdir(), 'settings-ws-'))
  const envHome = mkdtempSync(join(tmpdir(), 'settings-env-home-'))
  try {
    const env = { DSH_HOME: envHome, HOME: envHome }
    writeSettings({ workspace: ws }, env)
    const fromSettings = resolveStartupWorkspace({ ...env }, { home: envHome, dshHome: envHome, packRoot: home })
    assert.equal(fromSettings?.source, 'settings')
    assert.equal(fromSettings?.path, ws)
    assert.equal(fromSettings?.problem, null)
    const override = resolveStartupWorkspace({ ...env, DEEP_RESEARCH_WORKSPACE: ws }, { home: envHome, dshHome: envHome, packRoot: home })
    assert.equal(override?.source, 'env')
    const protectedHome = resolveStartupWorkspace({ ...env, DEEP_RESEARCH_WORKSPACE: envHome }, { home: envHome, dshHome: envHome })
    assert.notEqual(protectedHome?.problem, null)
  } finally {
    rmSync(home, { recursive: true, force: true })
    rmSync(ws, { recursive: true, force: true })
    rmSync(envHome, { recursive: true, force: true })
  }
})
