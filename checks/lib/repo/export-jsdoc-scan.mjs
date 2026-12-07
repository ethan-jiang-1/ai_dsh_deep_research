// export-jsdoc-scan.mjs — JSDoc AST 解析与单作用域公开声明完备性扫描器（配合 export-jsdoc.mjs 控制 <550 行阈值）。
import ts from 'typescript';

/** Cordis 插件实例静态保留成员（豁免）。 */
const PROTOCOL_STATICS = new Set(['Config', 'inject', 'name', 'reusable']);

/** Cordis 插件顶层协议导出名（豁免）。 */
const PROTOCOL_EXPORTS = new Set(['Config', 'inject', 'name', 'reusable', 'apply']);

/** 节点在源文件内的 `rel:line` 指针。 */
export function pointer(rel, sf, node) {
  const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
  return `${rel}:${line + 1}`;
}

/** 提取紧邻节点之前的 `/** ... *\/` 原始 JSDoc 注释块；无则返回空串。 */
export function rawJsDoc(text, node) {
  const ranges = ts.getLeadingCommentRanges(text, node.getFullStart()) ?? [];
  const jsdoc = ranges.filter((r) => text.slice(r.pos, r.pos + 3) === '/**').at(-1);
  return jsdoc ? text.slice(jsdoc.pos, jsdoc.end) : '';
}

/** 解析原始 JSDoc 块中的描述散文与可选 `@mode`。 */
export function parseJsDoc(raw) {
  const inner = raw
    .replace(/^\/\*\*/, '')
    .replace(/\*\/$/, '')
    .split('\n')
    .map((l) => l.replace(/^\s*\*?\s?/, '').replace(/\s+$/, ''));
  let mode = null;
  let hasMode = false;
  let inTags = false;
  const blocks = [];
  let para = [];
  let list = [];
  let item = [];
  const joinParts = (parts) => parts.join(' ').replace(/\s+/g, ' ').trim();
  const flushItem = () => {
    if (item.length) list.push(joinParts(item));
    item = [];
  };
  const flushList = () => {
    flushItem();
    if (list.length) blocks.push(list.join('\n'));
    list = [];
  };
  const flushPara = () => {
    flushList();
    if (para.length) blocks.push(joinParts(para));
    para = [];
  };
  for (const line of inner) {
    const tagLine = line.trimStart();
    const m = /^@mode\s+(emit|waterfall|parallel|serial|bail)\s*$/.exec(tagLine);
    if (m) {
      mode = m[1];
      hasMode = true;
      flushPara();
      inTags = true;
      continue;
    }
    if (/^@mode\b/.test(tagLine)) {
      hasMode = true;
      flushPara();
      inTags = true;
      continue;
    }
    if (tagLine.startsWith('@')) {
      flushPara();
      inTags = true;
      continue;
    }
    if (inTags) continue;
    if (line.trim() === '') {
      flushPara();
      continue;
    }
    if (/^-\s+/.test(line)) {
      flushItem();
      if (para.length) {
        blocks.push(joinParts(para));
        para = [];
      }
      item.push(line);
      continue;
    }
    if (item.length) {
      item.push(line);
      continue;
    }
    para.push(line);
  }
  flushPara();
  const doc = blocks.join('\n\n').replace(/\{@link\s+([^}]+)\}/g, '$1').trim();
  return { doc, mode, hasMode };
}

/** 解析 `@param` 与 `@returns` 描述。 */
export function parseTags(raw) {
  const inner = raw
    .replace(/^\/\*\*/, '')
    .replace(/\*\/$/, '')
    .split('\n')
    .map((l) => l.replace(/^\s*\*?\s?/, '').replace(/\s+$/, ''));
  const params = new Map();
  let returns = null;
  let sink = null;
  for (const line of inner) {
    const param = /^@param\s+(\[?[\w$]+\]?)\s*(?:[-—–]\s*)?(.*)$/.exec(line);
    if (param) {
      const name = (param[1] ?? '').replace(/^\[|\]$/g, '');
      let acc = param[2] ?? '';
      params.set(name, acc);
      sink = (t) => {
        acc = acc ? `${acc} ${t}` : t;
        params.set(name, acc);
      };
      continue;
    }
    const ret = /^@returns?(?:\s+[-—–]?\s*(.*))?$/.exec(line);
    if (ret) {
      let acc = ret[1] ?? '';
      returns = acc;
      sink = (t) => {
        acc = acc ? `${acc} ${t}` : t;
        returns = acc;
      };
      continue;
    }
    if (line.startsWith('@') || line.trim() === '') {
      sink = null;
      continue;
    }
    sink?.(line.trim());
  }
  return { params, returns };
}

