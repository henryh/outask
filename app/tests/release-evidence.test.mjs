import assert from 'node:assert/strict';
import test from 'node:test';
import { approvedEvent, artifactEvidence } from '../../scripts/release-evidence.mjs';

const full_name = 'owner/outask';
const repository = { full_name, owner: { type: 'User', login: 'owner' } };
const head = 'a'.repeat(40);
const merge = 'b'.repeat(40);
const tested = 'c'.repeat(40);
const tree = 'd'.repeat(40);
const pull_request = {
  number: 31, title: 'Outask v1.11.2', merged: true, merged_by: { login: 'owner' },
  merge_commit_sha: merge, base: { ref: 'main' }, head: { ref: 'task-18', sha: head, repo: { full_name } },
};

function fixture() {
  const run = {
    id: 99, event: 'pull_request', path: '.github/workflows/pr-ci.yml', conclusion: 'success',
    repository, head_repository: repository, head_sha: head,
    referenced_workflows: [{
      ref: 'refs/pull/31/merge', path: `${full_name}/.github/workflows/release-archives.yml@${tested}`, sha: tested,
    }],
  };
  const names = ['release-linux-x64', 'release-macos-arm64', 'release-windows-x64', 'npm-package', 'release-bootstrap'];
  const artifacts = names.map((name, index) => ({
    name, id: index + 10, expired: false, digest: `sha256:${'a'.repeat(64)}`,
    workflow_run: { id: run.id, head_sha: head },
  }));
  const testedCommit = { tree: { sha: tree } };
  const paths = {
    '/actions/runs/99': run,
    '/actions/runs/99/artifacts?per_page=100': { artifacts },
    [`/git/commits/${merge}`]: { tree: { sha: tree } },
    [`/git/commits/${tested}`]: testedCommit,
    [`/actions/workflows/pr-ci.yml/runs?event=pull_request&status=success&head_sha=${head}&per_page=10`]: { workflow_runs: [run] },
  };
  const read = path => {
    const key = path.slice(`repos/${full_name}`.length);
    assert.ok(Object.hasOwn(paths, key), path);
    return paths[key];
  };
  return { run, artifacts, testedCommit, read };
}

test('reuses the exact immutable artifacts from a matching successful PR CI run', () => {
  const expected = { run: 99, archives: '10,11,12,14', npm: 13 };
  const { read } = fixture();
  for (const run of [undefined, '99']) {
    assert.deepEqual(artifactEvidence({ repository, pull_request }, run, read), expected);
  }
  assert.deepEqual(artifactEvidence({ repository, pull_request: { ...pull_request, title: 'Outask v1.11.2-rc.1' } }, '99', read),
    { run: 99, archives: '10,11,12', npm: 13 });
});

test('rejects a green run when its tree, workflow or artifacts do not match', () => {
  const changes = [
    f => { f.testedCommit.tree.sha = 'e'.repeat(40); },
    f => { f.run.referenced_workflows[0].ref = 'refs/pull/30/merge'; },
    f => { f.run.head_sha = tested; },
    f => { f.run.conclusion = 'cancelled'; },
    f => { f.artifacts[0].expired = true; },
    f => { f.artifacts[1].workflow_run.id = 98; },
    f => { f.artifacts.push({ ...f.artifacts[2], id: 15 }); },
  ];
  for (const change of changes) {
    const f = fixture();
    change(f);
    assert.equal(artifactEvidence({ repository, pull_request }, undefined, f.read), undefined);
  }
});

test('allows an owner retry on main for a merged release', () => {
  const manual = { repository, inputs: { pr: '31', run: '99' } };
  const read = path => {
    assert.equal(path, `repos/${full_name}/pulls/31`);
    return pull_request;
  };
  assert.deepEqual(approvedEvent(manual, 'owner', 'owner', 'refs/heads/main', read), { repository, pull_request });
  assert.throws(() => approvedEvent(manual, 'owner', 'other', 'refs/heads/main', read), /requires the repository owner/);
  assert.throws(() => approvedEvent(manual, 'owner', 'owner', 'refs/heads/topic', read), /requires the repository owner/);
  assert.throws(() => approvedEvent(manual, 'owner', 'owner', 'refs/heads/main', () => ({ ...pull_request, merged: false })), /requires a merged PR/);
  assert.equal(approvedEvent({ repository, pull_request: { ...pull_request, title: 'Update docs' } }), undefined);
});
