// replay-request 回归 — 组装请求面比较判据（注入种类 / 定向归一化边界）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { captureReadyOf, compareReplayRequests, compareReplaySettlements, unjudgedInjectionKinds, unexpectedInjectionKinds, sentinelInAssistantText, turnCompleted } from '../../../checks/lib/shared/replay-request.mjs';

// 录制面 = 场景声明里的 cases（research-face 只录研究角色；方法编辑不是研究面，不应
// 因为盘上多一个 preset 就要求一份不存在的 research-face 录制）。
const MANIFEST = JSON.parse(readFileSync(new URL('../../../snapshots/replay/research-face/snapshot.json', import.meta.url), 'utf8'));
const roles = MANIFEST.cases.map((item) => item.preset);

const fixture = (role = 'lead') => readFileSync(new URL(
  `../../../snapshots/replay/research-face/${role === 'lead' ? '' : `${role}/`}session.v4.jsonl`, import.meta.url,
), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
const IDS = ['persona', 'headers', 'skill-catalog', 'runtime-context', 'time-context'];
const messageOf = (event) => event.type === 'system/message' ? event.data.message : event.data;
const byKind = (events, kind) => events.find((event) => (
  ['system/message', 'user/message'].includes(event.type) && messageOf(event).source?.kind === kind
));
const verdict = (expected, actual, id) => compareReplayRequests(expected, actual).find((item) => item.id === id);
const matchesCriterion = (event, id) => id === 'headers' ? event.type === 'request/header'
  : event.type === (id === 'persona' ? 'system/message' : 'user/message')
    && messageOf(event).source?.kind === (id === 'persona' ? 'system-prompt' : id);

test('a later request header model change fails even when the first header matches', () => {
  const expected = fixture();
  expected.push(structuredClone(expected.find((event) => event.type === 'request/header')));
  const actual = structuredClone(expected);
  actual.at(-1).data.header.config.model = 'changed-later-model';
  assert.equal(verdict(expected, actual, 'headers').ok, false);
});

for (const id of IDS) {
  test(`${id} fails if its required kind is absent on either side or both`, () => {
    const complete = fixture();
    const missing = complete.filter((event) => !matchesCriterion(event, id));
    for (const [expected, actual] of [[complete, missing], [missing, complete], [missing, missing]]) {
      const result = verdict(expected, actual, id);
      assert.equal(result.ok, false);
      assert.match(result.detail, /absent/);
    }
  });
}

test('agent-instructions 两侧都缺席 = 跳过（无项目 AGENTS.md）；单侧缺席 = 红', () => {
  const injection = { type: 'user/message', time: 1, data: { source: { kind: 'agent-instructions' },
    content: [{ type: 'text', text: 'project AGENTS.md' }] } };
  const withProject = [...fixture(), injection];
  const without = fixture();
  assert.equal(verdict(without, without, 'agent-instructions'), undefined);
  assert.equal(verdict(withProject, without, 'agent-instructions').ok, false);
  assert.equal(verdict(without, withProject, 'agent-instructions').ok, false);
});

test('empty logs never pass a required criterion', () => {
  const verdicts = compareReplayRequests([], []).map(({ ok }) => ok);
  assert.equal(verdicts.length, 5, '判据数 = persona + headers + 三个必需注入面；agent-instructions 可缺席');
  assert.deepEqual(verdicts, [false, false, false, false, false]);
});

for (const id of ['persona', 'skill-catalog', 'runtime-context']) {
  test(`${id} compares every occurrence and preserves message boundaries`, () => {
    const expected = fixture();
    const later = structuredClone(expected.find((event) => matchesCriterion(event, id)));
    expected.push(later);
    const actual = structuredClone(expected);
    messageOf(actual.at(-1)).content[0].text += '\nLater change.';
    assert.equal(verdict(expected, actual, id).ok, false);
    actual.pop();
    assert.equal(verdict(expected, actual, id).ok, false);
  });
}

test('injection attribution uses source kind rather than a reminder-looking body', () => {
  const expected = fixture();
  const actual = structuredClone(expected);
  byKind(actual, 'skill-catalog').data.source.kind = 'user';
  assert.equal(verdict(expected, actual, 'skill-catalog').ok, false);
});

test('runtime workspace identity can vary while its exact sandbox and approval rules remain visible', () => {
  const expected = fixture();
  const actual = structuredClone(expected);
  const context = byKind(actual, 'runtime-context').data;
  // 取参必须**限定在策略句内**（0.2.1 起 runtime-context 另有 `Current working directory:` 行
  // 也嵌同一个路径——裸 replace 会先命中那一行，等于测错了槽：2026-10-19 换 pin 实红）。
  const policyLine = /^Current DSH file policy: workspace-write\..*$/m.exec(context.content[0].text)?.[0];
  assert.ok(policyLine, 'the recorded sandbox policy sentence is present');
  const workspacePath = /session workspace: ("(?:[^"\\]|\\.)*")\./.exec(policyLine)?.[1];
  assert.ok(workspacePath, 'the recorded sandbox policy embeds a workspace identity');
  context.content[0].text = context.content[0].text.replace(policyLine, policyLine.replace(workspacePath, '"/tmp/replay space/workspace"'));
  assert.equal(verdict(expected, actual, 'runtime-context').ok, true);
  // 工作目录行的**值**与策略句同一身份（clone 位置），同样归一（2026-11-17：A/B 进 CI 后
  // 录制/回放异机——旧「不归一」决定与 snapshots/README §CI 车道冲突，runner cwd 恒异）；
  // 句式与该行在场仍是契约：改前缀或删行必须红（见下方反例与 119 行测试）。
  context.content[0].text = (byKind(expected, 'runtime-context').data.content[0].text)
    .replace(/^(Current working directory: )".+"(\.)$/m, '$1"/home/runner/work/ai_dsh_deep_research/ai_dsh_deep_research/research-workspace"$2');
  assert.equal(verdict(expected, actual, 'runtime-context').ok, true);
  // 非路径改动（换行文）仍红。
  context.content[0].text = (byKind(expected, 'runtime-context').data.content[0].text)
    .replace(/^Current working directory: /m, 'Current working dir: ');
  assert.equal(verdict(expected, actual, 'runtime-context').ok, false);
  // 策略模式本身是契约内容，不可归一。
  context.content[0].text = byKind(expected, 'runtime-context').data.content[0].text.replace('workspace-write', 'danger-full-access');
  assert.equal(verdict(expected, actual, 'runtime-context').ok, false);
});

