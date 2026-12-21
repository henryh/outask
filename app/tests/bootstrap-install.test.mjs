import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const generator = fileURLToPath(new URL('../scripts/bootstrap-script.mjs', import.meta.url));
const target = { 'linux-x64': 'linux-x64', 'darwin-arm64': 'macos-arm64' }[`${process.platform}-${process.arch}`];

test('the curl script installs and reinstalls through the archive installer', { skip: !target }, t => {
  const work = mkdtempSync(join(tmpdir(), 'outask-bootstrap-test-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const source = join(work, 'Outask');
  const home = join(work, 'home');
  const entry = join(source, 'app/scripts/install-release.mjs');
  mkdirSync(dirname(entry), { recursive: true });
  mkdirSync(home);
  writeFileSync(entry, `
    import { appendFileSync } from 'node:fs';
    import { join } from 'node:path';
    appendFileSync(join(process.env.HOME, 'installed'), process.argv.slice(2).join(' ') + '\\n');
  `);
  const version = '1.2.3';
  writeFileSync(join(source, 'release.json'), JSON.stringify({ version, target }));
  const name = `Outask-${version}-${target}.tar.gz`;
  const packed = spawnSync('tar', ['-czf', name, 'Outask'], { cwd: work, encoding: 'utf8' });
  assert.equal(packed.status, 0, packed.stderr);
  const fixture = join(work, 'latest.json');
  const preload = new URL('./helpers/latest-fetch.mjs', import.meta.url);
  const generated = spawnSync(process.execPath, [generator], { encoding: 'utf8' });
  assert.equal(generated.status, 0, generated.stderr);
  function execute(input, options = {}) {
    writeFileSync(fixture, JSON.stringify({ archive: join(work, name), version, target, ...options }));
    return spawnSync('sh', [], {
      cwd: home, input, encoding: 'utf8', timeout: 15_000,
      env: { ...process.env, HOME: home, OUTASK_UPDATE_FIXTURE: fixture, NODE_OPTIONS: `--import=${preload}`,
        PATH: [dirname(process.execPath), process.env.PATH].join(delimiter) },
    });
  }
  for (let count = 0; count < 2; count++) {
    const result = execute(generated.stdout);
    assert.equal(result.status, 0, result.stderr);
  }
  const corrupt = execute(generated.stdout, { failure: 'corrupt' });
  assert.equal(corrupt.status, 1, corrupt.stderr);
  assert.match(corrupt.stderr, /Archive SHA256 differs from GitHub/);
  const oldNode = execute(generated.stdout, { nodeVersion: '20.0.0' });
  assert.equal(oldNode.status, 1, oldNode.stderr);
  assert.match(oldNode.stderr, /INCOMPATIBLE_RUNTIME.*found 20\.0\.0/);
  const truncated = execute(generated.stdout.split('\nOUTASK_BOOTSTRAP\n')[0]);
  assert.notEqual(truncated.status, 0, truncated.stderr);
  assert.equal(readFileSync(join(home, 'installed'), 'utf8'), 'install\ninstall\n');
});
