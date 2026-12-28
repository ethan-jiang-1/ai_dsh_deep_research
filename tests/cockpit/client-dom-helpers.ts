// client-dom-helpers.ts — 驾驶舱 client 组件 / hook JSDOM 测试共享助手（非测试）。
//
// 只放 JSDOM 环境初始化、RTL 重导出、translator 工厂与恶意 RunSource
// 夹具，不放断言（遵守 tests/AGENTS.md 放置规则）。
import { createRequire } from 'node:module'
import type { Entry, Outcome, Page, RunSource } from '../../packages/deep-research-pack/src/lib/run/run-context.ts'

export interface ClientDomInstance {
  readonly window: Window & typeof globalThis
}

interface JsdomModule {
  readonly JSDOM: new (html?: string, options?: { readonly url?: string }) => ClientDomInstance
}

const rawJsdom: unknown = createRequire(import.meta.url)('jsdom')
if (typeof rawJsdom !== 'object' || rawJsdom === null || !('JSDOM' in rawJsdom) || typeof rawJsdom.JSDOM !== 'function') {
  throw new Error('Failed to load jsdom module')
}
const jsdomModule = rawJsdom as JsdomModule

const DOM_INSTANCE_KEY = Symbol.for('drp.test.jsdomInstance')

type GlobalWithDom = typeof globalThis & {
  [DOM_INSTANCE_KEY]?: ClientDomInstance
  IS_REACT_ACT_ENVIRONMENT?: boolean
}

interface InspectableNode extends Node {
  readonly id?: string
  readonly tagName?: string
  readonly className?: unknown
  getAttribute?: (name: string) => string | null
}

export function installClientDom(): ClientDomInstance {
  const g = globalThis as GlobalWithDom
  if (g[DOM_INSTANCE_KEY]) return g[DOM_INSTANCE_KEY]
  const dom = new jsdomModule.JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
  const win = dom.window
  // React 19 act() 需要显式标记非测试运行器环境的 act 支持
  g.IS_REACT_ACT_ENVIRONMENT = true
  const proto = win.HTMLElement.prototype as { scrollIntoView?: () => void }
  if (typeof proto.scrollIntoView !== 'function') {
    proto.scrollIntoView = () => {}
  }
  if (!win.navigator.clipboard) {
    Object.defineProperty(win.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (): Promise<void> => {} },
    })
  }
  const inspectSym = Symbol.for('nodejs.util.inspect.custom')
  const nodeProtoWithInspect = win.Node.prototype as { readonly [inspectSym]?: unknown }
  if (typeof nodeProtoWithInspect[inspectSym] !== 'function') {
    Object.defineProperty(win.Node.prototype, inspectSym, {
      configurable: true,
      value(this: InspectableNode): string {
        if (this.nodeType === 1) {
          const tag = (this.tagName ?? 'element').toLowerCase()
          const id = this.id ? `#${this.id}` : ''
          const testId = this.getAttribute?.('data-testid')
          const testIdPart = testId ? `[data-testid="${testId}"]` : ''
          const cls = typeof this.className === 'string' && this.className.trim() !== ''
            ? `.${this.className.trim().split(/\s+/).slice(0, 2).join('.')}`
            : ''
          return `<${tag}${id}${testIdPart}${cls}>`
        }
        if (this.nodeType === 3) {
          return `#text(${JSON.stringify((this.nodeValue ?? '').slice(0, 40))})`
        }
        return `[DOMNode ${this.nodeName ?? this.nodeType}]`
      },
    })
  }
  const bindings: Record<string, unknown> = {
    window: win,
    document: win.document,
    HTMLElement: win.HTMLElement,
    HTMLInputElement: win.HTMLInputElement,
    HTMLTextAreaElement: win.HTMLTextAreaElement,
    HTMLSelectElement: win.HTMLSelectElement,
    HTMLButtonElement: win.HTMLButtonElement,
    HTMLDetailsElement: win.HTMLDetailsElement,
    Node: win.Node,
    Element: win.Element,
    Event: win.Event,
    CustomEvent: win.CustomEvent,
    MouseEvent: win.MouseEvent,
    KeyboardEvent: win.KeyboardEvent,
    MutationObserver: win.MutationObserver,
    ResizeObserver: typeof win.ResizeObserver === 'function'
      ? win.ResizeObserver
      : class ResizeObserverStub { observe(): void {} unobserve(): void {} disconnect(): void {} },
    DOMParser: win.DOMParser,
    navigator: win.navigator,
    getComputedStyle: win.getComputedStyle.bind(win),
    requestAnimationFrame: typeof win.requestAnimationFrame === 'function'
      ? win.requestAnimationFrame.bind(win)
      : (cb: (time: number) => void) => setTimeout(() => { cb(Date.now()) }, 0),
    cancelAnimationFrame: typeof win.cancelAnimationFrame === 'function'
      ? win.cancelAnimationFrame.bind(win)
      : (id: ReturnType<typeof setTimeout>) => { clearTimeout(id) },
  }
  for (const [key, value] of Object.entries(bindings)) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    })
  }
  g[DOM_INSTANCE_KEY] = dom
  return dom
}