// 0.2.1 换 pin 后的分工（旧断言钉的是「persona 里嵌 URL/路径」——上游已改为间接引用，
// 具体值下移 runtime-context；旧断言于是随基线换代变红，是本条改写的原因，不是放宽）：
// persona 侧**零归一化**必须由「persona 确实无可变令牌」+「正文任一字节改动即红」两头钉住。
test('persona carries no boot-generated identity and is compared verbatim', () => {
  const expected = fixture();
  const actual = structuredClone(expected);
  const persona = messageOf(byKind(actual, 'system-prompt'));
  const original = persona.content[0].text;
  assert.doesNotMatch(original, /127\.0\.0\.1/, 'boot identity values moved out of persona at 0.2.1');
  assert.doesNotMatch(original, /implementation checkout: "/, 'boot identity values moved out of persona at 0.2.1');
  // 零归一化 = 逐字比较：persona 正文任何改动都必须红（含「看起来可变」的 URL/路径字样）。
  persona.content[0].text = original.replace(/Web GUI/, 'Web GUi');
  assert.equal(verdict(expected, actual, 'persona').ok, false);
  persona.content[0].text = original + '\nhttp://127.0.0.1:3999 /tmp/dsh.checkout';
  assert.equal(verdict(expected, actual, 'persona').ok, false);
});

test('runtime-context normalizes only boot-generated GUI port, harness checkout, workspace root and cwd', () => {
  const expected = fixture();
  const actual = structuredClone(expected);
  const context = byKind(actual, 'runtime-context').data;
  const original = context.content[0].text;
  assert.match(original, /^Current DeepSeek Harness Web GUI URL: "http:\/\/127\.0\.0\.1:\d+"\.$/m);
  assert.match(original, /^Current DeepSeek Harness implementation checkout: ".+"\.$/m);
  context.content[0].text = original
    .replace(/^(Current DeepSeek Harness Web GUI URL: "http:\/\/127\.0\.0\.1:)\d+("\.)$/m, '$13999$2')
    .replace(/^(Current DeepSeek Harness implementation checkout: )".+"\.$/m, '$1"/tmp/dsh.checkout/vendor/dsh/".')
    .replace(/^(Current working directory: )".+"\.$/m, '$1"/home/runner/work/repo/research-workspace".');
  assert.notEqual(context.content[0].text, original, 'all boot identities must actually change');
  assert.equal(verdict(expected, actual, 'runtime-context').ok, true);
  // 端口之外的正文改动仍须红（归一化只碰这些位置身份槽，不吞别的差异）。
  context.content[0].text = original.replace(/^Current working directory: /m, 'Current working dir: ');
  assert.equal(verdict(expected, actual, 'runtime-context').ok, original === context.content[0].text);
  // 删掉 cwd 行也是红（该行在场本身是契约）。
  context.content[0].text = original.replace(/^Current working directory: ".+"\.\n/m, '');
  assert.equal(verdict(expected, actual, 'runtime-context').ok, false);
});

for (const id of IDS) {
  test(`${id} refuses identical malformed required payloads`, () => {
    const events = fixture();
    const event = events.find((item) => matchesCriterion(item, id));
    if (id === 'headers') delete event.data.header.tools;
    else messageOf(event).content = [];
    assert.equal(verdict(events, structuredClone(events), id).ok, false);
  });
}

for (const field of ['provider', 'tools', 'tool-order', 'schema', 'header-count']) {
  test(`headers retain ${field} changes in later entries`, () => {
    const expected = fixture();
    expected.push(structuredClone(expected.find((event) => event.type === 'request/header')));
    const actual = structuredClone(expected);
    const header = actual.at(-1).data.header;
    if (field === 'provider') header.config.provider = 'other-provider';
    if (field === 'tools') header.tools.pop();
    if (field === 'tool-order') header.tools.reverse();
    if (field === 'schema') header.tools[0].description += ' Changed schema guidance.';
    if (field === 'header-count') actual.pop();
    assert.equal(verdict(expected, actual, 'headers').ok, false);
  });
}

test('header schema keeps arbitrary SHA and loopback URL text unchanged', () => {
  const expected = fixture();
  const schema = expected.find((event) => event.type === 'request/header').data.header.tools[0];
  schema.description += `\nManual revision ${'a'.repeat(40)} at http://127.0.0.1:8000/manual`;
  const actual = structuredClone(expected);
  const changedSchema = actual.find((event) => event.type === 'request/header').data.header.tools[0];
  changedSchema.description = changedSchema.description.replace('a'.repeat(40), 'b'.repeat(40));
  assert.equal(verdict(expected, actual, 'headers').ok, false);
  changedSchema.description = schema.description.replace(':8000/manual', ':8001/manual');
  assert.equal(verdict(expected, actual, 'headers').ok, false);
});

test('object key order and session tuning do not change header assembly', () => {
  const expected = fixture();
  const actual = structuredClone(expected);
  const header = actual.find((event) => event.type === 'request/header').data.header;
  header.config.maxTokens = 100;
  header.config.reasoningEffort = 'off';
  header.adapterDefaults = { ignoredSessionSetting: true };
  header.tools = header.tools.map((tool) => Object.fromEntries(Object.entries(tool).reverse()));
  assert.equal(verdict(expected, actual, 'headers').ok, true);
});

test('source identities, digests, event times and session cwd do not replace model-visible bodies', () => {
  const expected = fixture();
  const actual = structuredClone(expected);
  for (const event of actual) {
    event.time = 999999999;
    event.id = 'new-event-id';
    if (event.type === 'session') event.cwd = '/tmp/new-cwd';
    if (['system/message', 'user/message'].includes(event.type)) messageOf(event).id = 'new-message-id';
  }
  const agent = byKind(actual, 'agent-instructions');
  if (agent !== undefined) agent.data.source.changes[0].digest = 'f'.repeat(40);
  byKind(actual, 'runtime-context').data.source.sections[0].text = 'source bookkeeping changed';
  // time-context 是已登记判据面：两侧都要有注入，且只比 turn/step（墙钟不可复现）。
  const timeContext = (step, stamp) => ({ type: 'user/message', time: 1, data: { source: { kind: 'time-context' },
    content: [{ type: 'text', text: `Time sampled while preparing turn 1, step ${step}: ${stamp}\nElapsed: 1s.` }] } });
  expected.push(timeContext(1, '2026-10-28T00:00:00+08:00'));
  actual.push(timeContext(1, '2030-01-01T00:00:00+08:00'));
  assert.ok(compareReplayRequests(expected, actual).every(({ ok }) => ok));
});

for (const id of ['persona', 'skill-catalog', 'runtime-context']) {
  test(`${id} retains arbitrary SHA, URL, path and date differences in real text`, () => {
    const expected = fixture();
    const event = expected.find((item) => matchesCriterion(item, id));
    const original = messageOf(event).content[0].text;
    for (const [want, got] of [
      ['a'.repeat(40), 'b'.repeat(40)],
      ['http://127.0.0.1:8000/manual', 'http://127.0.0.1:8001/manual'],
      ['/tmp/evidence/source.md', '/tmp/evidence/other.md'],
      ['2026-10-01', '2026-10-02'],
    ]) {
      messageOf(event).content[0].text = `${original}\nReference: ${want}`;
      const actual = structuredClone(expected);
      messageOf(actual.find((item) => matchesCriterion(item, id))).content[0].text = `${original}\nReference: ${got}`;
      assert.equal(verdict(expected, actual, id).ok, false, want);
    }
  });
}

test('runtime tool inventory and approval truth are compared even when workspace identity varies', () => {
  const expected = fixture();
  const context = byKind(expected, 'runtime-context').data;
  context.content[0].text += '\n\nAvailable tools: read, write, edit.';
  const actual = structuredClone(expected);
  const content = byKind(actual, 'runtime-context').data.content[0];
  content.text = content.text.replace('read, write, edit', 'read');
  assert.equal(verdict(expected, actual, 'runtime-context').ok, false);
  content.text = context.content[0].text.replace('Approval policy: ask', 'Approval policy: never');
  assert.equal(verdict(expected, actual, 'runtime-context').ok, false);
});

test('non-text content blocks are compared rather than discarded', () => {
  const expected = fixture();
  byKind(expected, 'skill-catalog').data.content.push({ type: 'image', url: 'image-a' });
  const actual = structuredClone(expected);
  byKind(actual, 'skill-catalog').data.content.at(-1).url = 'image-b';
  assert.equal(verdict(expected, actual, 'skill-catalog').ok, false);
});

test('an injection kind absent from the reviewed baseline is surfaced rather than silently ignored', () => {
  const expected = fixture();
  const actual = structuredClone(expected);
  actual.push({ type: 'user/message', time: 1,
    data: { source: { kind: 'project-context' }, content: [{ type: 'text', text: 'new model-visible injection' }] } });
  assert.deepEqual(unexpectedInjectionKinds(expected, actual), ['project-context']);
  assert.deepEqual(unexpectedInjectionKinds(expected, structuredClone(expected)), []);
  const promptOnly = actual.filter((event) => !['system/message', 'user/message'].includes(event.type)
    || messageOf(event).source?.kind !== 'project-context');
  assert.deepEqual(unexpectedInjectionKinds(expected, promptOnly), []);
});

test('a new system/message injection kind is surfaced too, not only user/message', () => {
  const expected = fixture();
  const actual = structuredClone(expected);
  actual.push({ type: 'system/message', time: 1,
    data: { message: { source: { kind: 'tool-policy' }, content: [{ type: 'text', text: 'new system injection' }] } } });
  assert.deepEqual(unexpectedInjectionKinds(expected, actual), ['tool-policy']);
  assert.deepEqual(unjudgedInjectionKinds(actual), ['tool-policy']);
});

test('every recorded role injects only kinds the compared judges cover（BUG-018）', () => {
  // 不变量：基线（人审过的录制）里的注入种类不得超出已登记的比对面。重录若带进未登记的种类，
  // 本条红——这是"重录后把该面加入比对面"这半句的唯一机械面。
  for (const role of roles) {
    const expected = fixture(role);
    assert.deepEqual(unjudgedInjectionKinds(expected), [], role);
    // 反向对照（防空语料）：守卫对确实未登记的种类会报出来，而不是恒返回空集。
    const smuggled = structuredClone(expected);
    smuggled.push({ type: 'system/message', time: 1,
      data: { message: { source: { kind: 'unregistered-kind' }, content: [{ type: 'text', text: 'x' }] } } });
    assert.deepEqual(unjudgedInjectionKinds(smuggled), ['unregistered-kind'], role);
  }
});

test('recorded roles each expose the required passing criteria', () => {
  for (const role of roles) {
    const events = fixture(role);
    const before = JSON.stringify(events);
    const results = compareReplayRequests(events, structuredClone(events));
    const expectedIds = IDS.filter((id) => id !== 'agent-instructions' || byKind(events, 'agent-instructions') !== undefined);
    assert.deepEqual(results.map(({ id }) => id), expectedIds, role);
    assert.ok(results.every(({ ok, detail }) => ok && typeof detail === 'string'), role);
    assert.equal(JSON.stringify(events), before, 'comparison must not mutate input');
  }
});

for (const [id, kind] of [['persona', 'system-prompt'], ['skill-catalog', 'skill-catalog'], ['runtime-context', 'runtime-context']]) {
  test(`${id} catches a changed injected body without consulting unchanged source metadata`, () => {
    const expected = fixture();
    const actual = structuredClone(expected);
    messageOf(byKind(actual, kind)).content[0].text += '\nChanged model-visible text.';
    const results = compareReplayRequests(expected, actual);
    assert.equal(results.find((item) => item.id === id)?.ok, false);
    assert.ok(results.filter((item) => item.id !== id).every((item) => item.ok));
  });
}

// ── BUG-030 正修：回合落定判据只认 assistant 文本 + turn/end 显式态 ──────────────────────
// 复现的坑：哨兵「探针完成」写在录制 prompt 里，A 层用**全文 includes** 判回合完成 → user/message
// 一落盘就放行 → 后续层在回合在飞时执行 → C5 金标准缺末行（当日 4 红 / 6 跑）。
// 判据正本 = 录制器 tools/record/record-role-fixture.mjs（2026-10-13 因同一坑改过），此处收成共享件。
// 负例留证 2026-10-13：BUG-018——删除一个 JUDGED_KINDS 或注入未声明种类 → unjudgedInjectionKinds 红。
// 负例留证 2026-10-18：BUG-030——把 sentinelInAssistantText 退回全文 includes → prompt 回显例红。
const line = (event) => JSON.stringify(event);
test('回合落定：哨兵只出现在 prompt 回显（user/message、agent/inbox/spliced）→ 不算落定（BUG-030）', () => {
  const log = [
    line({ type: 'agent/inbox/spliced', data: { text: '…以「探针完成」收尾。' } }),
    line({ type: 'user/message', data: { message: { content: [{ type: 'text', text: '…以「探针完成」收尾。' }] } } }),
    line({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '我在查资料。' }] } } }),
    line({ type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } }),
  ].join('\n');
  assert.equal(sentinelInAssistantText(log, '探针完成'), false, 'prompt 回显不得当收尾');
});

