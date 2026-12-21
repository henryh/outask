# Release delivery

User-visible changes include a stable release by default. Only an owner's explicit
`RELEASE_DEFERRED` decision defers publication; internal work
records `NO_RELEASE` with a reason. The owner's merge approves the exact candidate;
Actions tags, publishes and verifies it under the [delivery sequence](contributing.md#task-delivery).

## Work Origin scheduling

Deliver unrelated active contributor tasks before starting Work Origin synchronization implementation. Recheck the backlog before starting and keep the implementation task blockers aligned. Contract planning and task recording under task 9 may proceed before that gate.

Release every Work Origin synchronization change, including the client, coordination fields, offline reconciliation, server setup wrappers and related hook changes, only in Outask 2.0.0 or later. Apply this gate to synchronization tasks as they are approved.

## Prepare the candidate

Begin version changes, release notes, platform packaging and artifact acceptance in [stage 2 of task delivery](contributing.md#stage-2-delivery), after the owner accepts the feature from source and agrees to delivery. Apply the release decision above before preparing a version.

Keep implementation, documentation, candidate task closure and release in the
same task PR. Include all still-unreleased user-visible changes since the latest
published tag. Use the next minor version by default, or a major for large/breaking
changes. Stable requests require a numeric `MAJOR.MINOR.PATCH` package version and notes covering RC changes and corrections too.

Commit these together:

- `app/package.json`: advancing three-component SemVer.
- `app/package-lock.json`: matching top-level/root-package versions.
- `app/mcp/server.json`: matching server and npm package versions.
- `docs/release-notes.md`: exact final UTF-8 notes with a final newline.

Use title `Outask v<distribution-version>` to opt into release. A separately
requested standalone release uses `release-<distribution-version>`; `release-*`
branches are always checked as release candidates.
Package `1.1.0` maps to tag `v1.1`, title `Outask v1.1` and
`Outask-1.1-<target>.tar.gz`; nonzero patches stay complete. Prerelease suffixes
remain and produce GitHub prereleases. Existing releases stay unchanged.

Each platform build produces one Outask archive. Release names, assets, notes validation and recovery use the same naming contract. Release publication accepts only the repository owner's merge commit of the approved PR head; squash/rebase merges and changed notes are rejected. The current approver lookup supports personally owned repositories; organisation ownership requires an explicit approver implementation. Follow [task delivery](contributing.md#task-delivery) for candidate review, approval and integration.

## Exact notes

Start with the opening sentence of `README.md` as an unheaded paragraph. Then use these five `##` headings once each in order:

1. `Downloads`: only direct archive links for Linux x64, macOS Apple silicon and Windows x64. Auxiliary files such as `SHA256SUMS` remain available under GitHub Assets; do not duplicate their links in the description.
2. `What's new`: a few short bullets describing changes a user can notice or act on since the latest published release. Explain the result for the user; keep internal implementation, CI, tests and publication mechanics in the PR. Link to the installation/update guide for upgrade or migration requirements instead of repeating procedures in the description.
3. `Install`: Node.js 22.23.3 or later on PATH; extract and open the Outask
   directory in a terminal. Show `./install.sh` for Linux, `./Install.command`
   for macOS and one Windows block with `./Install.cmd  # PowerShell` and
   `Install.cmd   & rem cmd.exe`.
   Do not include extraction commands, `cd` or platform placeholders. Keep upgrade, migration and session-management procedures, Node-provider choices and incidental platform setup advice in the installation/update guide. Do not repeat them in release descriptions.
4. `Run`: create and list from a project directory; open a new terminal after install.
5. `Documentation`: Basic use, Full operator reference and MCP setup links.

Use the actual repository, approved compact tag and archive names. CD validates
and publishes the committed file without rewriting it. Recovery preserves the
approved installer commands from the original release. Generated archive README
and installer help contain commands/defaults only for their destination platform.

## Check before merge and publish after merge

Release PR CI validates version/lockfile/notes and runs six native CI jobs. The
shared `release-archives.yml` builds one archive per platform and accepts each
with Node.js 22.23.3 and 24 before uploading Actions artifacts. Archive/download
acceptance uses `node scripts/ci.mjs archive` / `downloaded`; Windows uses native
PowerShell/system tar.

For stable releases, the Linux and macOS jobs also install and reinstall
through `outask-install.sh`, using the actual archive with controlled GitHub
responses. The Linux job retains the accepted script as the `release-bootstrap`
Actions artifact. For `henryh/outask`, the publisher verifies it against the
approved checkout and requires it alongside the three archives and `SHA256SUMS`.
The bootstrap resolves releases from `henryh/outask`.

After owner merge, `Release` verifies the owner, two-parent merge of the exact PR
head and exact notes, then reruns merged-main CI and the shared native archive
workflow at that merge. Only the publisher has `contents: write`: it creates the
annotated main tag, stages all three verified archives in a draft with exact
name/notes and publishes. Stable publication explicitly sets GitHub Latest and
checks the latest-release API; prereleases explicitly leave Latest unchanged.
Failed required checks stop tagging/publication.

Six downloaded-archive jobs verify the published assets on the three platforms
with both Node versions. For stable `henryh/outask` releases, Linux and macOS also download the
script from its public GitHub Latest URL, compare it against the approved
script, and install through it with real GitHub downloads. Treat these checks
as read-only delivery verification. Failures require investigation before closure.

## npm publication

Build the npm tarball through the same payload preparation as archives with `node app/scripts/release.mjs --npm`. Native CI accepts the packed package with `node scripts/ci.mjs npm`; the release archive workflow retains the accepted tarball as the `npm-package` Actions artifact.

The npm publisher requires `OUTASK_NPM_OWNER` to identify a package maintainer and OIDC trust for `.github/workflows/release.yml`. It publishes only the accepted artifact from the approved revision. Existing versions must match accepted bytes, and prereleases preserve `latest`. Public-registry acceptance requires a published package entry; an absent package reports `WAITING`.

Verify the public package read-only with `node scripts/ci.mjs npm-downloaded`. Packed lifecycle checks exercise updates through a controlled local registry; public download checks require an existing published version. Required archive publication and download checks still apply.

## GitHub Packages publication

The owner-merged `Release` workflow also publishes `@henryh/outask` to `https://npm.pkg.github.com` from the same accepted `npm-package` artifact. The GitHub Packages job changes only the packed `package.json` name and `publishConfig`, plus matching root name fields if a lockfile is present. It checks the complete file list and unchanged payload bytes, then publishes with `GITHUB_TOKEN` and `packages: write`. An existing version succeeds only when its registry integrity matches the prepared archive. This path does not change npmjs.org publication, its dist-tags or Trusted Publishing, or the MCP Registry descriptor.

After the first publication, open the `@henryh/outask` package settings in GitHub. Confirm that its linked repository is `henryh/outask` and that Actions access for this repository permits subsequent uploads. Set package visibility to **Public** under the package's own settings if GitHub offers that control. Keep the repository's visibility unchanged. GitHub's npm registry still requires authentication for npm CLI downloads of public packages.

## MCP Registry publication

Run `node scripts/mcp-registry.mjs check` from the checkout to check the [server descriptor](../app/mcp/server.json) against the npm manifest. Use the exact npm version in both descriptor fields, including the patch component when the GitHub tag omits it.

The owner-merged `Release` workflow in `henryh/outask` requires native download acceptance of the exact public npm version and verifies its `mcpName`. It runs the official `mcp-publisher` validation before publishing through GitHub OIDC. Reruns accept an active entry with the approved npm package and launch settings. A conflicting or inactive entry fails the workflow. Run `node scripts/mcp-registry.mjs verify` from the approved release checkout to check the published identity, exact version and launch settings.

## Verify a download

Download your platform's archive and `SHA256SUMS` from the same release into one directory. Before extracting, open that directory in a terminal and run the matching command below (these examples use v1.5.1). A matching file reports `OK`; altered bytes or a missing checksum fail. SHA-256 checksums verify file integrity; they are not a signature of origin.

Linux:

```sh
sha256sum --ignore-missing --strict -c SHA256SUMS
```

macOS:

```sh
shasum -a 256 --ignore-missing --strict -c SHA256SUMS
```

Windows PowerShell:

```powershell
$archive = 'Outask-1.5.1-windows-x64.tar.gz'
$entries = @(Get-Content .\SHA256SUMS -ErrorAction Stop | Where-Object { $_ -cmatch ('^[0-9a-f]{64}  ' + [regex]::Escape($archive) + '$') })
if ($entries.Count -ne 1) { throw 'Missing or duplicate checksum entry' }
$actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $archive -ErrorAction Stop).Hash.ToLowerInvariant()
if ($actual -cne $entries[0].Substring(0, 64)) { throw 'Checksum mismatch' }
Write-Output "Checksum OK: $archive"
```

## Release recovery

Recovery is selected by a corrective draft PR titled `Publish approved release #<merged-release-PR> from run #<Release-run-ID>`. It recovers the approved version.

The recovery gate validates the repository owner, original owner-merged PR, matching Release run/revision, approved notes, six merged-main checks and three native archive builds. The corrective PR must pass its six regular CI jobs. Recovery checks out the approved merge, verifies its existing tag and uses corrected publisher code with the retained archives. Approved notes must use the current release-description format; all releases require `SHA256SUMS`. Expired artifacts or mismatched digests/notes stop recovery.

Recovery requires the retained native-build artifacts and their accepted bytes.
For a stable release that includes the bootstrap, retain the accepted
`release-bootstrap` artifact too. Inspect draft releases through the release-by-ID API.

The publisher generates `SHA256SUMS` from the three final accepted archives, in Linux/macOS/Windows order, with lowercase SHA-256, two spaces and the exact filename per line. All local archives are required for checksum generation, including partial `TARGETS` uploads. Publication requires all expected assets with matching GitHub digests. Download acceptance verifies the checksum file and selected archive before installation. Recovery validates assets against the approved release's contract. Follow the [platform verification commands](#verify-a-download) before installing a manual download. Checksums verify file integrity.

The existing tag must be annotated at the approved merge. Title/notes must match;
no unexpected assets are allowed. Selected existing assets must match verified
local size/SHA256/state. Upload only missing assets without `--clobber`. Publication
or read-only success requires all required matching local/remote archives, including
when `TARGETS` selects fewer. An identical published release is a read-only success;
never rewrite/delete mismatched published contents.
