/**
 * client-effect-wrap.ts — client 注册/订阅的语法分析核（供 `client-effect-wrap` 门禁与单测共用）。
 *
 * 不只认字面的 `ctx.on(...)`：在同一文件内按词法作用域解析 receiver alias、解构、方法引用、
 * `.bind/.call/.apply`、静态 computed 与可选链，再统一落到同一张 tracked surface 表。
 * 只做 intraprocedural 语法解析（无 TypeChecker）；不解析 `Reflect.get`、动态字符串 key、
 * 把方法传进 helper / 对象 / 数组等跨过程形态——这些是显式盲区，不能假装已被门禁覆盖。
 */
import ts from 'typescript'

export interface ClientEffectWrapFile {
  readonly path: string
  readonly text: string
}

export interface ClientEffectWrapViolation {
  readonly path: string
  readonly line: number
  readonly kind: 'outside-effect' | 'dropped-disposer' | 'missing-return'
  readonly detail: string
}

export interface ClientEffectWrapScan {
  readonly registrations: number
  readonly violations: readonly ClientEffectWrapViolation[]
}

interface ReceiverAlias {
  readonly kind: 'receiver'
  readonly receiver: string
}

interface MethodAlias {
  readonly kind: 'method'
  readonly receiver: string
  readonly method: string
}

type Alias = ReceiverAlias | MethodAlias

type EffectCallback = ts.ArrowFunction | ts.FunctionExpression

const SURFACE_NAMES = new Set([
  'slots',
  'sidebarRightTabs',
  'locale',
  'commandUi',
  'shortcuts',
  'inputTriggers',
  'remote',
  'uiConversation',
])

function isRootReceiverName(name: string): boolean {
  return name === 'ctx' || name === 'scoped' || /^with[A-Z]\w*$/.test(name) || SURFACE_NAMES.has(name)
}

function isTrackedRegistration(receiver: string, prop: string): boolean {
  if (/(?:^|\.)slots$/.test(receiver)) return prop === 'inject' || prop === 'register' || prop === 'registerFactory' || prop === 'subscribe'
  if (/(?:^|\.)sidebarRightTabs$/.test(receiver)) return prop === 'register'
  if (/(?:^|\.)locale$/.test(receiver)) return prop === 'register' || prop === 'subscribe'
  if (/(?:^|\.)uiConversation\.(?:userText|events)$/.test(receiver)) return prop === 'register'
  if (/(?:^|\.)commandUi$/.test(receiver)) return prop === 'register'
  if (/(?:^|\.)shortcuts$/.test(receiver)) return prop === 'register' || prop === 'observeFixedInput'
  if (/(?:^|\.)inputTriggers$/.test(receiver)) return prop === 'registerSource'
  if (/(?:^|\.)remote$/.test(receiver)) return prop === '$on'
  if (/^(?:ctx|scoped|with[A-Z]\w*)$/.test(receiver)) return prop === 'on'
  return false
}

function surfaceReceiverOf(base: string, prop: string): string | null {
  if (base === 'uiConversation' && (prop === 'userText' || prop === 'events')) return `uiConversation.${prop}`
  if (isRootReceiverName(base) && SURFACE_NAMES.has(prop)) return prop
  return null
}

function unwrapExpression(node: ts.Expression): ts.Expression {
  let current = node
  for (;;) {
    if (ts.isParenthesizedExpression(current)) current = current.expression
    else if (ts.isAsExpression(current) || ts.isTypeAssertionExpression(current)) current = current.expression
    else if (ts.isNonNullExpression(current) || ts.isSatisfiesExpression(current)) current = current.expression
    else return current
  }
}

function isPropertyAccessLike(node: ts.Node): node is ts.PropertyAccessExpression {
  return ts.isPropertyAccessExpression(node)
}

function staticPropertyName(node: ts.Node): string | null {
  if (ts.isPropertyAccessExpression(node)) return node.name.text
  if (ts.isElementAccessExpression(node)) {
    const arg = unwrapExpression(node.argumentExpression)
    if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) return arg.text
  }
  return null
}