test('回合落定：哨兵出现在 assistant 文本里 → 落定', () => {
  const log = [
    line({ type: 'user/message', data: { message: { content: [{ type: 'text', text: '以「探针完成」收尾' }] } } }),
    line({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '探针完成，搜了 X、抓了 Y' }] } } }),
  ].join('\n');
  assert.equal(sentinelInAssistantText(log, '探针完成'), true);
});

test('回合结束显式态：turn/end 缺席或非 completed → 未结束（fail-loud 不静默放行）', () => {
  const assistant = line({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '探针完成' }] } } });
  assert.equal(turnCompleted([assistant].join('\n')), false, '缺 turn/end 即未结束');
  assert.equal(turnCompleted([assistant, line({ type: 'turn/end', data: { turn: 1, reason: { kind: 'error' } } })].join('\n')), false, '非 completed 不算结束');
  assert.equal(turnCompleted([assistant, line({ type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })].join('\n')), true);
});

test('time-context 只比 turn/step：墙钟不同不红，步序不同红', () => {
  const mk = (step, stamp) => ({ type: 'user/message', time: 1, data: { source: { kind: 'time-context' },
    content: [{ type: 'text', text: `Time sampled while preparing turn 2, step ${step}: ${stamp}` }] } });
  const base = fixture();
  const expected = [...base, mk(1, '2026-10-28T00:00:00+08:00')];
  const sameClockDiff = [...base, mk(1, '2031-05-05T11:11:11+08:00')];
  const diffStep = [...base, mk(2, '2026-10-28T00:00:00+08:00')];
  assert.ok(compareReplayRequests(expected, sameClockDiff).every(({ ok }) => ok), '墙钟差异不参与比较');
  const found = compareReplayRequests(expected, diffStep).find(({ id }) => id === 'time-context');
  assert.equal(found.ok, false, '注入步序变化必须红');
});

