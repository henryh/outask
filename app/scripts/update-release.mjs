import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareVersions } from '../src/version.mjs';
import { installReleaseArchive, latestAsset, latestReleaseUrl, releaseRequest, updateTarget } from './latest-release.mjs';

export { latestAsset, latestReleaseUrl, updateTarget } from './latest-release.mjs';

export async function updateRelease({ destination, bin, releases, check = false, fetchRelease = fetch, target = updateTarget(), log = console.log }) {
  let stage = 'resolve latest release';
  try {
    const request = releaseRequest(fetchRelease);
    const asset = latestAsset(await (await request(latestReleaseUrl)).json(), target);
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
    const output = await installReleaseArchive({
      asset, target, request, args: ['--bin-dir', bin, '--release-root', releases, '--update-existing'],
      setStage: (value) => { stage = value; },
    });
    log(output.trim());
    log(`Updated to Outask v${asset.version}.`);
    return { available: true, current: installed.version, latest: asset.version };
  } catch (error) {
    throw new Error(`UPDATE_FAILED: could not ${stage}: ${error.message}. Check network access, tar and directory permissions, then retry update.`);
  }
}
