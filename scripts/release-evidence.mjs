import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { run, targets } from './release-config.mjs';

const sha = /^[0-9a-f]{40}$/;
const numericId = /^[1-9][0-9]*$/;

function api(path) {
  return JSON.parse(run('gh', ['api', path], { stdio: ['ignore', 'pipe', 'pipe'] }).stdout);
}

export function approvedEvent(event, actor, triggeringActor, ref, read = api) {
  const repository = event.repository;
  const manual = Boolean(event.inputs);
  if (!manual && !event.pull_request?.merged) return;
  if (manual) {
    const owner = repository.owner.login.toLowerCase();
    if (repository.owner.type !== 'User' || [actor, triggeringActor].some(login => login?.toLowerCase() !== owner)
      || ref !== 'refs/heads/main' || !numericId.test(event.inputs.pr) || !numericId.test(event.inputs.run)) {
      throw new Error('Release retry requires the repository owner, main, a merged PR and its successful PR CI run ID');
    }
  }
  const pull_request = manual ? read(`repos/${repository.full_name}/pulls/${event.inputs.pr}`) : event.pull_request;
  if (!manual && !pull_request.head.ref.startsWith('release-') && !pull_request.title.startsWith('Outask v')) return;
  if (!pull_request.merged || pull_request.base.ref !== 'main' || !sha.test(pull_request.merge_commit_sha)) {
    throw new Error('Release requires a merged PR targeting main');
  }
  const { number, title, merged, merged_by, merge_commit_sha, base, head } = pull_request;
  return {
    repository: { full_name: repository.full_name, owner: repository.owner },
    pull_request: {
      number, title, merged, merged_by: { login: merged_by?.login }, merge_commit_sha,
      base: { ref: base.ref },
      head: { ref: head.ref, sha: head.sha, repo: { full_name: head.repo?.full_name } },
    },
  };
}

export function artifactEvidence(event, explicitRun, read = api) {
  const { repository, pull_request: pr } = event;
  const repo = `repos/${repository.full_name}`;
  if (!sha.test(pr.head.sha) || !numericId.test(pr.number)) return;
  const expected = [...targets.map(target => `release-${target}`), 'npm-package'];
  if (!pr.title.includes('-')) expected.push('release-bootstrap');
  const query = `${repo}/actions/workflows/pr-ci.yml/runs?event=pull_request&status=success&head_sha=${pr.head.sha}&per_page=10`;
  const runs = explicitRun ? [read(`${repo}/actions/runs/${explicitRun}`)] : read(query).workflow_runs;
  if (!runs.length) return;
  const mergedTree = read(`${repo}/git/commits/${pr.merge_commit_sha}`).tree.sha;
  for (const candidate of runs) {
    if (candidate.event !== 'pull_request' || candidate.conclusion !== 'success'
      || candidate.path !== '.github/workflows/pr-ci.yml' || candidate.head_sha !== pr.head.sha
      || candidate.repository?.full_name !== repository.full_name
      || candidate.head_repository?.full_name !== repository.full_name) continue;
    // The run's head SHA is the PR head, while the archive job checks out its synthetic merge.
    const workflow = candidate.referenced_workflows?.find(item =>
      item.ref === `refs/pull/${pr.number}/merge` && item.path === `${repository.full_name}/.github/workflows/release-archives.yml@${item.sha}`);
    if (!workflow || !sha.test(workflow.sha)
      || read(`${repo}/git/commits/${workflow.sha}`).tree.sha !== mergedTree) continue;
    const { artifacts } = read(`${repo}/actions/runs/${candidate.id}/artifacts?per_page=100`);
    const byName = name => artifacts.filter(file => file.name === name && !file.expired
      && numericId.test(file.id) && /^sha256:[0-9a-f]{64}$/.test(file.digest)
      && file.workflow_run?.id === candidate.id && file.workflow_run.head_sha === pr.head.sha);
    const matches = expected.map(byName);
    if (matches.some(files => files.length !== 1)) continue;
    const ids = matches.map(([file]) => file.id);
    return { run: candidate.id, archives: ids.filter((id, index) => expected[index] !== 'npm-package').join(','), npm: ids[targets.length] };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const approved = approvedEvent(event, process.env.GITHUB_ACTOR, process.env.GITHUB_TRIGGERING_ACTOR, process.env.GITHUB_REF);
  if (approved) {
    let evidence;
    try {
      evidence = artifactEvidence(approved, event.inputs?.run);
    } catch (error) {
      if (event.inputs) throw error;
      console.warn('PR artifact evidence could not be read. Running fresh checks and builds.');
    }
    if (event.inputs && !evidence) throw new Error('The requested run does not prove acceptance of the approved merge and its artifacts');
    appendFileSync(process.env.GITHUB_OUTPUT, [
      `ref=${approved.pull_request.merge_commit_sha}`,
      `event=${JSON.stringify(approved)}`,
      `run=${evidence?.run ?? ''}`,
      `archives=${evidence?.archives ?? ''}`,
      `npm=${evidence?.npm ?? ''}`,
    ].join('\n') + '\n');
    if (evidence) console.log(`Reusing release artifacts from successful PR CI run ${evidence.run}`);
  }
}