function checkParams(where, apiKind, parameters, tags, sf, isExempt, violations) {
  for (const p of parameters) {
    if (!ts.isIdentifier(p.name)) {
      violations.push(`${where}: parameter '${p.name.getText(sf)}' is a binding pattern; the ${apiKind} API needs simple identifier parameters so @param can name them.`);
      continue;
    }
    if (isExempt(p)) continue;
    const desc = tags.get(p.name.text);
    if (desc === undefined) violations.push(`${where} is missing @param ${p.name.text}.`);
    else if (!desc.trim()) violations.push(`${where}: @param ${p.name.text} has an empty description.`);
  }
  for (const tag of tags.keys()) {
    if (!parameters.some((p) => ts.isIdentifier(p.name) && p.name.text === tag)) {
      violations.push(`${where}: @param ${tag} does not match any parameter (stale tag?).`);
    }
  }
}

function checkReturns(where, typeNode, returns, sf, violations) {
  if (typeNode === undefined) {
    violations.push(`${where} has no return type annotation; annotate it explicitly so the gate can classify the result.`);
    return;
  }
  const rt = typeNode.getText(sf).replace(/\s+/g, ' ');
  if (/^(void|Promise<void>)$/.test(rt)) return;
  if (returns === null) violations.push(`${where} is missing @returns (return type: ${rt}).`);
  else if (!returns.trim()) violations.push(`${where}: @returns has an empty description.`);
}

function isExported(stmt) {
  return ts.canHaveModifiers(stmt) && (ts.getModifiers(stmt)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false);
}

function isNonPublic(member) {
  const mods = ts.canHaveModifiers(member) ? ts.getModifiers(member) : undefined;
  return (mods?.some((m) => m.kind === ts.SyntaxKind.PrivateKeyword || m.kind === ts.SyntaxKind.ProtectedKeyword) ?? false)
    || ('name' in member && member.name !== undefined && ts.isPrivateIdentifier(member.name));
}

function isStatic(member) {
  const mods = ts.canHaveModifiers(member) ? ts.getModifiers(member) : undefined;
  return mods?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword) ?? false;
}

function thisReceiver(p) {
  return ts.isIdentifier(p.name) && p.name.text === 'this';
}

function unwrapExpression(e) {
  let inner = e;
  while (
    ts.isParenthesizedExpression(inner) || ts.isAsExpression(inner) || ts.isSatisfiesExpression(inner)
    || ts.isNonNullExpression(inner) || ts.isTypeAssertionExpression(inner)
  ) inner = inner.expression;
  return inner;
}

function callableAnnotation(type) {
  if (ts.isFunctionTypeNode(type)) return type;
  if (!ts.isTypeLiteralNode(type)) return null;
  const signatures = type.members.filter((m) => ts.isCallSignatureDeclaration(m) || ts.isConstructSignatureDeclaration(m));
  if (signatures.length === 0) return null;
  if (signatures.length === 1 && type.members.length === 1 && signatures[0] !== undefined && ts.isCallSignatureDeclaration(signatures[0])) {
    return signatures[0];
  }
  return 'refuse';
}

function heritageExemption(cls, name, staticSide, checker) {
  const isProtected = (d) =>
    (ts.canHaveModifiers(d) ? ts.getModifiers(d) : undefined)?.some((m) => m.kind === ts.SyntaxKind.ProtectedKeyword) ?? false;
  for (const clause of cls.heritageClauses ?? []) {
    for (const t of clause.types) {
      const type = staticSide ? checker.getTypeAtLocation(t.expression) : checker.getTypeAtLocation(t);
      const prop = type.getProperty(name);
      if (prop === undefined) continue;
      const decls = prop.declarations ?? [];
      if (decls.length > 0 && decls.every(isProtected)) continue;
      let baseParams = null;
      let baseVoidReturn = null;
      for (const d of decls) {
        let params;
        let returnType;
        if (ts.isMethodDeclaration(d) || ts.isMethodSignature(d)) {
          params = d.parameters;
          returnType = d.type;
        } else if ((ts.isPropertySignature(d) || ts.isPropertyDeclaration(d)) && d.type !== undefined && ts.isFunctionTypeNode(d.type)) {
          params = d.type.parameters;
          returnType = d.type.type;
        } else continue;
        baseParams ??= new Set();
        for (const p of params) if (ts.isIdentifier(p.name)) baseParams.add(p.name.text.replace(/^_+/, ''));
        if (returnType !== undefined) {
          const voidish = /^(void|Promise<void>)$/.test(returnType.getText(d.getSourceFile()).replace(/\s+/g, ' '));
          baseVoidReturn = (baseVoidReturn ?? true) && voidish;
        }
      }
      return { baseParams, baseVoidReturn };
    }
  }
  return null;
}