// 负例留证 2026-11-12：BUG-091 / BUG-106——历史 completed + 哨兵不得为后续 open/failed 回合作证。
// 还原法 = turnCompleted 用全量 some；sentinelInAssistantText 用全量 assistant texts。
test('BUG-091 / BUG-106 当前回合：历史 completed/哨兵不夺权，末回合 completed 才放行', () => {
  const ln = (obj) => JSON.stringify(obj)
  const done = [
    ln({ type: 'turn/start', data: { turn: 1 } }),
    ln({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '探针完成' }] } } }),
    ln({ type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } }),
  ]
  const open = [...done, ln({ type: 'turn/start', data: { turn: 2 } }), ln({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '仍在工作' }] } } })]
  const failed = [...open, ln({ type: 'turn/end', data: { turn: 2, reason: { kind: 'failed' } } })]
  assert.equal(turnCompleted(done.join('\n')), true)
  assert.equal(turnCompleted(open.join('\n')), false)
  assert.equal(turnCompleted(failed.join('\n')), false)
  assert.equal(sentinelInAssistantText(done.join('\n'), '探针完成'), true)
  assert.equal(sentinelInAssistantText(open.join('\n'), '探针完成'), false)
  assert.equal(sentinelInAssistantText(failed.join('\n'), '探针完成'), false)
})