// 导入即装备 JSDOM 全局对象
installClientDom()

export async function loadRtl(): Promise<typeof import('@testing-library/react')> {
  installClientDom()
  return await import('@testing-library/react')
}

export const makeTranslator = (table: Record<string, string>) =>
  (key: string, params: Record<string, string | number> = {}): string =>
    String(table[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))

export async function flushMicrotasks(turns = 10): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve()
  }
}

export async function flushUi(act: (callback: () => Promise<void>) => Promise<void>, rounds = 4): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0))
      await flushMicrotasks(10)
    })
  }
}

export interface Deferred<T = void> {
  readonly promise: Promise<T>
  readonly resolve: (value: T | PromiseLike<T>) => void
  readonly reject: (reason?: unknown) => void
}

export function createDeferred<T = void>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

export interface AbsentNode {
  readonly __absent: true
}

export type TreeValue = string | undefined | AbsentNode | TreeDir
export interface TreeDir {
  [key: string]: TreeValue
}

export type LeafFault =
  | 'missing'
  | 'unreadable'
  | 'throw'
  | 'empty'
  | 'truncated'
  | { readonly kind: 'custom'; readonly outcome: Outcome<Page> }

export type DirFault = 'missing' | 'unreadable' | 'throw'

interface LeafFaultWrapper {
  readonly __leafFault: true
  readonly kind: LeafFault
}

export interface MaliciousRunSourceSpec {
  root?: string
  tree?: TreeDir
  fileFaults?: Record<string, LeafFault>
  dirFaults?: Record<string, DirFault>
  versions?: Record<string, string>
  deferredPaths?: Record<string, { readonly promise: PromiseLike<unknown> }>
}

function isAbsentNode(value: unknown): value is AbsentNode {
  return typeof value === 'object' && value !== null && '__absent' in value &&  (value as AbsentNode).__absent
}

function isLeafFaultWrapper(value: unknown): value is LeafFaultWrapper {
  return typeof value === 'object' && value !== null && '__leafFault' in value &&  (value as LeafFaultWrapper).__leafFault
}

function listTreeEntries(node: TreeValue): Entry[] {
  if (!node || typeof node !== 'object' || isAbsentNode(node)) return []
  return Object.entries(node)
    .filter(([, child]) => child !== null && child !== undefined && !isAbsentNode(child))
    .map(([name, child]): Entry => ({
      name,
      type: typeof child === 'string' || isLeafFaultWrapper(child) ? 'file' : 'directory',
    }))
}

function walkTreeNode(tree: TreeDir, relPath: string): TreeValue {
  if (relPath === '' || relPath === '.') return tree
  let current: TreeValue = tree
  for (const part of relPath.split('/').filter(Boolean)) {
    if (!current || typeof current !== 'object' || isAbsentNode(current)) return undefined
    current = (current)[part]
  }
  return current
}

/**
 * 恶意 RunSource 工厂：按路径/目录注入正常文本、missing、unreadable、truncated、empty、
 * throw 或受控 deferred（用于会话切换竞态与中止取消验证）。
 */