function inferredReturnIsVoidish(m, checker) {
  const sig = checker.getSignatureFromDeclaration(m);
  if (sig === undefined) return true;
  const returned = checker.getReturnTypeOfSignature(sig);
  const awaited = checker.getAwaitedType(returned) ?? returned;
  return (awaited.flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined | ts.TypeFlags.Never)) !== 0;
}

function checkDescribed(where, raw, w) {
  if (!raw) w.violations.push(`${where} has no JSDoc.`);
  else if (!parseJsDoc(raw).doc) w.violations.push(`${where} has no description prose above its block tags.`);
}

function checkFunctionLike(where, raw, parameters, returnType, returnsWaived, w) {
  if (!raw) {
    w.violations.push(`${where} has no JSDoc.`);
    return;
  }
  if (!parseJsDoc(raw).doc) w.violations.push(`${where} has no description prose above its block tags.`);
  const { params, returns } = parseTags(raw);
  checkParams(where, 'exported', parameters, params, w.sf, thisReceiver, w.violations);
  if (!returnsWaived) checkReturns(where, returnType, returns, w.sf, w.violations);
}

function checkClass(cls, name, w) {
  checkDescribed(`exported class '${name}' (${pointer(w.rel, w.sf, cls)})`, rawJsDoc(w.text, cls), w);
  const overloadSigs = new Set();
  const documentedGetters = new Set();
  for (const m of cls.members) {
    if ('name' in m && m.name !== undefined && ts.isComputedPropertyName(m.name)) continue;
    if (ts.isMethodDeclaration(m) && !m.body && m.name) overloadSigs.add(m.name.getText(w.sf));
    if (ts.isGetAccessorDeclaration(m) && m.name) documentedGetters.add(m.name.getText(w.sf));
  }
  for (const m of cls.members) {
    if (isNonPublic(m) || ts.isConstructorDeclaration(m)) continue;
    if (!('name' in m) || m.name === undefined || ts.isComputedPropertyName(m.name)) continue;
    const mname = m.name.getText(w.sf);
    if (isStatic(m) && PROTOCOL_STATICS.has(mname)) continue;
    const exemption = heritageExemption(cls, mname, isStatic(m), w.checker);
    if (ts.isMethodDeclaration(m)) {
      if (m.body && overloadSigs.has(mname)) continue;
      const where = `exported class method '${name}.${mname}' (${pointer(w.rel, w.sf, m)})`;
      if (exemption !== null) {
        const raw = rawJsDoc(w.text, m);
        const base = exemption.baseParams;
        const inBase = (p) => base !== null && ts.isIdentifier(p.name) && base.has(p.name.text.replace(/^_+/, ''));
        if (base !== null && m.parameters.some((p) => !thisReceiver(p) && !inBase(p))) {
          checkParams(where, 'exported', m.parameters, parseTags(raw).params, w.sf, (p) => thisReceiver(p) || inBase(p), w.violations);
        }
        if (exemption.baseVoidReturn === true) {
          if (m.type !== undefined) {
            checkReturns(where, m.type, parseTags(raw).returns, w.sf, w.violations);
          } else if (!inferredReturnIsVoidish(m, w.checker)) {
            w.violations.push(`${where} returns a non-void result its heritage declaration does not document; annotate the return type and add @returns.`);
          }
        }
        continue;
      }
      checkFunctionLike(where, rawJsDoc(w.text, m), m.parameters, m.type, false, w);
    } else if (exemption !== null) {
      continue;
    } else if (ts.isGetAccessorDeclaration(m) || ts.isPropertyDeclaration(m)) {
      const kind = ts.isPropertyDeclaration(m) ? 'property' : 'accessor';
      checkDescribed(`exported class ${kind} '${name}.${mname}' (${pointer(w.rel, w.sf, m)})`, rawJsDoc(w.text, m), w);
    } else if (ts.isSetAccessorDeclaration(m) && !documentedGetters.has(mname)) {
      checkDescribed(`exported class accessor '${name}.${mname}' (${pointer(w.rel, w.sf, m)})`, rawJsDoc(w.text, m), w);
    }
  }
}

