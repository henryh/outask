import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
  const bytes = readFileSync(join(work, name));
  const url = `https://github.com/henryh/outask/releases/download/v${version}/${name}`;
  const asset = {
    name, state: 'uploaded', browser_download_url: url, size: bytes.length,
    digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
  };
  const latest = { tag_name: `v${version}`, draft: false, prerelease: false, assets: [asset] };
  const preload = join(work, 'fetch.mjs');
  writeFileSync(preload, `
    import { readFileSync } from 'node:fs';
    if (process.env.BOOTSTRAP_OLD_NODE) {
      Object.defineProperty(process.versions, 'node', { value: '20.0.0' });
    }
    globalThis.fetch = async (url) => {
      if (url === 'https://api.github.com/repos/henryh/outask/releases/latest') {
        return Response.json(${JSON.stringify(latest)});
      }
      if (url === ${JSON.stringify(url)}) {
        const bytes = readFileSync(${JSON.stringify(join(work, name))});
        if (process.env.BOOTSTRAP_CORRUPT) bytes[0] ^= 1;
        return new Response(bytes);
      }
      throw new Error('Unexpected request: ' + url);
    };
  `);
  const generated = spawnSync(process.execPath, [generator], { encoding: 'utf8' });
  assert.equal(generated.status, 0, generated.stderr);
  const execute = (input, env = {}) => spawnSync('sh', [], {
    cwd: home, input, encoding: 'utf8', timeout: 15_000,
    env: { ...process.env, HOME: home, NODE_OPTIONS: `--import=${pathToFileURL(preload)}`,
      PATH: [dirname(process.execPath), process.env.PATH].join(delimiter), ...env },
  });
  for (let count = 0; count < 2; count++) {
    const result = execute(generated.stdout);
    assert.equal(result.status, 0, result.stderr);
  }
  const corrupt = execute(generated.stdout, { BOOTSTRAP_CORRUPT: '1' });
  assert.equal(corrupt.status, 1, corrupt.stderr);
  assert.match(corrupt.stderr, /Archive SHA256 differs from GitHub/);
  const oldNode = execute(generated.stdout, { BOOTSTRAP_OLD_NODE: '1' });
  assert.equal(oldNode.status, 1, oldNode.stderr);
  assert.match(oldNode.stderr, /INCOMPATIBLE_RUNTIME.*found 20\.0\.0/);
  const truncated = execute(generated.stdout.split('\nOUTASK_BOOTSTRAP\n')[0]);
  assert.notEqual(truncated.status, 0, truncated.stderr);
  assert.equal(readFileSync(join(home, 'installed'), 'utf8'), 'install\ninstall\n');
});
