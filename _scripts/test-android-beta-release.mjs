import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { load } from 'js-yaml'

const workflow = load(readFileSync('.github/workflows/android-beta-release.yml', 'utf8'))
assert.deepEqual(workflow.on, { release: { types: ['published'] } })
assert.equal(workflow.concurrency, undefined)
assert.equal(workflow.jobs['beta-release'].concurrency, undefined)
const job = workflow.jobs['beta-release']
assert.equal(job.env.GH_REPO, '$' + '{{ github.repository }}')
assert.match(job.if, /github\.event\.release\.prerelease/)
assert.doesNotMatch(job.if, /tag_name|startsWith/)
assert.doesNotMatch(JSON.stringify(workflow), /gh release (create|edit)|git (tag|push)|--notes/)
const step = name => job.steps.find(item => item.name === name)
assert.equal(step('Checkout').with.ref, '$' + '{{ github.sha }}')
assert.equal(step('Read beta version').env.RELEASE_TAG, '$' + '{{ github.event.release.tag_name }}')
assert.equal(step('Checkout').with['fetch-depth'], 0)
assert.equal(step('Checkout').with['persist-credentials'], false)
assert.equal(step('Remove beta signing files').if, 'always()')
assert.equal(step('Build signed beta release APK').env.ANDROID_VERSION_NAME, '$' + '{{ github.event.release.tag_name }}')
assert.match(step('Build signed beta release APK').run, /docker compose run/)
assert.match(step('Build signed beta release APK').run, /-PandroidApplicationId=io\.freetubeapp\.freetubeandroid\s/)
assert.match(step('Build signed beta release APK').run, /apksigner" verify/)
assert.doesNotMatch(JSON.stringify(workflow), /ANDROID_NIGHTLY|android-nightly|#freetube/)

const directory = mkdtempSync(join(tmpdir(), 'freetube-beta-test-'))
const env = {
  ...process.env,
  GITHUB_OUTPUT: join(directory, 'output'),
  GITHUB_RUN_NUMBER: '1',
  GITHUB_RUN_ID: '123',
  GH_REPO: 'Gnu-Gorets/FreeTubeAndroid',
}
function run(command, args = [], overrides = {}) {
  return spawnSync(command, args, { cwd: directory, env: { ...env, ...overrides }, encoding: 'utf8' })
}
function success(result) {
  assert.equal(result.status, 0, result.stderr)
  return result.stdout.trim()
}
function version(tag, number = '3') {
  writeFileSync(env.GITHUB_OUTPUT, '')
  return run('bash', ['-c', step('Read beta version').run], { GITHUB_RUN_NUMBER: number, RELEASE_TAG: tag })
}
try {
  success(run('git', ['init', '--quiet']))
  success(run('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-m', 'test']))
  env.GITHUB_SHA = success(run('git', ['rev-parse', 'HEAD']))
  success(run('git', ['tag', '0.26.0.1']))
  success(run('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'tag', '-a', '0.26.1.1', '-m', 'beta']))
  success(run('git', ['tag', '0.27.0.11']))
  assert.notEqual(version('0.26.1.1').status, 0)
  success(run('git', ['update-ref', 'refs/remotes/origin/master', env.GITHUB_SHA]))
  const longTag = 'x'.repeat(140)
  for (const tag of ['v1.2.3-beta.4', 'android/preview+demo', '-preview', longTag]) {
    success(run('git', ['update-ref', `refs/tags/${tag}`, 'HEAD']))
  }
  for (const [tag, stem] of [
    ['0.26.1.1', '0.26.1.1'],
    ['0.27.0.11', '0.27.0.11'],
    ['v1.2.3-beta.4', 'v1.2.3-beta.4'],
    ['android/preview+demo', 'android-preview-demo'],
    ['-preview', '-preview'],
    [longTag, 'x'.repeat(120)]
  ]) {
    success(version(tag))
    assert.equal(readFileSync(env.GITHUB_OUTPUT, 'utf8'), `apk_name=freetube-${stem}-beta-release.apk\n`)
  }
  for (const number of ['0', '-1', '01', '1.2', '2100000001', '99999999999999999999']) {
    assert.notEqual(version('0.26.1.1', number).status, 0)
  }
  for (const tag of ['', 'missing', 'preview\nunsafe']) {
    assert.notEqual(version(tag).status, 0)
  }
  success(run('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-m', 'next']))
  assert.notEqual(version('0.26.1.1').status, 0)
  success(run('git', ['tag', 'new-preview']))
  success(run('git', ['update-ref', 'refs/remotes/origin/master', 'HEAD']))
  assert.notEqual(version('new-preview').status, 0)
  env.GITHUB_SHA = success(run('git', ['rev-parse', 'HEAD']))
  success(version('new-preview'))
  success(run('git', ['update-ref', 'refs/remotes/origin/master', 'HEAD^']))
  assert.notEqual(version('new-preview').status, 0)

  mkdirSync(join(directory, 'android/app'), { recursive: true })
  const signingEnv = {
    ANDROID_BETA_RELEASE_KEYSTORE_BASE64: Buffer.from('synthetic keystore').toString('base64'),
    ANDROID_BETA_RELEASE_KEYSTORE_PASSWORD: ' spaces\\colon:equals=\n\r\t"é😀',
    ANDROID_BETA_RELEASE_KEY_ALIAS: 'beta alias',
    ANDROID_BETA_RELEASE_KEY_PASSWORD: 'key\\password',
  }
  for (const [key, expression] of Object.entries(step('Prepare beta signing files').env)) {
    assert.equal(expression, `\${{ secrets.${key} }}`)
    assert.notEqual(run('bash', ['-c', step('Prepare beta signing files').run], { ...signingEnv, [key]: '' }).status, 0)
  }
  success(run('bash', ['-c', step('Prepare beta signing files').run], signingEnv))
  assert.equal(readFileSync(join(directory, 'android/app/beta-release.keystore'), 'utf8'), 'synthetic keystore')
  const properties = readFileSync(join(directory, 'android/keystore.properties'), 'utf8').trim().split('\n')
  assert.equal(properties[0], 'storeFile=beta-release.keystore')
  for (const [index, name] of ['KEYSTORE_PASSWORD', 'KEY_ALIAS', 'KEY_PASSWORD'].entries()) {
    const escaped = properties[index + 1].split('=')[1]
    assert.equal(JSON.parse(`"${escaped}"`), signingEnv[`ANDROID_BETA_RELEASE_${name}`])
  }
  assert.equal(statSync(join(directory, 'android/keystore.properties')).mode & 0o777, 0o600)

  const bin = join(directory, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'gh'), '#!/bin/bash\nprintf "%s\\n" "$*" >> "$GH_LOG"\nexit "$UPLOAD_STATUS"\n')
  chmodSync(join(bin, 'gh'), 0o700)
  mkdirSync(join(directory, 'android/app/build/outputs/apk/release'), { recursive: true })
  writeFileSync(join(directory, 'android/app/build/outputs/apk/release/app-release.apk'), 'signed fixture')
  for (const status of ['1', '0']) {
    const log = join(directory, 'gh-log')
    writeFileSync(log, '')
    const result = run('bash', ['-c', step('Upload beta APK').run], {
      PATH: `${bin}:${env.PATH}`,
      GH_LOG: log,
      UPLOAD_STATUS: status,
      RELEASE_TAG: 'android/preview+demo',
      APK_NAME: 'freetube-0.26.0.1-beta-release.apk',
    })
    assert.equal(result.status, Number(status), result.stderr)
    assert.equal(readFileSync(join(directory, 'freetube-0.26.0.1-beta-release.apk'), 'utf8'), 'signed fixture')
    const calls = readFileSync(log, 'utf8')
    assert.equal(calls, 'release upload --clobber -- android/preview+demo freetube-0.26.0.1-beta-release.apk\n')
  }
  success(run('bash', ['-c', step('Remove beta signing files').run]))
  assert.equal(existsSync(join(directory, 'android/keystore.properties')), false)
  assert.equal(existsSync(join(directory, 'android/app/beta-release.keystore')), false)
} finally {
  rmSync(directory, { recursive: true, force: true })
}
console.log('Android beta release: PASS')
