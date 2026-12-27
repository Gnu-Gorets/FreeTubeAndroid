import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { load } from 'js-yaml'

const workflow = load(await readFile(new URL('../.github/workflows/android-smoke-comment.yml', import.meta.url), 'utf8'))
const smokeWorkflow = load(await readFile(new URL('../.github/workflows/android-smoke.yml', import.meta.url), 'utf8'))
const job = workflow.jobs.comment
const script = job.steps[0].with.script
const headSha = 'b4ab71daf118e11eeedb69d4269fc35c5088b52a'
const pr = {
  number: 89,
  base: { repo: { id: 1 }, ref: 'beta/0.26.1' },
  head: { repo: { id: 2 }, ref: 'feature', sha: headSha }
}
const currentArtifact = { id: 42, name: 'android-smoke-2', expired: false }
const oldArtifact = { id: 1, name: 'android-smoke-1', expired: false }

async function runComment({ prs, artifacts = [oldArtifact, currentArtifact], linked = [{ number: 89 }], baseRef = pr.base.ref } = {}) {
  const comments = []
  prs ??= [{ ...pr, base: { ...pr.base, ref: baseRef } }]
  const repo = { owner: 'Gnu-Gorets', repo: 'FreeTubeAndroid' }
  const context = {
    repo,
    serverUrl: 'https://github.com',
    payload: {
      repository: { id: 1 },
      workflow_run: {
        id: 10,
        run_attempt: 2,
        conclusion: 'failure',
        head_repository: { id: 2, owner: { login: 'contributor' } },
        head_branch: 'feature',
        head_sha: headSha,
        pull_requests: linked
      }
    }
  }
  const github = {
    paginate: (method, params) => method(params),
    rest: {
      pulls: {
        list(params) {
          assert.deepEqual({ ...params }, { ...repo, state: 'open', head: 'contributor:feature' })
          return prs
        }
      },
      actions: {
        listWorkflowRunArtifacts(params) {
          assert.deepEqual({ ...params }, { ...repo, run_id: 10, name: 'android-smoke-2' })
          return artifacts
        }
      },
      issues: { createComment: params => comments.push(params) }
    }
  }
  await runInNewContext(`(async () => { ${script} })()`, { context, github })
  return comments
}

test('reporter runs only for pull requests from Android Smoke', () => {
  assert.deepEqual(smokeWorkflow.on.pull_request.branches, ['development', 'beta/0.26.1'])
  assert.deepEqual(smokeWorkflow.on.push.branches, ['development', 'beta/0.26.1'])
  assert.deepEqual(workflow.on.workflow_run, { workflows: ['Android Smoke'], types: ['completed'] })
  assert.equal(job.if, "github.event.workflow_run.event == 'pull_request' && github.event.workflow_run.path == '.github/workflows/android-smoke.yml'")
  assert.deepEqual(job.permissions, { actions: 'read', 'pull-requests': 'write' })
})

test('reports current artifact for development and beta PRs, including fork with no linked PR metadata', async () => {
  for (const baseRef of ['development', 'beta/0.26.1']) {
    for (const linked of [[{ number: 89 }], []]) {
      const comments = await runComment({ baseRef, linked })
      assert.equal(comments.length, 1)
      assert.equal(comments[0].issue_number, 89)
      assert.match(comments[0].body, /\/actions\/runs\/10\/artifacts\/42\)/)
      assert.match(comments[0].body, /attempt 2 \(failure\)/)
    }
  }
})

test('does not comment on unsupported base branch', async () => {
  assert.deepEqual(await runComment({ baseRef: 'beta/0.26.0' }), [])
})

for (const [reason, fixture] of [
  ['stale head', { prs: [{ ...pr, head: { ...pr.head, sha: 'new-head' } }] }],
  ['wrong fork', { prs: [{ ...pr, head: { ...pr.head, repo: { id: 3 } } }], linked: [] }],
  ['ambiguous PR', { prs: [pr, { ...pr, number: 90 }], linked: [] }],
  ['different linked PR', { linked: [{ number: 90 }] }],
  ['artifact from previous attempt', { artifacts: [oldArtifact] }],
  ['expired artifact', { artifacts: [{ ...currentArtifact, expired: true }] }],
  ['no artifact', { artifacts: [] }]
]) {
  test(`does not comment with ${reason}`, async () => {
    assert.deepEqual(await runComment(fixture), [])
  })
}
