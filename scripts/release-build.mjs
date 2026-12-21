#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { reportError } from '../app/scripts/output.mjs';
import { bootstrapContents, bootstrapName } from './release-bootstrap.mjs';
import { distRoot, run, targetList, root, version } from './release-config.mjs';

try {
  const targets = targetList();
  const args = ['app/scripts/release.mjs'];
  for (const target of targets) args.push('--target', target);
  run(process.execPath, args, { cwd: root });
  if (!version().includes('-') && targets.some(target => target !== 'windows-x64')) {
    writeFileSync(join(distRoot, bootstrapName), bootstrapContents());
  }
} catch (error) {
  reportError(error);
  process.exitCode = 1;
}
