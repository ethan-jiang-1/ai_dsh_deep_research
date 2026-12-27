// ci-workflow.ts — GitHub Actions 工作流结构解析与执行面/写入侧契约（D55 补强；keyless）。
//
// 权威解析层：直接调用本仓锁定的 `yaml@2` 解析标准 YAML 1.2 文档（彻底退役 360 行手写缩进/flow
// 状态机；语法错或重复键一律 fail-closed 返回空执行面并在写入侧门报错）。
//
// 双面防线：
//   1. 读取侧 `executedSmokeFiles`：job 在 `all-checks-passed.needs`、job/step 无跳过或 `continue-on-error`、
//      `run` 在 `bash -eo pipefail` 语义下真实执行且失败能令 step 非零退出；
//   2. 写入侧 `ciWorkflowRunProblems`（S2b 生产者门）：本仓 `.github/workflows/*.yml` 凡提及
//      `checks/smoke/` 的 `run:` 步骤，每条 smoke 调用行必须符合规范可执行命令白名单（禁 `||` 吞错、
//      禁 `;` 串联、禁 `!` 取反、禁子 shell、禁 `set +e`）。
import { yaml } from './workspace-parsers.ts'
import { isRecord } from '../shared/unknown-readers.ts'

/** 一条 shell 命令段与它后随的控制运算符（`&&` / `||` / `;` / `|` / `&`；末段 = null）。 */
export interface CommandSegment {
  command: string
  sepAfter: string | null
}

/** 工作流的一步（`run` 缺失 = null；`rawIf` 保留原始 YAML 值给条件判定）。 */
export interface WorkflowStep {
  name: string
  uses: string | null
  shell: string | null
  with: Record<string, unknown> | null
  if: string
  rawIf: unknown
  continueOnError: boolean
  run: string | null
}

/** 工作流的一个 job。 */
export interface WorkflowJob {
  id: string
  needs: string[]
  if?: string
  disabled: boolean
  conditional: boolean
  continueOnError: boolean
  steps: WorkflowStep[]
}

/** `parseWorkflow` 的解析结果（`yamlErrors` 非空 = fail-closed 空执行面）。 */
export interface ParsedWorkflow {
  events: string[]
  jobs: WorkflowJob[]
  yamlErrors: string[]
}

/** yaml 访问器里的 pair 最小面（`workspace-parsers` 的 yaml 是运行时加载，源码里拿不到它的 Node 类型）。 */
interface YamlPairLike {
  key: unknown
  value?: { tag?: string | null } | null
}

/** 标量节点的 `.value`（非对象/无该字段 → undefined；用于 `isScalar` 之后的读值）。 */
const yamlScalarValue = (node: unknown): unknown =>
  node !== null && typeof node === 'object' && 'value' in node ? node.value : undefined

/** 数组形状谓词（显式给 `readonly unknown[]`：`Array.isArray` 会把元素面收成 `any[]`）。 */
const isUnknownArray = (value: unknown): value is readonly unknown[] => Array.isArray(value)

// 保留本地 textOf（不迁 canonical）：本版对 null 给 `"null"`、非字符串全走 JSON 序列化，分支与 canonical 不同。
/** unknown → 文本：字符串原样，其余走 JSON 序列化（不用 `[object Object]` 隐式转换）。 */
const textOf = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value) || '')

/** GitHub Actions 条件表达式归一（YAML 注释与外层引号已由 yaml@2 词法层剥除）。 */
function normalizeExpression(expr: unknown): string {
  if (expr === undefined || expr === null) return ''
  if (typeof expr === 'boolean' || typeof expr === 'number') return String(expr).toLowerCase()
  if (typeof expr !== 'string') return '__non_scalar__'
  const trimmed = expr.trim()
  const unwrapped = trimmed.replace(/^\$\{\{\s*([\s\S]*?)\s*\}\}$/, '$1').trim()
  return unwrapped.toLowerCase()
}

const isFalseExpr = (expr: unknown): boolean => ['false', '!true', '0'].includes(normalizeExpression(expr))
const isTrueExpr = (expr: unknown): boolean => normalizeExpression(expr) === 'true'
const isAlwaysExpr = (expr: unknown): boolean => ['true', 'always()', 'success()'].includes(normalizeExpression(expr))

