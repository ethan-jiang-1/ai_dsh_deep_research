// approval-ux.spec.ts — 审批 UX 产品面守卫（keyless，纯 fs 扫描）。
// 合同 = docs/contracts/approval-ux.md。正常启动与运行不依赖 DSH 审批弹窗：
//   ① 模型可见面（presets/ workers/ content/）不得出现权限升级或全权指令；
//   ② 产品可执行源码（src/、scripts/）不得直接请求 approval 服务（正常路径不产生审批请求）。
// 负例留证 2026-12-17：向 content/ 临时写入含 sandbox_permissions 的文件 → ① 红；
//   向 src/ 写入含 ctx.approval.request( 的文件、向 scripts/ 写入含 ctx["approval"] 的文件 → ② 红；删除后双绿。
// 不证明：vendor 宿主或用户显式例外下的审批行为（其默认面由权限表与升级守卫测试覆盖）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { PACK } from '../preset-helpers.ts'

function filesUnder(dir: string): string[] {
  const out: string[] = []
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile()) out.push(full)
    }
  }
  walk(dir)
  return out.sort()
}

test('① 模型可见面不出现权限升级/全权指令', () => {
  const files = ['presets', 'workers', 'content'].flatMap(dir => filesUnder(join(PACK, dir)))
  const offenders = files.filter((file) => {
    const text = readFileSync(file, 'utf8')
    return text.includes('sandbox_permissions') || text.includes('danger-full-access')
  })
  assert.deepEqual(
    offenders.map(file => relative(PACK, file).split('\\').join('/')),
    [],
    '模型可见面出现 sandbox_permissions / danger-full-access——正常路径零审批要求指令与工具只留在工作区',
  )
})

test('② 产品源码不直接请求 approval 服务', () => {
  const files = ['src', 'scripts']
    .flatMap(dir => filesUnder(join(PACK, dir)))
    .filter(file => /\.(?:ts|tsx|mjs|js)$/.test(file))
  const requestsApproval = new RegExp([
    String.raw`(?:ctx|this\.ctx)\s*(?:\.\s*approval\b|\[\s*['"]approval['"]\s*\])`,
    String.raw`(?:ctx|this\.ctx)\s*\.\s*get\s*\(\s*['"]approval['"]\s*\)`,
    String.raw`\bapproval\s*(?:\.\s*request|\[\s*['"]request['"]\s*\])\s*\(`,
  ].join('|'))
  const offenders = files.filter(file => requestsApproval.test(readFileSync(file, 'utf8')))
  assert.deepEqual(
    offenders.map(file => relative(PACK, file).split('\\').join('/')),
    [],
    '产品源码直接请求 approval 服务——正常路径不得让用户面对审批弹窗',
  )
})