export function makeMaliciousRunSource(initialSpec: MaliciousRunSourceSpec = {}): {
  source: RunSource
  calls: Array<[string, string, unknown?]>
  update: (patch: Partial<MaliciousRunSourceSpec>) => void
} {
  let spec: Required<MaliciousRunSourceSpec> = {
    root: '/ws',
    tree: {},
    fileFaults: {},
    dirFaults: {},
    versions: {},
    deferredPaths: {},
    ...initialSpec,
  }
  const calls: Array<[string, string, unknown?]> = []

  const awaitDeferred = async (path: string, signal?: AbortSignal): Promise<void> => {
    const deferred = spec.deferredPaths[path]
    if (!deferred) return
    if (signal?.aborted) throw new Error('AbortError')
    await new Promise<void>((resolve, reject) => {
      const onAbort = () =>{  reject(new Error('AbortError')) }
      signal?.addEventListener('abort', onAbort, { once: true })
      Promise.resolve(deferred.promise).then(
        () => {
          signal?.removeEventListener('abort', onAbort)
          resolve()
        },
        (err: unknown) => {
          signal?.removeEventListener('abort', onAbort)
          reject(err instanceof Error ? err : new Error(String(err)))
        },
      )
    })
  }

  const resolveLeaf = (path: string, opts?: { readonly offset: number; readonly limit: number }): Outcome<Page> => {
    const fault = spec.fileFaults[path]
    const node: TreeValue | LeafFaultWrapper = fault !== undefined
      ? { __leafFault: true, kind: fault }
      : walkTreeNode(spec.tree, path)
    if (node === undefined || isAbsentNode(node)) {
      return { ok: false, reason: 'missing' }
    }
    if (isLeafFaultWrapper(node)) {
      const k = node.kind
      if (k === 'missing') return { ok: false, reason: 'missing' }
      if (k === 'unreadable') return { ok: false, reason: 'unreadable', detail: 'simulated io error' }
      if (k === 'throw') throw new Error(`simulated throw on ${path}`)
      if (k === 'empty') return { ok: true, value: { text: '', lines: 0, eof: true, version: spec.versions[path] ?? 'v-empty' } }
      if (k === 'truncated') {
        const limit = opts?.limit ?? 40
        return { ok: true, value: { text: '# truncated\n', lines: limit, eof: false, version: spec.versions[path] ?? 'v-trunc' } }
      }
      if (typeof k === 'object' && k.kind === 'custom') return k.outcome
    }
    if (typeof node !== 'string') {
      return { ok: false, reason: 'unreadable', detail: 'not a file' }
    }
    const lines = node === '' ? [] : node.split('\n')
    if (node.endsWith('\n')) lines.pop()
    const offset = opts?.offset ?? 1
    const limit = opts?.limit ?? 40
    const slice = lines.slice(offset - 1, offset - 1 + limit)
    const ver = spec.versions[path] ?? 'v-1'
    return {
      ok: true,
      value: {
        text: slice.join('\n'),
        lines: slice.length,
        eof: offset - 1 + slice.length >= lines.length,
        version: ver,
      },
    }
  }

  const source: RunSource = {
    get root() {
      return spec.root
    },
    async list(dir, opts) {
      calls.push(['list', dir])
      await awaitDeferred(dir, opts?.signal)
      if (opts?.signal?.aborted) return { ok: false, reason: 'unreadable', detail: 'aborted' }
      const dirFault = spec.dirFaults[dir]
      if (dirFault === 'missing') return { ok: false, reason: 'missing' }
      if (dirFault === 'unreadable') return { ok: false, reason: 'unreadable', detail: 'simulated list error' }
      if (dirFault === 'throw') throw new Error(`simulated list throw on ${dir}`)
      const node = walkTreeNode(spec.tree, dir)
      if (node === undefined || isAbsentNode(node)) return { ok: false, reason: 'missing' }
      if (typeof node === 'string') return { ok: false, reason: 'unreadable', detail: 'not a directory' }
      return { ok: true, value: listTreeEntries(node) }
    },
    async read(path, opts) {
      calls.push(['read', path, opts])
      await awaitDeferred(path, opts.signal)
      if (opts.signal?.aborted) return { ok: false, reason: 'unreadable', detail: 'aborted' }
      return resolveLeaf(path, opts)
    },
    async readBytes(path, opts) {
      calls.push(['readBytes', path])
      await awaitDeferred(path, opts?.signal)
      if (opts?.signal?.aborted) return { ok: false, reason: 'unreadable', detail: 'aborted' }
      const fault = spec.fileFaults[path]
      if (fault === 'missing') return { ok: false, reason: 'missing' }
      if (fault === 'unreadable') return { ok: false, reason: 'unreadable', detail: 'simulated io error' }
      if (fault === 'throw') throw new Error(`simulated throw on ${path}`)
      if (fault === 'empty') return { ok: true, value: new Uint8Array() }
      const node = walkTreeNode(spec.tree, path)
      if (node === undefined || isAbsentNode(node)) return { ok: false, reason: 'missing' }
      if (typeof node !== 'string') return { ok: false, reason: 'unreadable', detail: 'not a file' }
      return { ok: true, value: new TextEncoder().encode(node) }
    },
    async version(path, opts) {
      calls.push(['version', path])
      await awaitDeferred(path, opts?.signal)
      const fault = spec.fileFaults[path]
      if (fault === 'missing') return { ok: false, reason: 'missing' }
      if (fault === 'unreadable') return { ok: false, reason: 'unreadable', detail: 'simulated stat error' }
      if (fault === 'throw') throw new Error(`simulated stat throw on ${path}`)
      const node = walkTreeNode(spec.tree, path)
      if (node === undefined || isAbsentNode(node)) return { ok: false, reason: 'missing' }
      return { ok: true, value: spec.versions[path] ?? 'v-1' }
    },
  }

  return {
    source,
    calls,
    update(patch) {
      spec = {
        ...spec,
        ...patch,
        tree: patch.tree !== undefined ? patch.tree : spec.tree,
        fileFaults: patch.fileFaults !== undefined ? patch.fileFaults : spec.fileFaults,
        dirFaults: patch.dirFaults !== undefined ? patch.dirFaults : spec.dirFaults,
        versions: patch.versions !== undefined ? patch.versions : spec.versions,
        deferredPaths: patch.deferredPaths !== undefined ? patch.deferredPaths : spec.deferredPaths,
      }
    },
  }
}