// 2026-11-13 W1-2：快照 A/B 进 CI 时，录制在 dev home、回放在 temp home；runtime-context 里
// 的 profile 安装根是**位置身份**，不是模型可见语义。只归一前缀，包内 content 后缀仍逐字比。
test('runtime-context：profile 安装根随 DSH_HOME 归一；包内路径后缀仍逐字比较', () => {
  const msg = (root, file) => ({
    type: 'user/message',
    data: {
      source: { kind: 'runtime-context' },
      content: [{ type: 'text', text: `... ${root}/profiles/deep-research/node_modules/dsh-deep-research-pack/content/${file} ...` }],
    },
  })
  const a = msg('/Users/me/runtime/harness-home', 'manual.md')
  const b = msg('/home/ci/ci-home', 'manual.md')
  const c = msg('/home/ci/ci-home', 'other.md')
  assert.equal(compareReplayRequests([a], [b]).find((item) => item.id === 'runtime-context').ok, true)
  assert.equal(compareReplayRequests([a], [c]).find((item) => item.id === 'runtime-context').ok, false)
})

// 负例留证 2026-11-14：BUG-027——C0b 就绪谓词曾内联在慢壳；抽纯函数后 0/部分/全挂三态可直测。
// 红配方：把 every 改成 some → 部分挂载例变绿；把 0 期望当未就绪 → 空夹具例红。
test('捕获就绪：0 期望 / 部分 / 全挂 三态（BUG-027）', () => {
  assert.equal(captureReadyOf([], []), true)
  assert.equal(captureReadyOf(['a', 'b'], []), false)
  assert.equal(captureReadyOf(['a', 'b'], ['a']), false)
  assert.equal(captureReadyOf(['a', 'b'], ['b', 'a', 'c']), true)
  assert.equal(captureReadyOf(['a'], ['a']), true)
})