/** 提取声明节点上的标识符名称；匿名声明返回 undefined。 */
export function declarationName(declaration) {
  const name = declaration?.name;
  if (name && ts.isIdentifier(name)) return name.text;
  return undefined;
}

function checkDecl(stmt, prefix, overloadSigs, byName, ambient, w, only = /** @type {Set<string> | null} */ (null)) {
  const at = (n) => ` (${pointer(w.rel, w.sf, n)})`;
  if (ts.isFunctionDeclaration(stmt)) {
    const name = stmt.name?.text ?? 'default';
    if (prefix === '' && PROTOCOL_EXPORTS.has(name)) return;
    if (stmt.body && overloadSigs.has(name)) return;
    checkFunctionLike(`exported function '${prefix}${name}'${at(stmt)}`, rawJsDoc(w.text, stmt), stmt.parameters, stmt.type, false, w);
    return;
  }
  if (ts.isClassDeclaration(stmt)) {
    checkClass(stmt, `${prefix}${stmt.name?.text ?? 'default'}`, w);
    return;
  }
  if (ts.isInterfaceDeclaration(stmt)) {
    checkDescribed(`exported interface '${prefix}${stmt.name.text}'${at(stmt)}`, rawJsDoc(w.text, stmt), w);
    return;
  }
  if (ts.isTypeAliasDeclaration(stmt)) {
    checkDescribed(`exported type '${prefix}${stmt.name.text}'${at(stmt)}`, rawJsDoc(w.text, stmt), w);
    return;
  }
  if (ts.isEnumDeclaration(stmt)) {
    checkDescribed(`exported enum '${prefix}${stmt.name.text}'${at(stmt)}`, rawJsDoc(w.text, stmt), w);
    return;
  }
  if (ts.isVariableStatement(stmt)) {
    const raw = rawJsDoc(w.text, stmt);
    for (const d of stmt.declarationList.declarations) {
      const name = ts.isIdentifier(d.name) ? d.name.text : d.name.getText(w.sf);
      if (only !== null && !only.has(name)) continue;
      if (prefix === '' && PROTOCOL_EXPORTS.has(name)) continue;
      const where = `exported const '${prefix}${name}'${at(d)}`;
      const annotation = d.type !== undefined ? callableAnnotation(d.type) : null;
      const init = d.initializer !== undefined ? unwrapExpression(d.initializer) : undefined;
      if (annotation === 'refuse') {
        w.violations.push(`${where}: its callable type literal is not gate-classifiable; extract a named type and document it there.`);
      } else if (annotation !== null) {
        checkFunctionLike(where, raw, annotation.parameters, annotation.type, false, w);
      } else if (init !== undefined && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
        checkFunctionLike(where, raw, init.parameters, init.type, init.type === undefined && d.type !== undefined, w);
      } else {
        checkDescribed(where, raw, w);
      }
    }
    return;
  }
  if (ts.isModuleDeclaration(stmt) && ts.isIdentifier(stmt.name)) {
    const siblings = (byName.get(stmt.name.text) ?? []).filter((s) => s !== stmt);
    const merged = siblings.some((s) => parseJsDoc(rawJsDoc(w.text, s)).doc !== '');
    if (!merged) checkDescribed(`exported namespace '${prefix}${stmt.name.text}'${at(stmt)}`, rawJsDoc(w.text, stmt), w);
    let body = stmt.body;
    let nsPrefix = `${prefix}${stmt.name.text}.`;
    while (body !== undefined && ts.isModuleDeclaration(body)) {
      nsPrefix += `${body.name.getText(w.sf)}.`;
      body = body.body;
    }
    const declared = ambient
      || ((ts.canHaveModifiers(stmt) ? ts.getModifiers(stmt) : undefined)?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword) ?? false);
    if (body !== undefined && ts.isModuleBlock(body)) checkScope(body.statements, nsPrefix, w, declared);
    return;
  }
  if (ts.isImportEqualsDeclaration(stmt)) {
    const where = `exported alias '${prefix}${stmt.name.text}'${at(stmt)}`;
    const sym = w.checker.getSymbolAtLocation(stmt.name);
    const target = sym !== undefined && (sym.flags & ts.SymbolFlags.Alias) !== 0 ? w.checker.getAliasedSymbol(sym) : sym;
    const RICH_TARGETS = ts.SymbolFlags.Function | ts.SymbolFlags.Class | ts.SymbolFlags.ValueModule | ts.SymbolFlags.NamespaceModule;
    const rich = target === undefined
      || (target.flags & RICH_TARGETS) !== 0
      || w.checker.getTypeOfSymbol(target).getCallSignatures().length > 0;
    if (rich) {
      w.violations.push(`${where} aliases a callable, class, or namespace target whose signature/member contract the alias cannot carry; export the declaration directly instead.`);
      return;
    }
    checkDescribed(where, rawJsDoc(w.text, stmt), w);
    return;
  }
  w.violations.push(`exported statement${at(stmt)} uses an export form export-jsdoc does not handle; extend the gate.`);
}

