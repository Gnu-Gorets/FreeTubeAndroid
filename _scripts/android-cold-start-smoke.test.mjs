import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const smoke = await readFile(new URL('./android-smoke-test.sh', import.meta.url), 'utf8')
const screenshot = smoke.match(/^screenshot\(\) \{.*\}$/m)?.[0]
const smokeFunctions = ['cold_start', 'downloads_toggle', 'no_native_crash', 'no_runtime_errors'].map(name => {
  const fn = smoke.match(new RegExp(`^${name}\\(\\) \\{[\\s\\S]*?^}`, 'm'))?.[0]
  assert.ok(fn, name)
  return fn
}).join('\n')
assert.ok(screenshot)

const stubs = `
PACKAGE=io.freetubeapp.freetubeandroid
clean_logs() { :; }
adb_shell() { :; }
start_app() { :; }
run_web_smoke_action() { return "$ACTION_STATUS"; }
LOG_FILE="$ARTIFACT_DIR/logcat.txt"
collect_logs() { printf '%s\\n' "$LOG_TEXT" > "$LOG_FILE"; }
adb_cmd() {
  [[ $* == 'exec-out screencap -p' ]] || return 1
  case "$CAPTURE" in
    good) printf 'screenshot data' ;;
    empty) return 0 ;;
    partial) printf 'partial data'; return 23 ;;
  esac
}
`

function runSmoke(t, action, variables = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'android-cold-start-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const result = spawnSync('bash', ['-c', `${stubs}\n${screenshot}\n${smokeFunctions}\n${action}`], {
    env: { ...process.env, ARTIFACT_DIR: dir, CAPTURE: 'good', ACTION_STATUS: '0', LOG_TEXT: '', ...variables },
    encoding: 'utf8',
    timeout: 5000
  })
  assert.ifError(result.error)
  return { dir, result }
}

for (const [capture, status, contents] of [
  ['good', 0, 'screenshot data'],
  ['empty', 1, ''],
  ['partial', 1, 'partial data']
]) {
  test(`cold-start checks screenshot capture: ${capture}`, t => {
    const { dir, result } = runSmoke(t, 'cold_start', { CAPTURE: capture })
    assert.equal(result.status, status, result.stderr)
    assert.equal(readFileSync(join(dir, 'cold-start.png'), 'utf8'), contents)
    if (status !== 0) assert.match(result.stderr, /Could not capture nonempty screenshot/)
  })
}

const failedFetch = 'D/FreeTubeWebView( 5095): TypeError: Failed to fetch (file:///android_asset/web.js:2)'
for (const action of ['cold_start', 'downloads_toggle']) {
  test(`${action} tolerates failed startup fetches but rejects native crashes`, t => {
    const { dir, result } = runSmoke(t, action, { LOG_TEXT: failedFetch })
    assert.equal(result.status, 0, result.stderr)
    assert.match(readFileSync(join(dir, 'logcat.txt'), 'utf8'), /Failed to fetch/)
    const crash = runSmoke(t, action, { LOG_TEXT: 'E/AndroidRuntime: FATAL EXCEPTION: main' })
    assert.equal(crash.result.status, 1)
  })
}

test('downloads-toggle still requires successful WebView action', t => {
  const { result } = runSmoke(t, 'downloads_toggle', { ACTION_STATUS: '1' })
  assert.equal(result.status, 1)
})

test('network smoke predicate still rejects fetch failures', t => {
  const { result } = runSmoke(t, 'no_runtime_errors', { LOG_TEXT: failedFetch })
  assert.equal(result.status, 1)
})
