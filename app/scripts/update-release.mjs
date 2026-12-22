import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareVersions } from '../src/version.mjs';
import { installReleaseArchive, resolveLatest, updateTarget } from './latest-release.mjs';

export { latestAsset, latestReleaseUrl, updateTarget } from './latest-release.mjs';

export async function updateRelease({ destination, bin, releases, check = false, fetchRelease = fetch, target = updateTarget(), log = console.log }) {
  let context = 'could not resolve latest release: ';
  try {
    const latest = await resolveLatest(target, fetchRelease);
    const { asset } = latest;
    const installed = JSON.parse(readFileSync(join(destination, 'release.json'), 'utf8'));
    if (installed.target !== target) throw new Error('Installed archive target differs from the native host');
    const available = compareVersions(installed.version, asset.version) < 0;
    if (!available) {
      log(`Outask v${installed.version} is already current${compareVersions(installed.version, asset.version) > 0 ? ` (newer than stable v${asset.version})` : ''}.`);
      return { available: false, current: installed.version, latest: asset.version };
    }
    if (check) {
      log(`Update available: Outask v${installed.version} -> v${asset.version}.`);
      return { available: true, current: installed.version, latest: asset.version };
    }
    context = '';
    const output = await installReleaseArchive(latest, ['--bin-dir', bin, '--release-root', releases, '--update-existing']);
    log(output.trim());
    log(`Updated to Outask v${asset.version}.`);
    return { available: true, current: installed.version, latest: asset.version };
  } catch (error) {
    throw new Error(`UPDATE_FAILED: ${context}${error.message}. Check network access, tar and directory permissions, then retry update.`);
  }
}
