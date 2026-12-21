import { readFileSync } from 'node:fs';

const { engines } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const runtime = readFileSync(new URL('../runtime.cjs', import.meta.url), 'utf8');
const manifestRange = "require('./package.json').engines.node";
if (!runtime.includes(manifestRange)) throw new Error('Runtime preflight must read its range from package.json');
const preflight = runtime.replace(manifestRange, () => JSON.stringify(engines.node));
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
${preflight}
OUTASK_RUNTIME
  node --input-type=module - <<'OUTASK_BOOTSTRAP'
${download}
let stage = 'select the native target';
try {
  if (process.platform !== 'linux' && process.platform !== 'darwin') {
    throw new Error('Unsupported platform');
  }
  const target = updateTarget();
  stage = 'resolve the latest stable release';
  const request = releaseRequest();
  const asset = latestAsset(await (await request(latestReleaseUrl)).json(), target);
  const output = await installReleaseArchive({
    asset, target, request, args: [],
    setStage: (value) => { stage = value; },
  });
  process.stdout.write(output);
} catch (error) {
  console.error('Outask could not ' + stage + ': ' + error.message);
  if (stage === 'select the native target') {
    console.error('Use Linux x64 or macOS with native Apple silicon Node.js.');
  } else {
    console.error('Check network access to GitHub and installation directory permissions, then retry.');
  }
  process.exitCode = 1;
}
OUTASK_BOOTSTRAP
}
install_outask
`);
