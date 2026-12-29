// cjk-source.test.ts — client/lib 源码里的「UI 中文硬编码」扫描守卫（BUG-055 的失败类）。
//
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as ts from 'typescript'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SRC = join(ROOT, 'packages', 'deep-research-pack', 'src')
const CJK = /[\u4e00-\u9fff]/
const ALLOWED = new Map([
  ['client/method-library/coach-prompts.ts', '发给方法编辑模型的内部指令（非 UI）'],
  ['client/method-library/operation-prompts.ts', '发给方法编辑模型的工具指令（非 UI）'],
  ['lib/shared/config-tables.ts', '内置打法内容/领域示范/模型入口指令（产品数据 + 模型面）'],
  ['lib/shared/credentials-parse.ts', 'Host doctor/CLI 凭据校验与诊断文案（非浏览器 UI；仅 Node doctor 与外部无头服务消费）'],
  ['lib/method-library/library-fold.ts', 'method-library.md 磁盘格式与发给 Lead 的指令（非 UI）'],
  ['lib/method-library/method-draft.ts', 'method-draft 磁盘格式的解析/序列化正本（非 UI）'],
  ['lib/method-library/method-of-question.ts', 'question.md 方法节的解析标签（磁盘格式）'],
  ['lib/method-library/method-library-operation.ts', 'wire 命令标记（非 UI）'],
  ['lib/method-library/method-library-write.ts', 'Host 工具回执/校验消息（模型面）'],
  ['lib/method-library/method-index.ts', '注入 Lead research:method-index 系统的 Tier 1 轻索引格式文本（模型面，非 UI）'],
  ['lib/events/hitl-fold.ts', 'ask_user_question 签名匹配串（数据谓词，非 UI）'],
  ['lib/review/review-readiness.ts', '门禁/驾驶舱共用的 readiness 判据诊断（Node 门禁消费 detail；client 只读 pass/source，非 UI）'],
  ['lib/plan/plan-core.ts', 'plan.md 纯解析与默认诊断文案（非 UI；驾驶舱由 plan-index 经 i18n 字典投影）'],
  ['lib/plan/plan-validate.ts', 'plan.md 运行期写后纠偏与离线门 P 共用校验诊断（模型面/门禁面，非 UI）'],
  ['lib/run/artifact-codec.ts', '11 类研究工件运行期写后纠偏注册表与诊断提示（自 guards/policy.ts 收口，模型面/门禁面，非 UI）'],
  ['lib/run/protocol-schema.ts', 'protocol.json 磁盘枚举与运行期/离线门禁共用校验诊断（模型面/门禁面，非 UI）'],
  ['lib/run/evidence-matrix.ts', 'evidence/*.md 磁盘格式小节标题（## 原文摘录 / ## 解读；模型面/门禁面，非 UI）'],
  ['lib/run/readable-schema.ts', 'final/readable*.md 磁盘六节标题与运行期/离线门 C 共用校验诊断（模型面/门禁面，非 UI）'],
  ['lib/run/topics-schema.ts', 'topics.md 磁盘字段与运行期/离线门禁共用校验诊断（模型面/门禁面，非 UI）'],
  ['lib/run/verdicts-schema.ts', 'review/claims.json 与 verdicts-r<N>.json 运行期/离线审计共用校验诊断（模型面/门禁面，非 UI）'],
  ['client/contract/delivery-watch.ts', '交付监听失败的 console 诊断（运行日志，非 UI）'],
  ['content/index.ts', 'systemPrompt 注入的研究手册正文（模型面）'],
  ['fetch-fallback/policy.ts', '抓取回退正文的来源标记与失败说明（模型面）'],
  ['method-library-tool.ts', 'Host 方法库工具的 description/校验消息（模型面）'],
  ['startup/index.ts', 'Host 启动期工作区登记/会话创建的诊断（运行日志）'],
  ['startup/settings.ts', 'Host 工作区校验的失败消息（CLI/日志面）'],
])
function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'locales' ? [] : walk(full)
    return /\.tsx?$/.test(entry.name) ? [full] : []
  })
}
function insideConsoleCall(node: ts.Node): boolean {
  for (let parent: ts.Node | undefined = node.parent; parent !== undefined; parent = parent.parent) {
    if (!ts.isCallExpression(parent)) continue
    let hasConsole = false
    const scan = (n: ts.Node): void => {
      if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'console') hasConsole = true
      ts.forEachChild(n, scan)
    }
    scan(parent.expression)
    if (hasConsole) return true
  }
  return false
}
function cjkLiteralsOf(fileName: string, text: string): Array<{ line: number; text: string }> {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const lines = text.split(/\r?\n/)
  const hits: Array<{ line: number; text: string }> = []
  const visit = (node: ts.Node): void => {
    const value = ts.isStringLiteral(node)
      || ts.isNoSubstitutionTemplateLiteral(node)
      || ts.isJsxText(node)
      || ts.isTemplateHead(node)
      || ts.isTemplateMiddle(node)
      || ts.isTemplateTail(node)
      ? node.text
      : null
    if (value !== null && CJK.test(value) && !insideConsoleCall(node)) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
      if (!(lines[line] ?? '').includes('i18n-ignore')) hits.push({ line: line + 1, text: value.trim() })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return hits
}
test('CJK 扫描器自检：组件字面量红、i18n-ignore 豁免、console 日志不咬', () => {
  const bad = cjkLiteralsOf('probe.tsx', 'export const A = () => <div>中文</div>\nexport const B = \'中文\'\n')
  assert.equal(bad.length, 2, '组件 JSX 文本与字符串字面量都应命中')
  const ignored = cjkLiteralsOf('probe.ts', "const B = '中文' // i18n-ignore: data key\n")
  assert.deepEqual(ignored, [], 'i18n-ignore 行应豁免')
  const logged = cjkLiteralsOf('probe.ts', 'console.error(\'中文\', String(cause))\n')
  assert.deepEqual(logged, [], 'console 日志不是 UI 文案，不应命中')
})
test('client/lib 源码：除已登记的模型面/数据面/格式面外，不得出现中文字面量', () => {
  const offenders = []
  for (const root of [join(SRC, 'client'), join(SRC, 'lib')]) {
    for (const full of walk(root)) {
      const rel = relative(SRC, full).split('\\').join('/')
      if (rel === 'client/locales.ts' || ALLOWED.has(rel)) continue
      for (const hit of cjkLiteralsOf(full, readFileSync(full, 'utf8'))) {
        offenders.push(`${rel}:${hit.line} ${JSON.stringify(hit.text)}`)
      }
    }
  }
  assert.deepEqual(offenders, [], `以下源码在 UI 面写死中文（改用字典 key；模型面请移入允许清单并写理由）：\n${offenders.join('\n')}`)
})
// 负例留证 2026-11-12：BUG-069——显示位必须经 builtin-display 投影，canonical 只做键。
test('BUG-069 内置内容的显示位必须经 builtin-display（定向源面守卫，不扫全仓）', () => {
  const read = (rel: string): string => readFileSync(join(SRC, rel), 'utf8')
  const sectionOf = (text: string, startMarker: string, endMarker: string): string => {
    const start = text.indexOf(startMarker)
    assert.notEqual(start, -1, `源码缺标记 ${startMarker}`)
    const end = text.indexOf(endMarker, start)
    return text.slice(start, end === -1 ? undefined : end)
  }
  const library = read('client/method-library/MethodLibraryView.tsx')
  assert.match(library, /name=\{displayNameOf\(entry\.name, props\.t\)\}/, '内置参考列表的名称必须走 displayNameOf')
  assert.match(library, /summary=\{displaySummaryOf\(entry\.name, props\.t\)\}/, '内置参考列表的摘要必须走 displaySummaryOf')
  assert.match(library, /key=\{entry\.name\}/, 'canonical name 仍是列表 key')
  assert.match(library, /selectedName === entry\.name/, 'canonical name 仍是选中键')
  assert.match(library, /selectBuiltin\(entry\.name\)/, 'canonical name 仍是选择动作的键')
  const views = read('client/method-library/views.tsx')
  const builtinView = sectionOf(views, 'export function BuiltinView', 'export function ReadMineView')
  assert.match(builtinView, /displayBuiltinOf\(entry, t\)/, 'BuiltinView 必须整条投影')
  assert.doesNotMatch(builtinView, /\{entry\.(name|summary|sections)/, 'BuiltinView 不得直接渲染 canonical 名称/摘要/四字段')
  const sourceView = sectionOf(views, 'export function SourceSelectionView', 'export function MethodSummaryView')
  assert.match(sourceView, /displayBuiltinOf\(selectedBuiltin, t\)/, 'SourceSelectionView 的预览必须走投影')
  assert.match(sourceView, /displayNameOf\(entry\.name, t\)/, 'SourceSelectionView 的内置候选项必须走 displayNameOf')
  assert.doesNotMatch(sourceView, /\{entry\.name\}<\/button>/, '内置候选项不得直接渲染 canonical name')
  assert.doesNotMatch(sourceView, /\{selectedBuiltin\.(name|sections)/, '内置预览不得直接渲染 canonical name/sections')
  assert.equal(existsSync(join(SRC, 'client/ResearchConfigTab.tsx')), false, '已退役的 ResearchConfigTab.tsx 不得残留')
  assert.equal(existsSync(join(SRC, 'client/research-config/LegacyManagementPane.tsx')), false, '已退役的 LegacyManagementPane.tsx 不得残留')
  const draftState = read('client/method-library/useDraftState.ts')
  assert.match(draftState, /displayBuiltinOf\(entry, t\)/, 'startBuiltinSource 的预填必须走显示投影')
  assert.match(draftState, /setSelectedBuiltinSource\(entry\)/, 'selectedBuiltinSource 必须保持 canonical')
  assert.doesNotMatch(read('client/method-library/coach-prompts.ts'), /builtin-display/, 'coach-prompts 是模型面，不得引用显示投影')
  assert.match(read('client/apply.ts'), /scoped\.locale\.subscribe\(\(\) => \{ void migrateKnownCoachTitles\(\) \}\)/,
    'apply.ts 必须在 locale 快照变化时调用 migrateKnownCoachTitles')
})
test('允许清单：每件都存在（防清单腐烂）', () => {
  const missing = [...ALLOWED.keys()].filter(rel => !existsSync(join(SRC, rel)))
  assert.deepEqual(missing, [], `允许清单条目已不存在：${missing.join(', ')}`)
})