function resolvedReceiver(expr: ts.Expression, aliases: ReadonlyMap<string, Alias>): string | null {
  const node = unwrapExpression(expr)
  if (ts.isIdentifier(node)) {
    const alias = aliases.get(node.text)
    if (alias !== undefined) return alias.kind === 'receiver' ? alias.receiver : null
    return isRootReceiverName(node.text) ? node.text : null
  }
  if (isPropertyAccessLike(node) || ts.isElementAccessExpression(node)) {
    const base = resolvedReceiver(node.expression, aliases)
    const prop = staticPropertyName(node)
    if (base === null || prop === null) return null
    return surfaceReceiverOf(base, prop)
  }
  return null
}

function resolvedMethod(
  expr: ts.Expression,
  aliases: ReadonlyMap<string, Alias>,
  sourceFile: ts.SourceFile,
): MethodAlias | null {
  const node = unwrapExpression(expr)
  if (ts.isIdentifier(node)) {
    const alias = aliases.get(node.text)
    return alias?.kind === 'method' ? alias : null
  }
  if (isPropertyAccessLike(node) || ts.isElementAccessExpression(node)) {
    const prop = staticPropertyName(node)
    if (prop === null) return null
    const base = resolvedReceiver(node.expression, aliases)
    if (base !== null && isTrackedRegistration(base, prop)) return { kind: 'method', receiver: base, method: prop }
    // 兼容旧门禁的宽松 receiver 词法面：`foo.slots.register` 这类未知 base 仍按后缀识别。
    const rawReceiver = node.expression.getText(sourceFile).replace(/\s+/g, '')
    if (isTrackedRegistration(rawReceiver, prop)) return { kind: 'method', receiver: rawReceiver, method: prop }
  }
  return null
}

function boundMethod(
  expr: ts.Expression,
  aliases: ReadonlyMap<string, Alias>,
  sourceFile: ts.SourceFile,
): MethodAlias | null {
  const node = unwrapExpression(expr)
  if (!ts.isCallExpression(node)) return null
  const callee = unwrapExpression(node.expression)
  if (!isPropertyAccessLike(callee) && !ts.isElementAccessExpression(callee)) return null
  if (staticPropertyName(callee) !== 'bind') return null
  return resolvedMethod(callee.expression, aliases, sourceFile)
}

function methodReference(
  expr: ts.Expression,
  aliases: ReadonlyMap<string, Alias>,
  sourceFile: ts.SourceFile,
): MethodAlias | null {
  return resolvedMethod(expr, aliases, sourceFile) ?? boundMethod(expr, aliases, sourceFile)
}

function callTarget(
  call: ts.CallExpression,
  aliases: ReadonlyMap<string, Alias>,
  sourceFile: ts.SourceFile,
): MethodAlias | null {
  const callee = unwrapExpression(call.expression)
  if (isPropertyAccessLike(callee) || ts.isElementAccessExpression(callee)) {
    const prop = staticPropertyName(callee)
    if (prop === 'bind') return null
    if (prop === 'call' || prop === 'apply') {
      return methodReference(callee.expression, aliases, sourceFile)
    }
  }
  return methodReference(callee, aliases, sourceFile)
}

function identifierNamesOf(name: ts.BindingName): string[] {
  const names: string[] = []
  const visit = (node: ts.BindingName): void => {
    if (ts.isIdentifier(node)) {
      names.push(node.text)
      return
    }
    if (ts.isObjectBindingPattern(node) || ts.isArrayBindingPattern(node)) {
      for (const element of node.elements) {
        if (ts.isOmittedExpression(element)) continue
        visit(element.name)
      }
    }
  }
  visit(name)
  return names
}

function functionBodyOf(node: ts.Node): ts.ConciseBody | null {
  if (
    ts.isFunctionDeclaration(node)
    || ts.isFunctionExpression(node)
    || ts.isArrowFunction(node)
    || ts.isMethodDeclaration(node)
    || ts.isConstructorDeclaration(node)
    || ts.isGetAccessorDeclaration(node)
    || ts.isSetAccessorDeclaration(node)
  ) return node.body ?? null
  return null
}

