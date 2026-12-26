import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const activity = await readFile(new URL('../android/app/src/main/java/io/freetubeapp/freetubeandroid/MainActivity.kt', import.meta.url), 'utf8')
const smoke = await readFile(new URL('./android-smoke-test.sh', import.meta.url), 'utf8')
const visibility = activity.match(/const val RELOAD_SMOKE_HISTORY_VISIBLE = """([\s\S]*?)"""/)?.[1]
const predicate = activity.match(/waitForReloadSmoke\(attempt, ReloadSmokePhase\.RENDERING, "([^"]+)"\)/)?.[1]
const uaPredicate = activity.match(/private fun runWebViewUaSmokeAction[\s\S]*?webView\.evaluateJavascript\("""([\s\S]*?)"""\)/)?.[1]
const runner = smoke.match(/^run_web_smoke_action\(\) \{[\s\S]*?^}/m)?.[0]
assert.ok(visibility && predicate && uaPredicate && runner)

const script = predicate.replace('$RELOAD_SMOKE_HISTORY_VISIBLE', visibility)
const page = 'file:///android_asset/index.html#/history'
const inViewport = { width: 180, height: 30, left: 10, top: 80, right: 190, bottom: 110 }

function rendered({ old = false, blank = false, fading = false, hidden = false, bounds = inViewport, url = page } = {}) {
  const heading = {
    textContent: 'History',
    closest: () => fading ? {} : null,
    getBoundingClientRect: () => bounds
  }
  return runInNewContext(script, {
    document: {
      querySelector(selector) {
        assert.equal(selector, '[role="main"] [data-test="history-heading"]')
        return blank ? null : heading
      }
    },
    window: { __ftReloadSmokeBefore: old },
    location: { href: url },
    innerWidth: 360,
    innerHeight: 760,
    getComputedStyle: () => ({ visibility: hidden ? 'hidden' : 'visible' })
  })
}

test('accepts only visible History content from new bundled document', () => {
  assert.equal(rendered(), true)
  assert.equal(rendered({ old: true }), false)
  assert.equal(rendered({ blank: true }), false)
  assert.equal(rendered({ fading: true }), false)
  assert.equal(rendered({ hidden: true }), false)
  assert.equal(rendered({ bounds: { ...inViewport, width: 0 } }), false)
  assert.equal(rendered({ bounds: { ...inViewport, top: 900, bottom: 930 } }), false)
  assert.equal(rendered({ url: 'file:///android_asset/index.html#/settings' }), false)
})

test('WebView smoke requires desktop Linux UA without Android or Mobile tokens', () => {
  const platform = 'Mozilla/5.0 (X11; Linux x86_64)'
  const engine = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0'
  const checks = [
    [`${platform} ${engine} Safari/537.36`, true],
    [`Mozilla/5.0 (Linux; Android 14; SM-G973F Build/UP1A; wv) ${engine} Mobile Safari/537.36`, false],
    [`${platform} ${engine} Mobile Safari/537.36`, false],
    [`${platform} ${engine} Android Safari/537.36`, false]
  ]
  for (const [userAgent, expected] of checks) {
    assert.equal(runInNewContext(uaPredicate, { navigator: { userAgent } }), expected, userAgent)
  }
})

const mockAdb = `
ACTIVITY=FreeTube/.MainActivity
TIMEOUT=1
adb_shell() {
  [[ $1 == am && $2 == start && $3 == --user && $4 == 0 ]] || return 1
  while (( $# >= 3 )); do
    if [[ $1 == --es && $2 == smoke_request_id ]]; then
      captured=$3
      return
    fi
    shift
  done
  return 1
}
adb_cmd() {
  [[ $* == 'logcat -d -v brief' && $captured =~ ^[0-9]+-[0-9]+-[0-9]+$ ]] || return 1
  printf 'I/FreeTubeSmoke: SMOKE_%s_TEST:0-0-0:PASS\\n' "\${MOCK_ACTION^^}"
  if [[ $MOCK_RESULT != stale ]]; then
    printf 'I/FreeTubeSmoke: SMOKE_%s_TEST:%s:%s\\n' "\${MOCK_ACTION^^}" "$captured" "$MOCK_RESULT"
  fi
}
sleep() { :; }
`

for (const [action, failure] of [['reload', 'history-not-rendered'], ['webview_ua', 'expected-desktop-user-agent']]) {
  test(`requires exact PASS from current ${action} request`, () => {
    for (const [outcome, status, message] of [
      ['PASS', 0, ':PASS'],
      [`FAIL:${failure}`, 1, `:FAIL:${failure}`],
      ['PASS-pending', 1, ':PASS-pending'],
      ['stale', 1, ':TIMEOUT']
    ]) {
      const result = spawnSync('bash', ['-c', `${mockAdb}\n${runner}\nrun_web_smoke_action "$MOCK_ACTION"`], {
        env: { ...process.env, MOCK_ACTION: action, MOCK_RESULT: outcome },
        encoding: 'utf8',
        timeout: 5000
      })
      assert.ifError(result.error)
      assert.equal(result.status, status, result.stdout || result.stderr)
      assert.ok(result.stdout.trimEnd().endsWith(message), result.stdout)
      assert.doesNotMatch(result.stdout, /_TEST:0-0-0:/)
    }
  })
}