export const FAULT_KINDS = ['missing', 'unreadable', 'truncated', 'empty', 'headings-only', 'invalid-json', 'conflict'] as const
export type FaultKind = (typeof FAULT_KINDS)[number]

export function applyArtifactFault({
  slug = 'demo',
  artifact,
  fault,
  baseBundle,
}: {
  slug?: string
  artifact: string
  fault: FaultKind
  baseBundle: TreeDir
}): {
  tree: TreeDir
  fileFaults: Record<string, LeafFault>
  dirFaults: Record<string, DirFault>
} {
  const dir = `drt_${slug}`
  const tree = structuredClone(baseBundle)
  const fileFaults: Record<string, LeafFault> = {}
  const dirFaults: Record<string, DirFault> = {}

  if (artifact === 'bundle') {
    if (fault === 'missing' || fault === 'unreadable') {
      return {
        tree: { ...tree, [dir]: fault === 'missing' ? undefined : {} },
        fileFaults,
        dirFaults: fault === 'missing' ? { [dir]: 'missing' } : { [dir]: 'unreadable' },
      }
    }
    return { tree, fileFaults, dirFaults }
  }

  const targetPath = `${dir}/${artifact}`
  const dirNode = (tree[dir] && typeof tree[dir] === 'object' && !isAbsentNode(tree[dir]))
    ? (tree[dir])
    : undefined
  if (fault === 'missing') {
    if (dirNode && artifact.includes('/')) {
      const [sub = '', name = ''] = artifact.split('/')
      const subNode = dirNode[sub]
      if (subNode && typeof subNode === 'object' && !isAbsentNode(subNode)) {
        subNode[name] = undefined
      }
    } else if (dirNode) {
      dirNode[artifact] = undefined
    }
    fileFaults[targetPath] = 'missing'
  } else if (fault === 'unreadable') {
    if (artifact === 'evidence' || artifact === 'final') dirFaults[targetPath] = 'unreadable'
    else fileFaults[targetPath] = 'unreadable'
  } else if (fault === 'truncated') {
    fileFaults[targetPath] = 'truncated'
  } else if (fault === 'empty') {
    if (artifact === 'evidence' && dirNode) {
      dirNode.evidence = { 'e1.md': '' }
    } else {
      fileFaults[targetPath] = 'empty'
    }
  } else if (fault === 'headings-only' && dirNode) {
    dirNode[artifact] = '# Title\n\n## Section A\n\n## Section B\n'
  } else if (fault === 'invalid-json' && dirNode) {
    if (artifact.includes('/')) {
      const [sub = '', name = ''] = artifact.split('/')
      const existing = dirNode[sub]
      const existingObj = (existing && typeof existing === 'object' && !isAbsentNode(existing)) ? (existing) : {}
      dirNode[sub] = { ...existingObj, [name]: '{broken json' }
    } else {
      dirNode[artifact] = '{broken json'
    }
  } else if (fault === 'conflict' && dirNode) {
    dirNode['review.md'] = 'readiness: PASS\n'
    const existingReview = dirNode.review
    const reviewObj = (existingReview && typeof existingReview === 'object' && !isAbsentNode(existingReview))
      ? (existingReview)
      : {}
    dirNode.review = {
      ...reviewObj,
      'readiness.json': JSON.stringify({
        version: 2,
        readiness: 'FAIL',
        conditional: false,
        counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
      }),
    }
  }

  return { tree, fileFaults, dirFaults }
}