function propertyNameOfBinding(element: ts.BindingElement): string | null {
  if (element.propertyName !== undefined) {
    if (ts.isIdentifier(element.propertyName) || ts.isStringLiteral(element.propertyName) || ts.isNumericLiteral(element.propertyName)) {
      return element.propertyName.text
    }
    return null
  }
  return ts.isIdentifier(element.name) ? element.name.text : null
}

function bindObjectPattern(
  pattern: ts.ObjectBindingPattern,
  base: Alias | null,
  aliases: Map<string, Alias>,
): void {
  for (const element of pattern.elements) {
    if (ts.isOmittedExpression(element)) continue
    if (element.dotDotDotToken !== undefined) {
      if (base?.kind === 'receiver' && ts.isIdentifier(element.name)) aliases.set(element.name.text, base)
      continue
    }
    const prop = propertyNameOfBinding(element)
    if (prop === null || base === null) continue
    const next: Alias | null = base.kind === 'method'
      ? null
      : (isTrackedRegistration(base.receiver, prop)
          ? { kind: 'method', receiver: base.receiver, method: prop }
          : (surfaceReceiverOf(base.receiver, prop) === null
              ? null
              : { kind: 'receiver', receiver: surfaceReceiverOf(base.receiver, prop) ?? base.receiver }))
    if (next === null) continue
    if (ts.isIdentifier(element.name)) {
      aliases.set(element.name.text, next)
    } else if (ts.isObjectBindingPattern(element.name) && next.kind === 'receiver') {
      bindObjectPattern(element.name, next, aliases)
    }
  }
}

function aliasesFromInitializer(
  initializer: ts.Expression,
  aliases: ReadonlyMap<string, Alias>,
  sourceFile: ts.SourceFile,
): Alias | null {
  const method = methodReference(initializer, aliases, sourceFile)
  if (method !== null) return method
  const receiver = resolvedReceiver(initializer, aliases)
  return receiver === null ? null : { kind: 'receiver', receiver }
}

function hasDirectValueReturn(body: ts.Block): boolean {
  let found = false
  const scan = (node: ts.Node): void => {
    if (found) return
    if (ts.isReturnStatement(node) && node.expression !== undefined) {
      found = true
      return
    }
    if (ts.isFunctionLike(node) || ts.isClassLike(node)) return
    ts.forEachChild(node, scan)
  }
  ts.forEachChild(body, scan)
  return found
}

function isBareDisposerCall(node: ts.CallExpression): boolean {
  const parent = node.parent
  return ts.isExpressionStatement(parent) || (ts.isVoidExpression(parent) && ts.isExpressionStatement(parent.parent))
}

/**
 * 扫描一批 client 文件。`path` 用于报错，`text` 是源文本。
 * 返回有效注册数与违规（outside-effect / dropped-disposer / missing-return）。
 */