// 负例留证 2026-11-30：回放「脚本位全消费」判据（DSH `assertConsumed` 的本仓等价物）。
// 失败类原型 = `snapshot-replay.entry` 头注记过的事故：title LLM 也是 llm/stream 消费者，按 first-call 序
// 偷吃一个脚本位，3 次搜索只回放 2 次——当时修法是禁用 title，**没有计数断言**，下一个新 llm/stream 消费者
// 进来会再踩一次。红配方：让 live 少一次结算（expected 3 / actual 2）→ 本用例红。
test('回放结算计数：录制多少次模型结算，回放就必须消费多少次（assertConsumed 等价物）', () => {
  const settle = (text) => ({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } })
  const attempt = { type: 'assistant/attempt', data: { turn: 1, step: 1, stream: [] } }

  // 相等 → 绿（含 assistant/attempt 也计入结算）
  const three = [settle('a'), attempt, settle('b'), settle('c')]
  assert.equal(compareReplaySettlements(three, [...three]).ok, true)

  // 少一次（title LLM 偷吃脚本位）→ 红，且报出两个数
  const dropped = compareReplaySettlements(three, [settle('a'), settle('b'), settle('c')])
  assert.equal(dropped.ok, false, 'live 少一次结算必须红')
  assert.equal(dropped.expected, 4)
  assert.equal(dropped.actual, 3)
  assert.match(dropped.detail, /4/, '红详情必须点名期望数')
  assert.match(dropped.detail, /3/, '红详情必须点名实际数')

  // 多一次（新消费者又拉了一次模型）→ 红
  assert.equal(compareReplaySettlements([settle('a')], [settle('a'), settle('b')]).ok, false, 'live 多一次结算必须红')

  // 零结算的夹具（纯文本回合也有 1 次结算；真 0 = 没有模型调用）→ 相等即绿
  assert.equal(compareReplaySettlements([], []).ok, true)
})
