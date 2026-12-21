import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { repository } from '../app/scripts/latest-release.mjs';
import { root, run, version } from './release-config.mjs';

export const bootstrapName = 'outask-install.sh';

export function publishesBootstrap(repo, packageVersion = version()) {
  return repo.toLowerCase() === repository && !packageVersion.includes('-');
}

export function bootstrapContents(checkout = root) {
  const generator = join(checkout, 'app/scripts/bootstrap-script.mjs');
  if (!existsSync(generator)) return undefined;
  return run(process.execPath, [generator], { cwd: checkout, stdio: ['ignore', 'pipe', 'pipe'] }).stdout;
}
