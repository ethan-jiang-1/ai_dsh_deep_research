// cockpit-w1-seam.spec.ts — W1 seam regression verifying mountCockpitBench slot and locale wiring.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { installClientDom } from './client-dom-helpers.ts'
import * as clientEntry from '../../packages/deep-research-pack/src/client/index.ts'
import { mountCockpitBench } from './dsh-client-bench-helpers.ts'

installClientDom()
import {
  METHOD_COACH_CHAT,
  METHOD_COACH_PORTAL,
  RESEARCH_DEFAULTS_SLOT,
  RESEARCH_EVIDENCE_KIND,
  RESEARCH_FINAL_KIND,
  RESEARCH_GUIDE_SLOT,
  RESEARCH_HEADER_PILL_SLOT,
  RESEARCH_HUB_MAIN_SLOT,
  RESEARCH_HUB_PANEL_SLOT,
  RESEARCH_PANE_SLOT,
  RESEARCH_START_DOCK_SLOT,
  RESEARCH_STATUS_TAB_KIND,
  RESEARCH_TITLE_SLOT,
  RESEARCH_TOOLVIEW_SLOT,
  RESEARCH_TURN_TAIL_SLOT,
  RESEARCH_USER_TEXT_NODE_SLOT,
} from '../../packages/deep-research-pack/src/client/contract/keys.ts'

test('mountCockpitBench: keeps { inject, apply } entry shape, mounts slots and locale dictionaries, and disposes cleanly', async () => {
  assert.deepEqual(Object.keys(clientEntry).sort(), ['apply', 'inject'])

  const bench = await mountCockpitBench()
  try {
    assert.ok(bench.slots.entries(RESEARCH_PANE_SLOT).length >= 3, 'pane tabs must mount')
    assert.ok(bench.slots.entries(RESEARCH_TITLE_SLOT).length >= 3, 'live title slots must mount')
    assert.equal(bench.slots.entries(RESEARCH_GUIDE_SLOT).length, 1, 'guide slot must mount')
    assert.equal(bench.slots.entries(RESEARCH_HUB_PANEL_SLOT).length, 1, 'hub sidebar icon must mount')
    assert.equal(bench.slots.entries(RESEARCH_HUB_MAIN_SLOT).length, 1, 'hub main panel must mount')
    assert.ok(bench.slots.entries(RESEARCH_START_DOCK_SLOT).length >= 2, 'start dock cards must mount')
    assert.equal(bench.slots.entries(RESEARCH_DEFAULTS_SLOT).length, 1, 'defaults button must mount')
    assert.ok(bench.slots.entries(RESEARCH_HEADER_PILL_SLOT).length >= 2, 'header pill and non-lead badge must mount')
    assert.equal(bench.slots.entries(RESEARCH_TURN_TAIL_SLOT).length, 1, 'turn tail milestone must mount')
    assert.ok(bench.slots.entries(METHOD_COACH_PORTAL).length >= 2, 'method coach portal and defaults modal must mount on shell.overlay')
    assert.equal(bench.slots.entries(METHOD_COACH_CHAT).length, 1, 'method coach chat child slot must mount')
    assert.ok(bench.slots.entries(RESEARCH_TOOLVIEW_SLOT).length > 0, 'toolview cards must mount')
    assert.equal(bench.slots.entries(RESEARCH_USER_TEXT_NODE_SLOT).length, 1, 'user text chip must mount')

    assert.ok(bench.rightbarTabs.get(RESEARCH_STATUS_TAB_KIND) !== undefined)
    assert.ok(bench.rightbarTabs.get(RESEARCH_FINAL_KIND) !== undefined)
    assert.ok(bench.rightbarTabs.get(RESEARCH_EVIDENCE_KIND) !== undefined)

    const t = bench.locale.bind('deepResearchPack')
    await bench.locale.setLocale('zh')
    const zhLabel = t('hubPanelLabel')
    assert.ok(zhLabel.length > 0)
    await bench.locale.setLocale('en')
    const enLabel = t('hubPanelLabel')
    assert.ok(enLabel.length > 0)
    assert.notEqual(enLabel, zhLabel, 'live locale switch must update bound dictionary values')
  } finally {
    await bench.dispose()
  }

  assert.equal(bench.slots.entries(RESEARCH_PANE_SLOT).length, 0, 'dispose must clear registered slots')
  assert.equal(bench.rightbarTabs.get(RESEARCH_STATUS_TAB_KIND), undefined, 'dispose must clear rightbar tabs')
})
