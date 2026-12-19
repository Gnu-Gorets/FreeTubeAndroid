import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import test from 'node:test'

const serial = '127.0.0.1:15555'
const cid = 'a'.repeat(64)
const buildCommand = 'docker compose run --rm android-build '
const apk = 'android/app/build/outputs/apk/debug/app-debug.apk'
const smoke = ['preflight', 'cold-start', 'settings-sort', 'reload', 'downloads-toggle']
  .map(check => `android-smoke-test.sh --serial ${serial} --apk ${apk} --test ${check}`)

const stub = `#!/usr/bin/env bash
set -eu
name=$(basename "$0")
printf '%s %s\\n' "$name" "$*" >> "$MOCK_LOG"
case "$name $*" in
  'stat -Lc %a:%u:%g:%t:%T /dev/kvm') echo '666:0:1:a:e8' ;;
  'docker context inspect --format {{.Endpoints.docker.Host}}') echo 'unix:///var/run/docker.sock' ;;
  'docker compose run --rm -d --service-ports --no-deps --name freetube-smoke-avd --label io.freetubeapp.freetubeandroid.smoke-run='*' android-emulator')
    [[ $MODE != collision ]] || exit 19
    shift 9
    printf 'label=%s\\n' "$1" > "$MOCK_LOG.owner"
    case "$MODE" in
      launch-fail) exit 25 ;;
      INT|TERM) kill -"$MODE" "$PPID" ;;
    esac
    ;;
  'docker container ls --all --no-trunc --quiet --filter label=io.freetubeapp.freetubeandroid.smoke-run='*)
    if [[ -f $MOCK_LOG.owner && $7 == "$(<"$MOCK_LOG.owner")" ]]; then echo '${cid}'; fi
    ;;
  'docker rm -f ${cid}') rm "$MOCK_LOG.owner" ;;
  'docker port ${cid} 5555/tcp') echo '${serial}' ;;
  'docker exec ${cid} head -c 16 /home/androidusr/device_status') echo READY ;;
  'docker inspect --format {{.State.Running}} ${cid}') echo true ;;
  '${buildCommand}bash -lc '*)
    mkdir -p "$(dirname '${apk}')"
    echo 'debug APK' > '${apk}'
    ;;
  'adb devices -l')
    echo 'List of devices attached'
    printf 'physical-device\\tdevice\\n'
    if [[ $MODE == busy ]]; then printf '${serial}\\tdevice\\n'; fi
    ;;
  'adb -s ${serial} get-state')
    if [[ ! -f $MOCK_LOG.connected ]]; then exit 1; fi
    echo device
    ;;
  'adb connect ${serial}') touch "$MOCK_LOG.connected" ;;
  'adb disconnect ${serial}')
    [[ $MODE != smoke-fail ]]
    ;;
  'adb -s ${serial} shell getprop sys.boot_completed') echo 1 ;;
  'adb -s ${serial} shell am get-current-user')
    if [[ $MODE == wrong-user ]]; then echo 10; else echo 0; fi
    ;;
  'adb -s ${serial} root')
    touch "$MOCK_LOG.rooted"
    if [[ $MODE == pass ]]; then
      rm "$MOCK_LOG.connected"
      exit 1
    fi
    ;;
  'adb -s ${serial} shell id -u') [[ -f $MOCK_LOG.rooted ]] && echo 0 ;;
  'sleep 2') ;;
  'android-smoke-test.sh --serial ${serial} --apk ${apk} --test '*)
    if [[ $MODE == smoke-fail && $6 == settings-sort ]]; then exit 23; fi
    ;;
  *) echo "Unexpected command: $name $*" >&2; exit 9 ;;
esac
`

function run(t, mode) {
  const dir = mkdtempSync(join(tmpdir(), 'android-emulator-smoke-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const scripts = join(dir, '_scripts')
  const bin = join(dir, 'bin')
  const log = join(dir, 'commands')
  mkdirSync(scripts)
  mkdirSync(bin)
  const wrapper = join(scripts, 'android-emulator-smoke.sh')
  copyFileSync(new URL('./android-emulator-smoke.sh', import.meta.url), wrapper)
  writeFileSync(join(bin, 'stub'), stub, { mode: 0o755 })
  for (const name of ['adb', 'docker', 'sleep', 'stat']) symlinkSync('stub', join(bin, name))
  symlinkSync(join(bin, 'stub'), join(scripts, 'android-smoke-test.sh'))
  const result = spawnSync('bash', [wrapper], {
    cwd: bin,
    env: { ...process.env, DOCKER_HOST: '', PATH: `${bin}${delimiter}${process.env.PATH}`, TMPDIR: dir, MOCK_LOG: log, MODE: mode },
    encoding: 'utf8',
    timeout: 5000
  })
  assert.ifError(result.error)
  const calls = readFileSync(log, 'utf8').trimEnd().split('\n')
  return { result, calls, checks: calls.filter(line => line.startsWith('android-smoke-test.sh ')) }
}

test('builds APK and runs checks in order on owned AVD', t => {
  const { result, calls, checks } = run(t, 'pass')
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(checks, smoke)
  const build = calls.findIndex(line => line.startsWith(buildCommand))
  assert.ok(build > calls.lastIndexOf(`adb connect ${serial}`))
  assert.ok(build < calls.indexOf(checks[0]))
  assert.equal(calls.filter(line => line === `adb connect ${serial}`).length, 2)
  assert.ok(calls.includes(`adb disconnect ${serial}`))
  assert.ok(calls.includes(`docker rm -f ${cid}`))
})

test('preserves first smoke failure and removes owned AVD even if ADB disconnect fails', t => {
  const { result, calls, checks } = run(t, 'smoke-fail')
  assert.equal(result.status, 23, result.stderr)
  assert.deepEqual(checks, smoke.slice(0, 3))
  assert.ok(calls.includes(`adb disconnect ${serial}`))
  assert.ok(calls.includes(`docker rm -f ${cid}`))
})

test('rejects wrong Android user before root, build, and smoke', t => {
  const { result, calls, checks } = run(t, 'wrong-user')
  assert.equal(result.status, 1, result.stderr)
  assert.deepEqual(checks, [])
  assert.ok(!calls.some(line => line.startsWith(buildCommand) || line === `adb -s ${serial} root`))
  assert.ok(calls.includes(`docker rm -f ${cid}`))
})

for (const [mode, status] of [['launch-fail', 25], ['INT', 130], ['TERM', 143]]) {
  test(`cleans up created AVD without Compose stdout: ${mode}`, t => {
    const { result, calls, checks } = run(t, mode)
    assert.equal(result.status, status, result.stderr)
    assert.deepEqual(checks, [])
    assert.ok(calls.includes(`docker rm -f ${cid}`))
    assert.ok(!calls.some(line => /^adb (connect|disconnect) /.test(line)))
  })
}

for (const mode of ['busy', 'collision']) {
  test(`does not clean up resources it does not own: ${mode}`, t => {
    const { result, calls, checks } = run(t, mode)
    assert.equal(result.status, mode === 'busy' ? 1 : 19, result.stderr)
    assert.deepEqual(checks, [])
    assert.ok(!calls.some(line => /^(docker rm|adb disconnect)/.test(line)))
  })
}
