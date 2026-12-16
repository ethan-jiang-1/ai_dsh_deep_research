// channel-start-fixture.support.ts — channel-start.e2e 的隔离夹具归档构造支援件（smoke 层支援件）。
// 被谁消费：checks/smoke/channel-start.e2e.ts（唯一消费方）。
// 从 channel-start.e2e 拆出外部适配器夹具脚本（fake git/npm/lsof/dashboard/pipe-holder/bin.js/handoff-term-hook），
// 让主入口专注控制流与 13 场景断言（≤550 行，清偿 script-file-size 例外）。
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { dirname, join } from 'node:path'

export function buildChannelStartFixture({ root, required, mutation, put }: {
  root: string
  required: readonly string[]
  mutation: string | null
  put: (path: string, content: string, executable?: boolean) => void
}): string {
  const parent = join(root, 'runtime/smoke-workspace')
  mkdirSync(parent, { recursive: true })
  const archive = mkdtempSync(join(parent, 'channel-start-e2e-'))
  for (const rel of required) {
    mkdirSync(dirname(join(archive, rel)), { recursive: true })
    copyFileSync(join(root, rel), join(archive, rel))
  }
  mkdirSync(join(archive, 'listeners'))
  put(join(archive, 'package.json'), '{"type":"module"}\n')
  put(join(archive, 'node_modules/tsx/package.json'), '{"name":"tsx","type":"module","exports":{"./esm":"./esm.mjs"}}\n')
  put(join(archive, 'node_modules/tsx/esm.mjs'), '// Dashboard adapter is plain JS; no TypeScript transform needed.\n')
  put(join(archive, 'checks/lib/harness/vendor-artifacts.ts'), 'console.log("boot 前自检绿：fixture external vendor artifacts")\n')
  const pack = join(archive, 'packages/deep-research-pack')
  put(join(pack, 'package.json'), '{"name":"dsh-deep-research-pack","version":"1.0.0","exports":{"./client":{"default":"./lib/client.js"}}}\n')
  put(join(pack, 'presets/fixture.patch.yml'), '[]\n')
  put(join(pack, 'payload.txt'), 'independent fixture payload\n')
  put(join(pack, 'lib/client.js'), 'window.__ModuleLoader__.load({ id: "dsh-deep-research-pack", factory: () => ({}) });\n')
  put(join(pack, 'lib/types/fixture.d.ts'), 'export declare const fixture: number\n')
  put(join(pack, 'README.md'), '# fixture pack\n')
  put(join(archive, 'bin/git'), '#!/bin/sh\n# env.sh hook configuration must not touch the real checkout.\nexit 0\n', true)
  put(join(archive, 'bin/npm'), '#!/bin/sh\nprintf \'%s\\n\' \'[{"files":[{"path":"package.json"},{"path":"presets/fixture.patch.yml"},{"path":"payload.txt"},{"path":"lib/client.js"},{"path":"lib/types/fixture.d.ts"},{"path":"README.md"}]}]\'\n', true)
  put(join(archive, 'bin/lsof'), `#!${process.execPath}
import * as fs from 'node:fs';
import * as path from 'node:path';
const arg = process.argv.find(value => value.startsWith('-iTCP:'));
const file = path.join(process.env.CHANNEL_FIXTURE_REGISTRY, (arg || '').slice(6) + '.json');
try { const value = JSON.parse(fs.readFileSync(file)); process.kill(value.pid, 0); console.log(value.pid); } catch { process.exitCode = 1; }
`, true)
  put(join(archive, 'probes/analyze/run-dashboard.ts'), `import { writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
writeFileSync(join(process.env.CHANNEL_FIXTURE_DIR, 'dashboard-pid'), String(process.pid));
if (process.env.CHANNEL_FIXTURE_BODY_EARLY_EXIT === '1') {
  const holder = spawn(process.execPath, [fileURLToPath(new URL('../../vendor/dsh/apps/cli/lib/pipe-holder.js', import.meta.url))], {
    env: process.env, stdio: ['ignore', 'inherit', 'inherit'], detached: false,
  });
  holder.once('error', error => { console.error(error); process.exit(31); });
}
const keep = setInterval(() => {}, 1000);
process.on('SIGTERM', () => { clearInterval(keep); process.exit(0); });
`)
  put(join(archive, 'vendor/dsh/apps/cli/lib/pipe-holder.js'), `import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.env.CHANNEL_FIXTURE_DIR;
process.on('SIGTERM', () => { writeFileSync(join(dir, 'descendant-term'), String(process.pid)); });
writeFileSync(join(dir, 'descendant-pid'), String(process.pid));
setInterval(() => {}, 1000);
`)
  put(join(archive, 'vendor/dsh/apps/cli/lib/bin.js'), `import { existsSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
if (process.argv.includes('--version')) { console.log('1.0.0'); process.exit(0); }
if (process.argv.includes('--dump-config')) { console.log('{}'); process.exit(0); }
const dir = process.env.CHANNEL_FIXTURE_DIR;
const port = process.env.DSH_RUN_PORT;
const registry = join(process.env.CHANNEL_FIXTURE_REGISTRY, port + '.json');
writeFileSync(join(dir, 'entered'), String(process.pid));
writeFileSync(join(dir, 'vendor-cwd'), process.cwd());
writeFileSync(join(dir, 'body-pid'), String(process.ppid));
let serving = false, stopping = false;
const tick = setInterval(() => {
  if (process.env.CHANNEL_FIXTURE_BODY_EARLY_EXIT === '1' && existsSync(join(dir, 'allow-body-exit')) && existsSync(join(dir, 'descendant-pid'))) {
    process.kill(process.ppid, 'SIGKILL');
    process.exit(29);
  }
  if (stopping) {
    if (existsSync(join(dir, 'allow-stop'))) process.exit(0);
  } else if (!serving && existsSync(join(dir, 'allow-ready'))) {
    if (process.env.CHANNEL_FIXTURE_FAIL === '1') process.exit(23);
    serving = true;
    writeFileSync(registry, JSON.stringify({ pid: process.pid }));
    console.log('dsh web: http://127.0.0.1:' + port + '/?token=fixture-' + process.pid);
  }
}, 15);
process.on('SIGTERM', () => { stopping = true; writeFileSync(join(dir, 'terminating'), String(process.pid)); });
process.on('exit', () => {
  clearInterval(tick);
  try { unlinkSync(registry); } catch {}
  writeFileSync(join(dir, 'closed'), String(process.pid));
});
`)
  put(join(archive, 'fixtures/handoff-term-hook.mjs'), `import { ChildProcess } from 'node:child_process';
import { writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
const isDriver = process.argv[1]?.endsWith('/tools/channel/run-driver.ts');
if (isDriver) {
  const original = ChildProcess.prototype.emit;
  let held = false;
  ChildProcess.prototype.emit = function (event, ...args) {
    const message = args[0];
    if (event !== 'message' || message?.type !== 'handed-off' || held) return Reflect.apply(original, this, [event, ...args]);
    held = true;
    const dir = process.env.CHANNEL_FIXTURE_DIR;
    const receiver = this;
    writeFileSync(join(dir, 'handoff-ack-held.json'), JSON.stringify({ driver: process.pid, supervisor: receiver.pid, generation: message.generation }));
    process.kill(process.pid, 'SIGTERM');
    void (async () => {
      while (!existsSync(join(dir, 'deliver-handoff-ack'))) await delay(10);
      Reflect.apply(original, receiver, [event, ...args]);
    })();
    return true;
  };
}
`)
  put(join(archive, 'fixture-manifest.json'), JSON.stringify({
    mutation, copiedOwners: required, externalAdapters: ['vendor CLI', 'vendor artifact check', 'dashboard', 'lsof', 'git', 'npm', 'tsx bootstrap'],
    schedulingSeam: 'NODE_OPTIONS fixture import holds delivery of the real handed-off IPC message, sends driver SIGTERM, and releases ACK at an explicit file barrier; no copied production source or function is replaced.',
    limits: 'No real DSH/GUI/model or external network; actual body/profile comparison and owner processes are exercised.',
  }, null, 2) + '\n')
  return archive
}
