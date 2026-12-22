import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const generator = fileURLToPath(new URL('../scripts/bootstrap-script.mjs', import.meta.url));

test('the curl script rejects a truncated stream and an unsupported Node.js runtime', { skip: process.platform === 'win32' }, t => {
  const work = mkdtempSync(join(tmpdir(), 'outask-bootstrap-test-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const generated = spawnSync(process.execPath, [generator], { encoding: 'utf8' });
  assert.equal(generated.status, 0, generated.stderr);
  const marker = join(work, 'node-invocations');
  const preload = join(work, 'preflight.mjs');
  writeFileSync(marker, '');
  writeFileSync(preload, `
    import { appendFileSync } from 'node:fs';
    appendFileSync(${JSON.stringify(marker)}, 'node');
    Object.defineProperty(process.versions, 'node', { value: '20.0.0' });
    globalThis.fetch = () => { throw new Error('Preflight must stop before downloading'); };
  `);
  const execute = input => spawnSync('sh', [], {
    cwd: work, input, encoding: 'utf8', timeout: 15_000,
    env: { ...process.env, HOME: work, NODE_OPTIONS: `--import=${pathToFileURL(preload)}`,
      PATH: [dirname(process.execPath), process.env.PATH].join(delimiter) },
  });

  const truncated = execute(generated.stdout.split('\nOUTASK_BOOTSTRAP\n')[0]);
  assert.equal(typeof truncated.status, 'number', truncated.error?.message);
  assert.notEqual(truncated.status, 0, truncated.stderr);
  assert.equal(readFileSync(marker, 'utf8'), '');

  const oldNode = execute(generated.stdout);
  assert.equal(oldNode.status, 1, oldNode.stderr);
  assert.match(oldNode.stderr, /INCOMPATIBLE_RUNTIME.*found 20\.0\.0/);
  assert.equal(readFileSync(marker, 'utf8'), 'node');
});
