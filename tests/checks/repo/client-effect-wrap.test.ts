import { test } from 'vitest'
import assert from 'node:assert/strict'
import { scanClientEffectWrap } from '../../../checks/lib/repo/client-effect-wrap.ts'

const scan = (text: string) => scanClientEffectWrap([{ path: 'src/client/probe.ts', text }])

test('client-effect-wrap 分析核：合法 effect 注册与 alias 形态不误报', () => {
  const direct = scan(`
    export function apply(scoped: any) {
      scoped.effect(() => {
        return scoped.slots.register({}, () => null)
      })
    }
  `)
  assert.equal(direct.registrations, 1)
  assert.deepEqual(direct.violations, [])

  const destructive = scan(`
    export function apply(scoped: any) {
      scoped.effect(() => {
        const { register } = scoped.slots
        return register({}, () => null)
      })
    }
  `)
  assert.equal(destructive.registrations, 1)
  assert.deepEqual(destructive.violations, [])

  const receiverAlias = scan(`
    export function apply(withShortcuts: any) {
      withShortcuts.effect(() => {
        const svc = withShortcuts.shortcuts
        return svc.observeFixedInput(() => null)
      })
    }
  `)
  assert.equal(receiverAlias.registrations, 1)
  assert.deepEqual(receiverAlias.violations, [])
})

test('client-effect-wrap 分析核：解构 / bind / alias receiver / computed 绕过均被点名', () => {
  const destructured = scan(`
    export function probe(ctx: any) {
      const { on } = ctx
      return on('probe/event', () => {})
    }
  `)
  assert.equal(destructured.violations[0]?.kind, 'outside-effect')

  const bound = scan(`
    export function probe(scoped: any) {
      const register = scoped.slots.register.bind(scoped.slots)
      return register({}, () => null)
    }
  `)
  assert.equal(bound.violations[0]?.kind, 'outside-effect')

  const receiver = scan(`
    export function probe(scoped: any) {
      const s = scoped.slots
      return s.inject('probe-slot', () => [])
    }
  `)
  assert.equal(receiver.violations[0]?.kind, 'outside-effect')

  const computed = scan(`
    export function probe(ctx: any) {
      return (ctx as any)?.['on']?.('probe/event', () => {})
    }
  `)
  assert.equal(computed.violations[0]?.kind, 'outside-effect')

  const rest = scan(`
    export function probe(scoped: any) {
      const { ...rest } = scoped.slots
      return rest.inject('probe-slot', () => [])
    }
  `)
  assert.equal(rest.violations[0]?.kind, 'outside-effect')

  const assigned = scan(`
    export function probe(scoped: any) {
      let register
      register = scoped.slots.register
      return register({}, () => null)
    }
  `)
  assert.equal(assigned.violations[0]?.kind, 'outside-effect')

  const computedAssertion = scan(`
    export function probe(ctx: any) {
      return ctx?.['on' as const]?.('probe/event', () => {})
    }
  `)
  assert.equal(computedAssertion.violations[0]?.kind, 'outside-effect')

  const dropped = scan(`
    export function probe(scoped: any) {
      scoped.effect(() => {
        const { register } = scoped.slots
        register({}, () => null)
        return () => {}
      })
    }
  `)
  assert.equal(dropped.violations[0]?.kind, 'dropped-disposer')

  const noReturn = scan(`
    export function probe(scoped: any) {
      scoped.effect(() => {
        const { register } = scoped.slots
        const disposer = register({}, () => null)
        void disposer
      })
    }
  `)
  assert.equal(noReturn.violations[0]?.kind, 'missing-return')
})

test('client-effect-wrap 分析核：不被同名普通对象 / shadow 参数误伤', () => {
  const ordinary = scan(`
    const local = { subscribe: (listener: () => void) => listener }
    const { subscribe } = local
    subscribe(() => {})
  `)
  assert.equal(ordinary.registrations, 0)
  assert.deepEqual(ordinary.violations, [])

  const shadowed = scan(`
    export function outer(ctx: any) {
      const { on } = ctx
      return function inner(on: (name: string) => void) {
        return on('local')
      }
    }
  `)
  assert.equal(shadowed.registrations, 0)
  assert.deepEqual(shadowed.violations, [])

  const blockShadowed = scan(`
    export function outer(ctx: any) {
      const { on } = ctx
      {
        const on = (name: string) => name
        on('local')
      }
    }
  `)
  assert.equal(blockShadowed.registrations, 0)
  assert.deepEqual(blockShadowed.violations, [])

  const loopShadowed = scan(`
    export function outer(ctx: any) {
      const { on } = ctx
      for (const on of [(name: string) => name]) on('local')
    }
  `)
  assert.equal(loopShadowed.registrations, 0)
  assert.deepEqual(loopShadowed.violations, [])
})
