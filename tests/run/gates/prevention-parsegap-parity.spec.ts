// prevention-parsegap-parity.spec.ts — 判据同源差分表（2026-12-20 classics 复盘 C2）。
//
// 同一输入必须让 discovery / policy / reader 与 vendor 真函数说同一种话；这里集中放
// 已证真发生过的漏口（含中文/大写 HTML、Windows 路径、vendor encodeSegment 目录名）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { htmlViewNamesOf, htmlViewNameForVersion } from '../../../packages/deep-research-pack/src/client/research-final/html-views.ts'
import { artifactPolicyOf, isHtmlViewFileName } from '../../../packages/deep-research-pack/src/lib/run/artifact-read.ts'
import { readPolicyOf } from '../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import { finalPathOf, finalPathOfWithin } from '../../../packages/deep-research-pack/src/lib/run/final-target.ts'
import { normalizeGuardPath } from '../../../packages/deep-research-pack/src/guards/policy.ts'
import { readRawSessionFallback } from '../../../packages/deep-research-pack/src/session-log-fallback.ts'
import { encodeSegment } from '../../../vendor/dsh/packages/session/session-persistence-jsonl/src/format.ts'

test('prevention parsegap：HTML 文件名在 discovery / policy / EOF reader 三处同判（含非 ASCII/大写）', () => {
  const names = ['report-v1.html', '报告-v1.html', 'Report.HTML', 'visual.html']
  for (const name of names) {
    assert.equal(isHtmlViewFileName(name), true, name)
    assert.deepEqual(htmlViewNamesOf([name]), [name], `discovery 必须收 ${name}`)
    assert.deepEqual(artifactPolicyOf(`final/${name}`), { nonEmpty: true, json: false }, `policy 必须收 ${name}`)
    assert.equal(readPolicyOf(`final/${name}`), 'eof', `${name} 必须整读，不能落 40 行截断`)
  }
  assert.deepEqual(htmlViewNamesOf(['v1.md', ...names]).filter(n => names.includes(n)).sort(), [...names].sort())
  for (const name of htmlViewNamesOf(names)) {
    assert.notEqual(artifactPolicyOf(`final/${name}`), null, `discovery 命中 ${name} 必须能被 policy 读`)
  }
  assert.equal(htmlViewNameForVersion(['report-v1.html', 'report-v2.html'], 1), 'report-v1.html', '版本选择同源')
  assert.equal(artifactPolicyOf('final/../evil.html'), null, '同源 helper 仍拒绝跨目录')
})

test('prevention parsegap：Windows/盘符路径在 guard 归一与 final 路径归属两侧一致', () => {
  const cwd = 'C:\\Users\\me\\ws'
  const absolute = `${cwd}\\drt_x\\final\\v1.md`
  assert.equal(finalPathOfWithin(absolute, cwd), 'drt_x/final/v1.md', '盘符绝对路径按 cwd 归一')
  assert.equal(finalPathOfWithin('C:\\Users\\me\\other\\drt_x\\final\\v1.md', cwd), null, '另一 cwd 不得别名')
  assert.equal(finalPathOfWithin(absolute, undefined), null, '无 cwd 不猜')
  assert.equal(finalPathOf(absolute), 'drt_x/final/v1.md', '绝对盘符仍按终稿族后缀认')
  assert.equal(normalizeGuardPath(absolute, cwd), 'C:/Users/me/ws/drt_x/final/v1.md', 'guard 归一不得丢盘符根')
  assert.equal(
    normalizeGuardPath('C:\\Users\\me\\ws\\x\\..\\drt_x\\final\\v1.md', cwd),
    'C:/Users/me/ws/drt_x/final/v1.md', '盘符下的 .. 仍以 C:/ 为根',
  )
  assert.equal(finalPathOfWithin('/Users/me/ws/drt_x/final/v1.md', '/Users/me/ws'), 'drt_x/final/v1.md', 'POSIX 负控')
})

test('prevention parsegap：readRawSessionFallback 的会话目录名与 vendor encodeSegment 逐字一致', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-prevention-parsegap-'))
  try {
    const sessionsRoot = join(root, 'sessions')
    const ids = ['../sneaky', 'weird/id~0', '..', 'drt_demo']
    for (const id of ids) {
      const encoded = encodeSegment(id)
      assert.equal(encoded.includes('/'), false, `encodeSegment(${id}) 必须单段`)
      const dir = join(sessionsRoot, 'group', encoded)
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'session.v4.jsonl'), [
        JSON.stringify({ type: 'session', version: 4, id }),
        JSON.stringify({ type: 'turn/start', seq: 0, time: 1, data: { turn: 1 } }),
      ].join('\n') + '\n')
      const got = readRawSessionFallback(id, { sessionsRoot })
      assert.ok(got !== undefined, `vendor 编码目录 ${encoded} 必须被找到`)
      assert.equal(got.events.length, 1)
    }
    assert.equal(readRawSessionFallback('absent-id', { sessionsRoot }), undefined, '负控：不存在的 id 仍返回 undefined')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