/** 递归检查语句作用域内公开导出的 JSDoc 完备性，并将违例追加至 `w.violations`。 */
export function checkScope(statements, prefix, w, ambient, allowedNames) {
  const byName = new Map();
  const overloadSigs = new Set();
  const add = (name, stmt) => {
    byName.set(name, [...(byName.get(name) ?? []), stmt]);
  };
  for (const stmt of statements) {
    if (ts.isFunctionDeclaration(stmt)) {
      if (stmt.name) add(stmt.name.text, stmt);
      if (!stmt.body && stmt.name) overloadSigs.add(stmt.name.text);
    } else if (ts.isClassDeclaration(stmt) || ts.isInterfaceDeclaration(stmt)
      || ts.isTypeAliasDeclaration(stmt) || ts.isEnumDeclaration(stmt)) {
      if (stmt.name) add(stmt.name.text, stmt);
    } else if (ts.isModuleDeclaration(stmt) && ts.isIdentifier(stmt.name)) {
      add(stmt.name.text, stmt);
    } else if (ts.isVariableStatement(stmt)) {
      for (const d of stmt.declarationList.declarations) {
        if (ts.isIdentifier(d.name)) add(d.name.text, stmt);
      }
    }
  }
  const requested = new Map();
  const request = (stmt, name) => {
    const prior = requested.get(stmt);
    if (name === null || prior === null) {
      requested.set(stmt, null);
      return;
    }
    requested.set(stmt, prior === undefined ? new Set([name]) : prior.add(name));
  };
  for (const stmt of statements) {
    if (ts.isModuleDeclaration(stmt)
      && (ts.isStringLiteral(stmt.name) || (stmt.flags & ts.NodeFlags.GlobalAugmentation) !== 0)) {
      continue;
    }
    if (ts.isExportDeclaration(stmt)) {
      if (stmt.moduleSpecifier) continue;
      if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
        for (const el of stmt.exportClause.elements) {
          const exportedName = el.name.text;
          if (allowedNames !== undefined && !allowedNames.has(exportedName) && !allowedNames.has((el.propertyName ?? el.name).text)) continue;
          const local = (el.propertyName ?? el.name).text;
          for (const decl of byName.get(local) ?? []) request(decl, local);
        }
      }
      continue;
    }
    if (ts.isExportAssignment(stmt)) {
      if (stmt.isExportEquals) {
        w.violations.push(`export-equals assignment (${pointer(w.rel, w.sf, stmt)}) is not a gate-supported export form; use ESM named exports.`);
        continue;
      }
      if (allowedNames !== undefined && !allowedNames.has('default')) continue;
      const where = `default export (${pointer(w.rel, w.sf, stmt)})`;
      const expr = unwrapExpression(stmt.expression);
      if (ts.isIdentifier(expr)) {
        for (const decl of byName.get(expr.text) ?? []) request(decl, expr.text);
      } else if (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr)) {
        checkFunctionLike(where, rawJsDoc(w.text, stmt), expr.parameters, expr.type, false, w);
      } else {
        checkDescribed(where, rawJsDoc(w.text, stmt), w);
      }
      continue;
    }
    if (isExported(stmt) || (ambient && !ts.isImportDeclaration(stmt))) {
      if (allowedNames === undefined) {
        request(stmt, null);
      } else if (ts.isVariableStatement(stmt)) {
        for (const declaration of stmt.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name) && allowedNames.has(declaration.name.text)) {
            request(stmt, declaration.name.text);
          }
        }
      } else {
        const name = declarationName(stmt) ?? 'default';
        if (allowedNames.has(name)) request(stmt, null);
      }
    }
  }
  for (const stmt of statements) {
    const only = requested.get(stmt);
    if (only !== undefined) checkDecl(stmt, prefix, overloadSigs, byName, ambient, w, only);
  }
}
