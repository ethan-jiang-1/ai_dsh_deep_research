/** 驱动入参（全部走显式参数——本函数会被序列化进浏览器执行，不闭包模块变量）。 */
export interface HitlCardInput {
  targetSessionId: string
  expectedCardKey: string
  action?: string
  index?: number | undefined
  value?: string | undefined
  expectedLabels?: string[] | undefined
}
export interface HitlCardResult {
  ready: boolean
  reason: string | null
  cardKey?: string | null
  filled?: boolean
  radioCount?: number
  checkedCount?: number
  checkedIndex?: number | null
  labels?: string[]
  checkedLabel?: string | null
  submitFound?: boolean
  submitDisabled?: boolean
  advanceFound?: boolean
  advanceDisabled?: boolean
  textFieldAvailable?: boolean
  textValue?: string | null
  label?: string
  prompt?: string
  clicked?: boolean
  kind?: 'advance' | 'final'
}
export function operateOnTargetCard({ targetSessionId, expectedCardKey, action = 'identity', index, value, expectedLabels }: HitlCardInput): HitlCardResult {
  const visible = (element: Element): boolean => {
    for (let current: Element | null = element; current !== null; current = current.parentElement) {
      const style = getComputedStyle(current)
      if (style.display === 'none' || style.visibility === 'hidden'
        || style.opacity === '0' || current.getAttribute('aria-hidden') === 'true') return false
      if (style.display === 'contents') continue
      const rect = current.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return false
    }
    return true
  }
  const active = [...document.querySelectorAll('[data-conversation-content]')].filter(visible)
  if (active.length !== 1) return { ready: false, reason: active.length === 0 ? 'active-session-unavailable' : 'active-session-ambiguous' }
  const activeConversation = active[0]
  if (activeConversation === undefined) return { ready: false, reason: 'active-session-unavailable' }
  if (activeConversation.getAttribute('data-conversation-session') !== targetSessionId) return { ready: false, reason: 'active-session-mismatch' }
  const selected = [...document.querySelectorAll('[data-row-key^="session:"][aria-selected="true"]')].filter(visible)
  if (selected.length !== 1) return { ready: false, reason: selected.length === 0 ? 'session-row-not-selected' : 'session-row-ambiguous' }
  const selectedRow = selected[0]
  if (selectedRow === undefined || selectedRow.getAttribute('data-row-key') !== `session:${targetSessionId}`) return { ready: false, reason: 'session-row-ambiguous' }
  if (action === 'session') return { ready: true, reason: null }
  const composers = [...activeConversation.querySelectorAll('[data-conversation-region="composer"]')].filter(visible)
  const cards = composers.flatMap(composer => [...composer.querySelectorAll('[data-question-key], [data-plan-review-key]')].filter(visible))
  if (cards.length === 0) return { ready: false, reason: 'ask-card-unavailable' }
  if (cards.length !== 1) return { ready: false, reason: 'ask-card-ambiguous' }
  const card = cards[0]
  if (card === undefined) return { ready: false, reason: 'ask-card-unavailable' }
  const cardKey = card.getAttribute('data-question-key') ?? card.getAttribute('data-plan-review-key')
  if (cardKey !== expectedCardKey) return { ready: false, reason: 'ask-card-mismatch' }
  if (action === 'identity') return { ready: true, reason: null, cardKey }
  const groups = [...card.querySelectorAll('[role="radiogroup"]')]
  if (groups.length > 1) return { ready: false, reason: 'radio-group-ambiguous' }
  const radiosIn = (el: Element): Element[] => [...el.querySelectorAll('button[role="radio"]')]
  const singleGroup = groups.at(0)
  const group: Element = singleGroup !== undefined && radiosIn(singleGroup).length > 0 ? singleGroup : card
  const radios = group === card ? [] : radiosIn(group)
  const labels = radios.map(button => (button.textContent || '').trim())
  const isTextControl = (el: Element): el is HTMLTextAreaElement | HTMLInputElement => el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement
  const textControlsIn = (root: Element): Array<HTMLTextAreaElement | HTMLInputElement> =>
    [...root.querySelectorAll('textarea, input[type="text"]')].filter(visible).filter(isTextControl)
  const buttonsIn = (root: Element): Element[] => [...root.querySelectorAll('button')]
  const isDisabled = (el: Element | undefined): boolean => el !== undefined && 'disabled' in el && el.disabled === true
  const clickElement = (el: Element): void => { (el as HTMLElement).click() }
  const fillTextField = (field: HTMLTextAreaElement | HTMLInputElement): void => {
    const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(field, value)
    field.dispatchEvent(new InputEvent('input', { bubbles: true, ...(value === undefined ? {} : { data: value }), inputType: 'insertText' }))
    field.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const fillCustomField = (fields: Array<HTMLTextAreaElement | HTMLInputElement>): HitlCardResult => {
    if (fields.length !== 1) return { ready: false, reason: fields.length === 0 ? 'custom-field-unavailable' : 'custom-field-ambiguous' }
    const field = fields[0]
    if (field === undefined) return { ready: false, reason: 'custom-field-unavailable' }
    if (field.disabled) return { ready: false, reason: 'custom-field-disabled' }
    fillTextField(field)
    return { ready: true, reason: null, filled: true }
  }
  if (radios.length === 0 && (action === 'observe' || action === 'custom')) {
    const fields = textControlsIn(card)
    if (action === 'custom') return fillCustomField(fields)
    const all = buttonsIn(card)
    const finals = all.filter(b => /^(Submit|提交)$/i.test((b.textContent || '').trim()))
    const advances = all.filter(b => /^(Next|继续|下一题|Skip|跳过)$/i.test((b.textContent || '').trim()))
    return {
      ready: true, reason: null, radioCount: 0, checkedCount: 0, checkedIndex: null,
      labels: [], checkedLabel: null,
      submitFound: finals.length === 1,
      submitDisabled: finals.length !== 1 || isDisabled(finals[0]),
      advanceFound: advances.length >= 1,
      advanceDisabled: advances.every(isDisabled),
      textFieldAvailable: fields.length === 1,
      textValue: fields.length === 1 ? fields[0]?.value ?? '' : null,
    }
  }
  if (action === 'observe') {
    if (groups.length !== 1) return { ready: false, reason: 'radio-group-unavailable' }
    let scope: Element | null = group
    let submits: Element[] = []
    for (let up = 0; up < 4 && submits.length === 0; up++) {
      const parent: Element | null = scope.parentElement
      if (parent === null || !card.contains(parent)) break
      scope = parent
      submits = buttonsIn(parent).filter(button => /^(Submit|提交)$/i.test((button.textContent || '').trim()))
    }
    if (submits.length > 1) return { ready: false, reason: 'submit-ambiguous' }
    const checkedRadios = radios.filter(button => button.getAttribute('aria-checked') === 'true')
    const checked = checkedRadios[0] ?? null
    return {
      ready: true,
      reason: null,
      radioCount: radios.length,
      checkedCount: checkedRadios.length,
      checkedIndex: checked === null ? null : radios.indexOf(checked),
      labels: radios.map(button => (button.textContent || '').trim()),
      checkedLabel: checked === null ? null : (checked.textContent || '').trim(),
      submitFound: submits.length === 1,
      submitDisabled: submits.length === 1 && isDisabled(submits[0]),
      ...(() => {
        const adv = buttonsIn(card).filter(b => /^(Next|继续|下一题|Skip|跳过)$/i.test((b.textContent || '').trim()))
        return { advanceFound: adv.length >= 1, advanceDisabled: adv.every(isDisabled) }
      })(),
      textFieldAvailable: textControlsIn(card).length === 1,
      textValue: null,
    }
  }
  if (action === 'click-option') {
    if (groups.length !== 1) return { ready: false, reason: 'radio-group-unavailable' }
    if (Array.isArray(expectedLabels) && (expectedLabels.length !== radios.length
      || expectedLabels.some((label, i) => label !== labels[i]))) {
      return { ready: false, reason: 'question-options-changed' }
    }
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= radios.length) return { ready: false, reason: 'radio-index-unavailable' }
    const radio = radios[index]
    if (radio === undefined) return { ready: false, reason: 'radio-index-unavailable' }
    radio.scrollIntoView({ block: 'center' })
    clickElement(radio)
    let prompt: Element = group
    for (let up = 0; up < 4; up++) {
      const parent: Element | null = prompt.parentElement
      if (parent === null || !card.contains(parent)) break
      prompt = parent
    }
    return {
      ready: true,
      reason: null,
      label: (radio.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
      prompt: (prompt.textContent || '').replace(/\s+/g, ' ').slice(0, 140),
    }
  }
  if (action === 'click-advance') {
    const field = textControlsIn(card)[0] ?? null
    const hasText = field !== null && field.value.trim() !== ''
    const order = hasText ? ['Next', '继续', '下一题', 'Skip', '跳过'] : ['Skip', '跳过', 'Next', '继续', '下一题']
    let scope: Element | null = group
    for (let up = 0; up < 5; up++) {
      const buttons = buttonsIn(scope).filter(b => !isDisabled(b))
      for (const want of order) {
        const hit = buttons.find(b => (b.textContent || '').trim().toLowerCase() === want.toLowerCase())
        if (hit === undefined) continue
        hit.scrollIntoView({ block: 'center' })
        clickElement(hit)
        return { ready: true, reason: null, clicked: true, kind: 'advance', label: want }
      }
      const parent: Element | null = scope.parentElement
      if (parent === null || !card.contains(parent)) break
      scope = parent
    }
    return { ready: false, reason: 'advance-unavailable' }
  }
  if (action === 'click-submit') {
    const re = /^(Submit|提交)$/i // 推进钮（Next/Skip…）走 click-advance——此处只点终局提交
    const submits: Element[] = []
    if (radios.length === 0) {
      submits.push(...buttonsIn(card).filter(button => re.test((button.textContent || '').trim())))
    } else {
      let scope: Element | null = group
      for (let up = 0; up < 4 && submits.length === 0; up++) {
        const parent: Element | null = scope.parentElement
        if (parent === null || !card.contains(parent)) break
        scope = parent
        submits.push(...buttonsIn(parent).filter(button => re.test((button.textContent || '').trim())))
      }
    }
    if (submits.length !== 1) return { ready: false, reason: submits.length === 0 ? 'submit-unavailable' : 'submit-ambiguous' }
    const submitButton = submits[0]
    if (submitButton === undefined) return { ready: false, reason: 'submit-unavailable' }
    if (isDisabled(submitButton)) return { ready: false, reason: 'submit-disabled' }
    const text = (submitButton.textContent || '').trim()
    const kind = /^(Next|继续|下一题|Skip|跳过)$/i.test(text) ? 'advance' : 'final'
    submitButton.scrollIntoView({ block: 'center' })
    clickElement(submitButton)
    return { ready: true, reason: null, clicked: true, kind }
  }
  if (action === 'custom') {
    return fillCustomField(textControlsIn(card))
  }
  return { ready: false, reason: 'action-unavailable' }
}
