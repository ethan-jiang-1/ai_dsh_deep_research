// client.js — 零依赖开发态 Tab 黑匣子探针（仅经 dev overlay 注入，绝不进生产包）。
// 职责：
// 1. 标题前置 [<tag>:<port>] 标识（多 Tab 辨识，SPA 切标题后自动补回）；
// 2. 捕获 [role="alert"]、错误态 [role="status"] / Toast 文案；
// 3. 捕获非 2xx fetch 与网络失败（排除自身 /api/dev-diag/ 上报）；
// 4. 捕获 window error / unhandledrejection；
// 5. 本地脱敏后 POST /api/dev-diag/event，上报失败静默降级，绝不阻塞研究交互。
(function installDevTabDiag() {
  if (globalThis.__DSH_DEV_DIAG_INSTALLED__) return
  globalThis.__DSH_DEV_DIAG_INSTALLED__ = true

  var cfg = globalThis.__DSH_DEV_DIAG__ || {}
  var tag = typeof cfg.tag === 'string' && cfg.tag ? cfg.tag : 'dr'
  var port = cfg.port || (typeof location !== 'undefined' && location.port ? location.port : '')
  var prefix = port ? '[' + tag + ':' + String(port) + '] ' : '[' + tag + '] '

  function redact(text) {
    var s = String(text === null || text === undefined ? '' : text)
    s = s.replace(/\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{12,}\b/g, '[REDACTED:sk]')
    s = s.replace(/(\bBearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[REDACTED]')
    s = s.replace(/([?&](?:token|apiKey|api_key|key|secret)=)[^&#\s"'`]+/gi, '$1[REDACTED]')
    s = s.replace(/("(?:apiKey|api_key|token|authorization|cookie)"\s*:\s*")[^"]*(")/gi, '$1[REDACTED]$2')
    return s.length > 1000 ? s.slice(0, 1000) + '…' : s
  }

  function applyTitlePrefix() {
    if (typeof document === 'undefined') return
    var current = typeof document.title === 'string' ? document.title : ''
    if (!current.startsWith(prefix)) {
      document.title = current ? prefix + current : prefix.trim()
    }
  }

  function extractSessionId() {
    if (typeof location === 'undefined') return null
    var href = String(location.pathname || '') + String(location.search || '') + String(location.hash || '')
    var q = /[?&#](?:session|sessionId)=([A-Za-z0-9_-]{6,})/i.exec(href)
    if (q) return q[1]
    var p = /\/sessions?\/(?:session-)?([A-Za-z0-9_-]{6,})/.exec(href)
    return p ? p[1] : null
  }

  var rawFetch = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null
  var dedupe = new Map()
  var DEDUPE_MS = 2000

  function report(kind, level, message, detail) {
    if (!rawFetch) return
    var cleanMsg = redact(message).trim()
    if (!cleanMsg && !detail) return
    var now = Date.now()
    var key = kind + '|' + cleanMsg.slice(0, 120)
    var last = dedupe.get(key)
    if (last && now - last < DEDUPE_MS) return
    dedupe.set(key, now)
    if (dedupe.size > 100) {
      var oldest = dedupe.keys().next().value
      dedupe.delete(oldest)
    }

    var url = typeof location !== 'undefined' ? redact(location.pathname + location.search) : null
    var payload = {
      ts: now,
      source: 'client',
      kind: kind,
      level: level,
      port: port ? Number(port) || null : null,
      sessionId: extractSessionId(),
      url: url,
      message: cleanMsg,
      detail: detail || null,
    }
    try {
      rawFetch('/api/dev-diag/event', {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(function () {})
    } catch {
      // 上报失败绝不干扰页面主流程
    }
  }

  // 1) 标题前置 + 跟踪 SPA 动态修改
  applyTitlePrefix()
  if (typeof MutationObserver === 'function' && typeof document !== 'undefined') {
    var titleObserver = new MutationObserver(function () {
      applyTitlePrefix()
    })
    var headNode = document.head || document.documentElement
    if (headNode) {
      titleObserver.observe(headNode, { childList: true, subtree: true, characterData: true })
    }
  }

  // 2) Toast / [role="alert"] / 错误态 [role="status"] 捕获
  var ALERT_SELECTOR = '[role="alert"], [role="status"], [data-sonner-toast], [data-toast]'
  var ERROR_HINT_RE = /error|failed|denied|conflict|timeout|occupied|被占用|失败|错误|异常|超时|冲突|警告|无法/i
  function checkSingleAlertTarget(target) {
    if (!target || target.nodeType !== 1) return
    var role = typeof target.getAttribute === 'function' ? target.getAttribute('role') : ''
    var dataType = typeof target.getAttribute === 'function' ? (target.getAttribute('data-type') || '') : ''
    var text = String(target.textContent || '').replace(/\s+/g, ' ').trim()
    if (!text) return
    var isAlert = role === 'alert' || dataType === 'error' || dataType === 'warning'
    var isToastOrStatus = role === 'status' || (target.hasAttribute && (target.hasAttribute('data-sonner-toast') || target.hasAttribute('data-toast')))
    if (isAlert || (isToastOrStatus && ERROR_HINT_RE.test(text))) {
      report('ui/alert', dataType === 'warning' ? 'warn' : 'error', text, {
        role: role || null,
        dataType: dataType || null,
      })
    }
  }
  function inspectAlertNode(node, walkDescendants) {
    if (!node) return
    var el = node.nodeType === 3 ? node.parentNode : node
    if (!el || el.nodeType !== 1) return
    var seen = new Set()
    var addTarget = function (t) {
      if (t && !seen.has(t)) {
        seen.add(t)
        checkSingleAlertTarget(t)
      }
    }
    if (typeof el.closest === 'function') {
      addTarget(el.closest(ALERT_SELECTOR))
    } else if (typeof el.matches === 'function' && el.matches(ALERT_SELECTOR)) {
      addTarget(el)
    }
    if (walkDescendants && typeof el.querySelectorAll === 'function') {
      var nested = el.querySelectorAll(ALERT_SELECTOR)
      for (var i = 0; i < nested.length; i++) addTarget(nested[i])
    }
  }

  if (typeof MutationObserver === 'function' && typeof document !== 'undefined') {
    var domObserver = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var m = mutations[i]
        if (m.type === 'childList' && m.addedNodes) {
          for (var k = 0; k < m.addedNodes.length; k++) inspectAlertNode(m.addedNodes[k], true)
        } else if (m.type === 'attributes' || m.type === 'characterData') {
          inspectAlertNode(m.target, false)
        }
      }
    })
    var rootNode = document.documentElement || document.body
    if (rootNode) {
      domObserver.observe(rootNode, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['role', 'data-type', 'data-state'],
      })
    }
  }

  // 3) 非 2xx fetch 与网络失败捕获（跳过 /api/dev-diag/ 自循环）
  function reportHttpError(method, reqUrl, status, bodySnippet) {
    var cleanUrl = redact(reqUrl)
    var detail = { method: method, status: status, url: cleanUrl }
    if (bodySnippet !== undefined) detail.bodySnippet = redact(String(bodySnippet).slice(0, 300))
    report('http/error', status >= 500 ? 'error' : 'warn', method + ' ' + cleanUrl + ' -> ' + status, detail)
  }

  if (rawFetch) {
    globalThis.fetch = function wrappedDevDiagFetch(input, init) {
      var reqUrl = typeof input === 'string' ? input : (input && typeof input.url === 'string' ? input.url : '')
      if (reqUrl === '' && input && typeof input.href === 'string') reqUrl = input.href
      var isSelf = reqUrl.indexOf('/api/dev-diag/') !== -1
      var method = (init && init.method) || (input && input.method) || 'GET'
      return rawFetch(input, init).then(function (res) {
        if (!isSelf && res && typeof res.status === 'number' && (res.status < 200 || res.status >= 300)) {
          var status = res.status
          var ctype = res.headers && typeof res.headers.get === 'function' ? String(res.headers.get('content-type') || '') : ''
          var canSnippet = typeof res.clone === 'function' && (!ctype || /json|text/i.test(ctype))
          if (canSnippet) {
            try {
              res.clone().text().then(function (bodyText) {
                reportHttpError(method, reqUrl, status, bodyText)
              }).catch(function () {
                reportHttpError(method, reqUrl, status)
              })
            } catch {
              reportHttpError(method, reqUrl, status)
            }
          } else {
            reportHttpError(method, reqUrl, status)
          }
        }
        return res
      }, function (err) {
        if (!isSelf && (!err || err.name !== 'AbortError')) {
          report('http/network-error', 'error', method + ' ' + redact(reqUrl) + ' failed: ' + (err && err.message ? err.message : String(err)), {
            method: method,
            url: redact(reqUrl),
          })
        }
        throw err
      })
    }
  }

  // 4) JS 未捕获异常与 unhandledrejection
  if (typeof globalThis.addEventListener === 'function') {
    globalThis.addEventListener('error', function (ev) {
      var msg = (ev && ev.message) || (ev && ev.error && ev.error.message) || 'Uncaught error'
      report('js/error', 'error', msg, {
        filename: ev && ev.filename ? redact(ev.filename) : null,
        lineno: ev && typeof ev.lineno === 'number' ? ev.lineno : null,
        colno: ev && typeof ev.colno === 'number' ? ev.colno : null,
      })
    })
    globalThis.addEventListener('unhandledrejection', function (ev) {
      var reason = ev && ev.reason
      var msg = reason instanceof Error ? (reason.stack || reason.message) : String(reason === null || reason === undefined ? 'Unhandled rejection' : reason)
      report('js/unhandledrejection', 'error', msg, null)
    })
  }
})()
