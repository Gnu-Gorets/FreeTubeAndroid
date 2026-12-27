import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { load } from 'js-yaml'

const workflow = name => load(readFileSync(`.github/workflows/${name}.yml`, 'utf8'))
const sync = workflow('sync-master')
const job = sync.jobs.rebase
const upstreamUrl = 'https://github.com/FreeTubeApp/FreeTube.git'

test('master CI uses read-only smoke and default-branch sync', () => {
  const smoke = workflow('android-smoke')
  assert.deepEqual(smoke.permissions, { contents: 'read' })
  for (const event of ['pull_request', 'push']) {
    assert.deepEqual(smoke.on[event].branches, ['development', 'master'])
  }
  assert.ok(Object.hasOwn(sync.on, 'workflow_dispatch'))
  assert.equal(sync.on.schedule.length, 1)
  assert.match(job.if, /github\.ref == 'refs\/heads\/development'/)
  assert.equal(job.steps[0].with.ref, 'refs/heads/master')
  assert.equal(sync.concurrency['cancel-in-progress'], false)
})

for (const scenario of ['not deployed', 'up to date', 'rebase', 'conflict', 'concurrent push']) {
  test(`master sync: ${scenario}`, t => {
    const dir = mkdtempSync(join(tmpdir(), 'freetube-sync-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const upstream = join(dir, 'upstream')
    const fork = join(dir, 'fork')
    const runner = join(dir, 'runner')
    const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    const commitFile = (cwd, file, text) => {
      writeFileSync(join(cwd, file), text)
      git(cwd, 'add', file)
      git(cwd, 'commit', '-m', file)
      return git(cwd, 'rev-parse', 'HEAD')
    }

    git(dir, 'init', '-b', 'master', upstream)
    const base = commitFile(upstream, 'shared.txt', 'base\n')
    git(dir, 'clone', upstream, fork)
    if (scenario !== 'not deployed') {
      mkdirSync(join(fork, '.github/workflows'), { recursive: true })
      for (const name of ['android-smoke', 'android-beta-release']) {
        commitFile(fork, `.github/workflows/${name}.yml`, 'name: Test\n')
      }
    }
    if (scenario === 'conflict') commitFile(fork, 'shared.txt', 'fork\n')
    const original = git(fork, 'rev-parse', 'HEAD')
    git(dir, 'clone', fork, runner)
    git(runner, 'switch', '--detach')
    git(fork, 'switch', '-c', 'other')
    const newUpstream = scenario === 'up to date' ? base : commitFile(upstream, 'shared.txt', 'upstream\n')

    let expected = original
    if (scenario === 'concurrent push') {
      expected = commitFile(fork, 'parallel.txt', 'parallel\n')
      writeFileSync(join(runner, '.git/hooks/post-rewrite'), '#!/bin/sh\ngit -C "$TEST_FORK" update-ref refs/heads/master refs/heads/other\n', { mode: 0o755 })
    }
    const script = job.steps[1].run.replace(upstreamUrl, '"$TEST_UPSTREAM"')
    assert.notEqual(script, job.steps[1].run)
    const result = spawnSync('bash', ['-c', script], {
      cwd: runner,
      env: { ...process.env, TEST_FORK: fork, TEST_UPSTREAM: upstream },
      encoding: 'utf8'
    })
    const tip = git(fork, 'rev-parse', 'master')
    if (scenario === 'rebase') {
      assert.equal(result.status, 0, result.stderr)
      assert.notEqual(tip, original)
      assert.equal(git(fork, 'merge-base', tip, newUpstream), newUpstream)
      assert.equal(git(fork, 'show', `${tip}:.github/workflows/android-smoke.yml`), 'name: Test')
    } else {
      assert.equal(result.status === 0, scenario === 'up to date' || scenario === 'not deployed', result.stderr)
      assert.equal(tip, expected)
      if (scenario === 'concurrent push') assert.match(result.stderr, /stale info/)
    }
  })
}