function extractEvents(rawOn: unknown): string[] {
  if (typeof rawOn === 'string') return rawOn.trim() === '' ? [] : [rawOn.trim()]
  if (isUnknownArray(rawOn)) {
    return rawOn
      .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
      .map(item => item.trim())
  }
  if (isRecord(rawOn)) return Object.keys(rawOn)
  return []
}

function extractNeeds(rawNeeds: unknown): string[] {
  if (typeof rawNeeds === 'string') return rawNeeds.trim() === '' ? [] : [rawNeeds.trim()]
  if (isUnknownArray(rawNeeds)) {
    return rawNeeds
      .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
      .map(item => item.trim())
  }
  return []
}

/** 去掉 shell 行尾注释（引号内 # 不算）；行首或空白后的 # 才是注释。 */
function stripShellComment(line: string): string {
  let single = false
  let double = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] ?? ''
    if (ch === '\\' && !single) {
      i += 1
      continue
    }
    if (ch === "'" && !double) single = !single
    else if (ch === '"' && !single) double = !double
    else if (ch === '#' && !single && !double && (i === 0 || /\s/.test(line[i - 1] ?? ''))) return line.slice(0, i)
  }
  return line
}

/** 引号敏感地按 shell 控制运算符切段；每段记录后随运算符（`&&`/`||`/`;`/`|`/`&`）。 */
function splitCommands(line: string): CommandSegment[] {
  const out: CommandSegment[] = []
  let buffer = ''
  let single = false
  let double = false
  const push = (sepAfter: string | null): void => {
    const command = buffer.trim()
    if (command !== '') out.push({ command, sepAfter })
    buffer = ''
  }
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] ?? ''
    if (ch === '\\' && !single) {
      buffer += ch
      if (i + 1 < line.length) buffer += line[++i] ?? ''
      continue
    }
    if (ch === "'" && !double) single = !single
    else if (ch === '"' && !single) double = !double
    if (!single && !double) {
      const pair = line.slice(i, i + 2)
      if (pair === '&&' || pair === '||') {
        push(pair)
        i += 1
        continue
      }
      if (ch === ';' || ch === '|') {
        push(ch)
        continue
      }
      if (ch === '&' && line[i - 1] !== '>' && line[i + 1] !== '>') {
        push('&')
        continue
      }
    }
    buffer += ch
  }
  push(null)
  return out
}

/** 非注释、非 heredoc 载荷的 shell 逻辑行列表。 */
function activeShellLines(runText: unknown): string[] {
  const lines: string[] = []
  let heredoc: string | null = null
  for (const raw of textOf(runText).replace(/\r\n?/g, '\n').split('\n')) {
    if (heredoc !== null) {
      if (raw.trim() === heredoc) heredoc = null
      continue
    }
    const code = stripShellComment(raw)
    const marker = /<<-?\s*['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?/.exec(code)
    if (marker !== null) {
      heredoc = marker[1] ?? null
      lines.push(code.slice(0, marker.index).trim())
      continue
    }
    if (code.trim() !== '') lines.push(code.trim())
  }
  return lines.filter(line => line !== '')
}

const quoteAwareWords = (segment: string): string[] => {
  const out: string[] = []
  let buffer = ''
  let quote: string | null = null
  for (let i = 0; i < segment.length; i += 1) {
    const ch = segment[i] ?? ''
    if (ch === '\\' && quote !== "'") {
      if (i + 1 < segment.length) buffer += segment[++i] ?? ''
      continue
    }
    if (quote !== null) {
      if (ch === quote) quote = null
      else buffer += ch
      continue
    }
    if (ch === "'" || ch === '"') { quote = ch; continue }
    if (/\s/.test(ch)) {
      if (buffer !== '') { out.push(buffer); buffer = '' }
      continue
    }
    buffer += ch
  }
  if (buffer !== '') out.push(buffer)
  return out
}

const WRAPPERS = new Set(['env', 'command', 'sudo', 'time', 'exec', 'nohup'])
const isKnownFailure = (cmd: string): boolean => /^(?:false|!\s*true|exit(?:\s+[1-9]\d*)?)$/.test(cmd.trim())
const isUnconditionalExit = (cmd: string): boolean => /^(?:exit(?:\s+\d+)?|return(?:\s+\d+)?)$/.test(cmd.trim())

/** 剥除前导分组括号、环境变量赋值与 shell wrapper，返回可判命令词表。 */
function stripCommandPrefix(rawSegment: string): string[] {
  let words = quoteAwareWords(rawSegment.trim())
  while (words[0] === '(' || words[0] === '{') words = words.slice(1)
  while (words.at(-1) === ')' || words.at(-1) === '}') words = words.slice(0, -1)
  const headWord = words[0]
  if (headWord !== undefined && headWord.startsWith('(')) words[0] = headWord.slice(1)
  const tailWord = words.at(-1)
  if (tailWord !== undefined && tailWord.endsWith(')')) words[words.length - 1] = tailWord.slice(0, -1)
  while (words.length > 0) {
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0] ?? '')) { words = words.slice(1); continue }
    if (WRAPPERS.has(words[0] ?? '')) { words = words.slice(1); continue }
    break
  }
  return words
}

