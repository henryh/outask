import { readFileSync } from 'node:fs';
import checkRuntime from '../runtime.cjs';
import manifest from '../package.json' with { type: 'json' };

const download = readFileSync(new URL('./latest-release.mjs', import.meta.url), 'utf8');

// Keep execution inside a function so a truncated download cannot start it.
process.stdout.write(`#!/bin/sh
install_outask() {
  if ! command -v node >/dev/null 2>&1; then
    printf '%s\\n' 'Install a supported Node.js version and put node on PATH.' >&2
    return 1
  fi
  if ! command -v tar >/dev/null 2>&1; then
    printf '%s\\n' 'Install tar and put it on PATH.' >&2
    return 1
  fi
  node - <<'OUTASK_RUNTIME' || return 1
(${checkRuntime})(${JSON.stringify(manifest.engines.node)});
OUTASK_RUNTIME
  node --input-type=module - <<'OUTASK_BOOTSTRAP'
${download}
try {
  if (process.platform === 'win32') throw new Error('Use the Windows archive installer.');
  const latest = await resolveLatest(updateTarget());
  process.stdout.write(await installReleaseArchive(latest));
} catch (error) {
  console.error('Outask installation failed: ' + error.message);
  console.error('Check GitHub access and directory permissions. Use Linux x64 or macOS with Apple silicon.');
  process.exitCode = 1;
}
OUTASK_BOOTSTRAP
}
install_outask
`);