export function scanClientEffectWrap(files: readonly ClientEffectWrapFile[]): ClientEffectWrapScan {
  let registrations = 0
  const violations: ClientEffectWrapViolation[] = []

  for (const file of files) {
    const sourceFile = ts.createSourceFile(file.path, file.text, ts.ScriptTarget.Latest, true, file.path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const lineOf = (node: ts.Node): number => sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
    const report = (node: ts.Node, target: MethodAlias, kind: ClientEffectWrapViolation['kind']): void => {
      const detail = kind === 'outside-effect'
        ? `${target.receiver}.${target.method}(...) 不在 effect(...) 包裹内——registrations are effects（dispose 即撤销贡献），包 effect 或并入既有 effect`
        : kind === 'dropped-disposer'
          ? `${target.receiver}.${target.method}(...) 返回的 disposer 被裸调用丢弃——必须 return、yield 或收集并在清理函数中调用`
          : `包裹 ${target.receiver}.${target.method}(...) 的 effect 块体缺少带返回值 return——请返回 disposer 或清理函数防 HMR/重载泄露`
      violations.push({ path: file.path, line: lineOf(node), kind, detail })
    }

    const visit = (node: ts.Node, aliases: Map<string, Alias>, effectCallback: EffectCallback | null): void => {
      if (ts.isSourceFile(node) || ts.isBlock(node)) {
        const local = new Map(aliases)
        for (const statement of node.statements) {
          if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name !== undefined) {
            local.delete(statement.name.text)
          }
          visit(statement, local, effectCallback)
        }
        return
      }
      if (ts.isVariableStatement(node)) {
        for (const declaration of node.declarationList.declarations) {
          // 声明永远遮蔽外层 alias——即使它的 initializer 不是 tracked API，也不能沿用外层绑定。
          for (const name of identifierNamesOf(declaration.name)) aliases.delete(name)
          if (declaration.initializer !== undefined) {
            const initializer = declaration.initializer
            if (ts.isObjectBindingPattern(declaration.name)) {
              const base = aliasesFromInitializer(initializer, aliases, sourceFile)
              bindObjectPattern(declaration.name, base, aliases)
            } else if (ts.isIdentifier(declaration.name)) {
              const alias = aliasesFromInitializer(initializer, aliases, sourceFile)
              if (alias !== null) aliases.set(declaration.name.text, alias)
            }
            visit(initializer, aliases, effectCallback)
          }
        }
        return
      }
      if (ts.isForOfStatement(node) || ts.isForInStatement(node) || ts.isForStatement(node)) {
        const local = new Map(aliases)
        const initializer = node.initializer
        if (initializer !== undefined && ts.isVariableDeclarationList(initializer)) {
          for (const declaration of initializer.declarations) {
            for (const name of identifierNamesOf(declaration.name)) local.delete(name)
          }
        }
        if (ts.isForStatement(node)) {
          if (initializer !== undefined) visit(initializer, local, effectCallback)
          if (node.condition !== undefined) visit(node.condition, local, effectCallback)
          if (node.incrementor !== undefined) visit(node.incrementor, local, effectCallback)
        } else if (initializer !== undefined && !ts.isVariableDeclarationList(initializer)) {
          visit(initializer, local, effectCallback)
        }
        visit(node.statement, local, effectCallback)
        return
      }
      if (ts.isCatchClause(node)) {
        const local = new Map(aliases)
        if (node.variableDeclaration !== undefined) {
          for (const name of identifierNamesOf(node.variableDeclaration.name)) local.delete(name)
        }
        visit(node.block, local, effectCallback)
        return
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(node.left)) {
        const alias = aliasesFromInitializer(node.right, aliases, sourceFile)
        if (alias !== null) aliases.set(node.left.text, alias)
        visit(node.right, aliases, effectCallback)
        return
      }
      if (ts.isFunctionLike(node)) {
        const local = new Map(aliases)
        for (const parameter of node.parameters) {
          for (const name of identifierNamesOf(parameter.name)) local.delete(name)
        }
        const nextEffect = effectCallback === node ? node : effectCallback
        const body = functionBodyOf(node)
        if (body !== null) visit(body, local, nextEffect)
        return
      }
      if (ts.isCallExpression(node)) {
        const called = callTarget(node, aliases, sourceFile)
        if (called !== null) {
          registrations += 1
          if (effectCallback === null) {
            report(node, called, 'outside-effect')
          } else {
            if (isBareDisposerCall(node)) report(node, called, 'dropped-disposer')
            if (ts.isBlock(effectCallback.body) && effectCallback.asteriskToken === undefined && !hasDirectValueReturn(effectCallback.body)) {
              report(effectCallback, called, 'missing-return')
            }
          }
        }
        let callback: EffectCallback | null = null
        const callee = unwrapExpression(node.expression)
        if ((isPropertyAccessLike(callee) || ts.isElementAccessExpression(callee)) && staticPropertyName(callee) === 'effect') {
          const first = node.arguments[0]
          if (first !== undefined && (ts.isArrowFunction(first) || ts.isFunctionExpression(first))) callback = first
        }
        visit(node.expression, aliases, effectCallback)
        for (let i = 0; i < node.arguments.length; i += 1) {
          const argument = node.arguments[i]
          if (argument !== undefined) visit(argument, aliases, i === 0 && callback !== null ? callback : effectCallback)
        }
        return
      }
      ts.forEachChild(node, (child) => { visit(child, aliases, effectCallback) })
    }

    visit(sourceFile, new Map(), null)
  }

  return { registrations, violations }
}