function smokeFilesOfSegment(rawSegment: string): string[] {
  const trimmed = rawSegment.trim()
  // `! cmd` 会把失败反转为 0，不构成失败传播
  if (/^!(?:\s|$)/.test(trimmed)) return []
  const words = stripCommandPrefix(trimmed)
  if (words.length === 0) return []
  if ((words[0] ?? '').split('/').pop() !== 'node') return []
  return words.slice(1)
    .map((word) => {
      const match = /(?:^|\/)(checks\/smoke\/[A-Za-z0-9._-]+\.(?:e2e|entry)\.(?:ts|mjs))$/.exec(word.replace(/^\.\//, ''))
      return match === null ? null : (match[1] ?? '').slice('checks/smoke/'.length)
    })
    .filter((word): word is string => word !== null)
}

function mapWorkflowStep(rawStep: Record<string, unknown>): WorkflowStep {
  return {
    name: typeof rawStep.name === 'string' ? rawStep.name : '',
    uses: typeof rawStep.uses === 'string' ? rawStep.uses : null,
    shell: typeof rawStep.shell === 'string' ? rawStep.shell : null,
    with: isRecord(rawStep.with) ? rawStep.with : null,
    if: textOf(rawStep.if),
    rawIf: rawStep.if,
    continueOnError: isTrueExpr(rawStep['continue-on-error']),
    run: typeof rawStep.run === 'string' ? rawStep.run : null,
  }
}

function parseYamlRoot(text: unknown): { root: Record<string, unknown> | null; yamlErrors: string[] } {
  const doc = yaml.parseDocument(textOf(text), { uniqueKeys: true, prettyErrors: false })
  const tagErrors: string[] = []
  yaml.visit(doc, {
    Pair(_key: unknown, pair: YamlPairLike) {
      const tag = pair.value?.tag
      if (yaml.isScalar(pair.key) && yamlScalarValue(pair.key) === 'run' && tag) {
        tagErrors.push(`run 字段携带非标准 YAML tag (${tag})——请加引号（如 "! cmd"）或改为规范命令`)
      }
    },
  })
  if (doc.errors.length > 0 || tagErrors.length > 0) {
    return {
      root: null,
      yamlErrors: [...doc.errors.map((err: { message: string }) => err.message), ...tagErrors],
    }
  }
  const root = doc.toJS({ maxAliasCount: 50 })
  return { root: isRecord(root) ? root : null, yamlErrors: [] }
}

/**
 * 解析 composite action YAML 的 `runs.steps`（语法错或重复键 → yamlErrors 非空，steps 置空 fail-closed）。
 */
export function parseCompositeActionSteps(text: unknown): { steps: WorkflowStep[]; yamlErrors: string[] } {
  const { root, yamlErrors } = parseYamlRoot(text)
  if (yamlErrors.length > 0) return { steps: [], yamlErrors }
  const runs = root !== null && isRecord(root.runs) ? root.runs : null
  const rawSteps: unknown[] = runs !== null && Array.isArray(runs.steps) ? runs.steps : []
  return { steps: rawSteps.filter(isRecord).map(mapWorkflowStep), yamlErrors: [] }
}

/**
 * 解析工作流 YAML（语法错或重复键 → yamlErrors 非空，events/jobs 置空 fail-closed）。
 */
export function parseWorkflow(text: unknown): ParsedWorkflow {
  const { root, yamlErrors } = parseYamlRoot(text)
  if (yamlErrors.length > 0) return { events: [], jobs: [], yamlErrors }
  if (root === null) return { events: [], jobs: [], yamlErrors: [] }

  // YAML 1.1 历史兼容里裸 `on` 常被当布尔，yaml@2 默认 YAML 1.2 为字符串 `"on"`；防御性兼顾只在其一存在时读取
  const rawOn = Object.prototype.hasOwnProperty.call(root, 'on') ? root.on : undefined
  const events = extractEvents(rawOn)
  const rawJobs = isRecord(root.jobs) ? root.jobs : {}
  const jobs: WorkflowJob[] = []

  for (const [id, rawJob] of Object.entries(rawJobs)) {
    if (!isRecord(rawJob)) continue
    const hasIf = Object.prototype.hasOwnProperty.call(rawJob, 'if') && rawJob.if !== undefined && rawJob.if !== null
    const disabled = hasIf && isFalseExpr(rawJob.if)
    const conditional = hasIf && !disabled && normalizeExpression(rawJob.if) !== '' && !isAlwaysExpr(rawJob.if)
    const continueOnError = isTrueExpr(rawJob['continue-on-error'])
    const rawSteps: unknown[] = Array.isArray(rawJob.steps) ? rawJob.steps : []
    jobs.push({
      id,
      needs: extractNeeds(rawJob.needs),
      disabled,
      conditional,
      continueOnError,
      steps: rawSteps.filter(isRecord).map(mapWorkflowStep),
    })
  }
  return { events, jobs, yamlErrors: [] }
}

export const jobIds = (workflow: ParsedWorkflow): string[] => workflow.jobs.map(job => job.id)
export const eventKeys = (workflow: ParsedWorkflow): string[] => workflow.events

/**
 * 真正会执行且失败会使 required 聚合 job 变红的 smoke 文件名集合。
 */
export function executedSmokeFiles(text: unknown): Set<string> {
  const workflow = parseWorkflow(text)
  if (workflow.yamlErrors.length > 0) return new Set<string>()
  const aggregate = workflow.jobs.find(job => job.id === 'all-checks-passed')
  if (aggregate === undefined) return new Set<string>()
  const needed = new Set(aggregate.needs)
  const found = new Set<string>()

  for (const job of workflow.jobs) {
    if (job.disabled || job.conditional || job.continueOnError) continue
    if (!needed.has(job.id)) continue
    for (const step of job.steps) {
      if (step.continueOnError) continue
      if (step.rawIf !== undefined && step.rawIf !== null && textOf(step.rawIf).trim() !== '' && !isAlwaysExpr(step.rawIf)) {
        continue
      }
      if (typeof step.run !== 'string') continue

      let stepAborted = false
      for (const line of activeShellLines(step.run)) {
        if (stepAborted) break
        if (/^(?:if\s+false\b|set\s+\+e\b)/.test(line)) continue
        const segments = splitCommands(line)
        let lineFailed = false
        let skipRestOfAnd = false
        for (let i = 0; i < segments.length; i += 1) {
          const seg = segments[i]
          if (seg === undefined) continue
          const sepBefore = i === 0 ? null : (segments[i - 1]?.sepAfter ?? null)
          if (sepBefore === '&&' && skipRestOfAnd) {
            continue
          }
          if (sepBefore !== '&&') skipRestOfAnd = false
          if (isKnownFailure(seg.command)) {
            if (seg.sepAfter === '&&') {
              skipRestOfAnd = true
              lineFailed = true
              continue
            }
            if (seg.sepAfter !== '||') lineFailed = true
            continue
          }
          if (isUnconditionalExit(seg.command)) {
            stepAborted = true
            break
          }
          if (sepBefore === '&' || seg.sepAfter === '&') continue
          if (sepBefore === '||' || seg.sepAfter === '||') continue
          // 若同一行后续紧跟 `; exit N` 或 `; true`，在 bash -eo pipefail 下当前非末尾 `;` 段失败仍立刻中止退出非 0！
          for (const file of smokeFilesOfSegment(seg.command)) found.add(file)
        }
        if (lineFailed) stepAborted = true
      }
    }
  }
  return found
}

const CANONICAL_SMOKE_RUN_LINE = /^(?:source\s+tools\/env\.sh\s+&&\s+)?(?:[A-Za-z_][A-Za-z0-9_]*=(?:"[^"\n]*"|'[^'\n]*'|[^\s|;&`()<>!#]+)\s+)*node(?:\s+--import\s+tsx\/esm)?\s+checks\/smoke\/[A-Za-z0-9._-]+\.(?:e2e|entry)\.ts(?:\s+[^|;&`()<>!#]+)?$/

/**
 * 写入侧规范门（S2b）：校验工作流 YAML 合法性，且所有提及 `checks/smoke/` 的活动 shell 行必须
 * 严格遵守单命令规范形态（禁止 `||`、`;`、`!`、子 shell、`set +e` 等会制造解析歧义或吞错的写法）。
 */
export function ciWorkflowRunProblems(text: unknown, workflowLabel = 'workflow'): string[] {
  const workflow = parseWorkflow(text)
  if (workflow.yamlErrors.length > 0) {
    return workflow.yamlErrors.map(msg => `${workflowLabel}: YAML 解析失败——${msg}`)
  }
  const problems: string[] = []
  for (const job of workflow.jobs) {
    for (const step of job.steps) {
      if (typeof step.run !== 'string') continue
      const lines = activeShellLines(step.run)
      const mentionsSmoke = lines.some(line => line.includes('checks/smoke/'))
      if (!mentionsSmoke) continue
      for (const line of lines) {
        if (/^(?:.*\s)?set\s+\+e(?:\s|$)/.test(line)) {
          problems.push(`${workflowLabel} [job=${job.id}${step.name ? ` / ${step.name}` : ''}]: 含 smoke 的步骤禁止 set +e（会关闭 pipefail 失败传播）：${line}`)
          continue
        }
        if (!line.includes('checks/smoke/')) continue
        if (!CANONICAL_SMOKE_RUN_LINE.test(line)) {
          problems.push(`${workflowLabel} [job=${job.id}${step.name ? ` / ${step.name}` : ''}]: 非规范 smoke 调用行（只许 [source tools/env.sh &&] [ENV=x] node [--import tsx/esm] checks/smoke/<file> [flags]）：${line}`)
        }
      }
    }
  }
  return problems
}

/** 单个 CI 工作流文件文本输入。 */
export interface CompileCacheWorkflowFile {
  readonly file: string
  readonly text: unknown
}

/** `compileCacheRedirectProblems` 的输入。 */
export interface CompileCacheCheckInput {
  readonly setupActionText: unknown
  readonly workflows: readonly CompileCacheWorkflowFile[]
}

/** `compileCacheRedirectProblems` 的结果（`checkedNodeJobs` 用于防空语料）。 */
export interface CompileCacheCheckResult {
  readonly checkedNodeJobs: number
  readonly problems: string[]
}

const COMPILE_CACHE_REDIRECT_RE = /NODE_COMPILE_CACHE=\$\{\{\s*runner\.temp\s*\}\}\/node-compile-cache["']?\s*>>\s*["']?\$GITHUB_ENV["']?/

function isValidCompileCacheRedirectStep(step: WorkflowStep, requireBashShell: boolean): boolean {
  if (typeof step.run !== 'string') return false
  if (requireBashShell && step.shell !== 'bash') return false
  return activeShellLines(step.run).some(line => COMPILE_CACHE_REDIRECT_RE.test(line))
}

function stepInvokesNodeOrPnpm(step: WorkflowStep): boolean {
  if (step.uses !== null && (step.uses.startsWith('pnpm/action-setup@') || step.uses.startsWith('actions/setup-node@'))) {
    return true
  }
  if (typeof step.run !== 'string') return false
  for (const line of activeShellLines(step.run)) {
    for (const seg of splitCommands(line)) {
      const cmd = (stripCommandPrefix(seg.command)[0] ?? '').split('/').pop()
      if (cmd === 'node' || cmd === 'pnpm') return true
    }
  }
  return false
}

function collectCompileCacheStepViolations(label: string, steps: readonly WorkflowStep[], problems: string[]): void {
  for (const step of steps) {
    const stepLabel = step.name === '' ? label : `${label} / ${step.name}`
    if (typeof step.run === 'string') {
      for (const line of activeShellLines(step.run)) {
        if (!line.includes('NODE_COMPILE_CACHE=')) continue
        const occurrences = line.split('NODE_COMPILE_CACHE=').length - 1
        if (occurrences !== 1 || !COMPILE_CACHE_REDIRECT_RE.test(line)) {
          problems.push(`${stepLabel}: NODE_COMPILE_CACHE 必须且只能写入 \${{ runner.temp }}/node-compile-cache >> "$GITHUB_ENV"，实际：${line}`)
        }
      }
    }
    const cachePath = step.with?.path
    if (
      step.uses !== null
      && step.uses.startsWith('actions/cache@')
      && typeof cachePath === 'string'
      && cachePath.includes('node-compile-cache')
    ) {
      problems.push(`${stepLabel}: 禁止用 actions/cache 跨 job 持久化 node-compile-cache`)
    }
  }
}

/**
 * 校验 `setup-vendor` composite action 与全部 CI 工作流的 `NODE_COMPILE_CACHE` 重定向契约：
 * - 统一写 `${{ runner.temp }}/node-compile-cache >> "$GITHUB_ENV"`（composite action 须显式 `shell: bash`）；
 * - 注入时机严格早于首个 `pnpm`/`node` 调用；
 * - 禁止指向 `/tmp`、工作区或其它非 `runner.temp` 目标，禁止 `actions/cache` 持久化编译缓存；
 * - 纯 shell job（无 `setup-vendor` 且无 `pnpm`/`node`）跳过。
 */
export function compileCacheRedirectProblems(input: CompileCacheCheckInput): CompileCacheCheckResult {
  const problems: string[] = []
  const setupAction = parseCompositeActionSteps(input.setupActionText)
  if (setupAction.yamlErrors.length > 0) {
    for (const msg of setupAction.yamlErrors) problems.push(`setup-vendor/action.yml: YAML 解析失败——${msg}`)
  } else if (setupAction.steps.length === 0) {
    problems.push('setup-vendor/action.yml: runs.steps 为空——无法校验 NODE_COMPILE_CACHE 重定向')
  } else {
    collectCompileCacheStepViolations('setup-vendor/action.yml', setupAction.steps, problems)
    const redirectIdx = setupAction.steps.findIndex(step => isValidCompileCacheRedirectStep(step, true))
    const firstNodeIdx = setupAction.steps.findIndex(stepInvokesNodeOrPnpm)
    if (redirectIdx === -1) {
      problems.push('setup-vendor/action.yml: 缺少带 shell: bash 的 NODE_COMPILE_CACHE=${{ runner.temp }}/node-compile-cache >> "$GITHUB_ENV" 步骤')
    } else if (firstNodeIdx !== -1 && redirectIdx >= firstNodeIdx) {
      problems.push(`setup-vendor/action.yml: NODE_COMPILE_CACHE 重定向步骤（index ${redirectIdx}）必须严格早于首个 pnpm/node 步骤（index ${firstNodeIdx}）`)
    }
  }

  let checkedNodeJobs = 0
  for (const wf of input.workflows) {
    const parsed = parseWorkflow(wf.text)
    if (parsed.yamlErrors.length > 0) {
      for (const msg of parsed.yamlErrors) problems.push(`${wf.file}: YAML 解析失败——${msg}`)
      continue
    }
    for (const job of parsed.jobs) {
      const label = `${wf.file} [job=${job.id}]`
      collectCompileCacheStepViolations(label, job.steps, problems)
      const setupVendorIdx = job.steps.findIndex(step => step.uses === './.github/actions/setup-vendor')
      const redirectIdx = job.steps.findIndex(step => isValidCompileCacheRedirectStep(step, false))
      const firstNodeIdx = job.steps.findIndex(stepInvokesNodeOrPnpm)
      if (setupVendorIdx === -1 && firstNodeIdx === -1) continue
      checkedNodeJobs += 1
      const injectCandidates = [setupVendorIdx, redirectIdx].filter(idx => idx >= 0)
      const injectIdx = injectCandidates.length === 0 ? -1 : Math.min(...injectCandidates)
      if (injectIdx === -1) {
        problems.push(`${label}: Node/pnpm job 缺少 setup-vendor 或内联 NODE_COMPILE_CACHE=\${{ runner.temp }}/node-compile-cache >> "$GITHUB_ENV"`)
      } else if (firstNodeIdx !== -1 && firstNodeIdx < injectIdx) {
        problems.push(`${label}: 首个 pnpm/node 步骤（index ${firstNodeIdx}）早于 NODE_COMPILE_CACHE 注入（index ${injectIdx}）`)
      }
    }
  }

  return { checkedNodeJobs, problems }
}
