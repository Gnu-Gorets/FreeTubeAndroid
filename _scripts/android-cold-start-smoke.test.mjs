import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const smoke = await readFile(new URL('./android-smoke-test.sh', import.meta.url), 'utf8')
const screenshot = smoke.match(/^screenshot\(\) \{.*\}$/m)?.[0]
const coldStart = smoke.match(/^cold_start\(\) \{[\s\S]*?^}/m)?.[0]
assert.ok(screenshot && coldStart)

const stubs = `
PACKAGE=io.freetubeapp.freetubeandroid
clean_logs() { :; }
adb_shell() { :; }
start_app() { :; }
no_runtime_errors() { echo 'checked runtime logs'; }
adb_cmd() {
  [[ $* == 'exec-out screencap -p' ]] || return 1
  case "$CAPTURE" in
    good) printf 'screenshot data' ;;
    empty) return 0 ;;
    partial) printf 'partial data'; return 23 ;;
  esac
}
`

for (const [capture, status, contents] of [
  ['good', 0, 'screenshot data'],
  ['empty', 1, ''],
  ['partial', 1, 'partial data']
]) {
  test(`cold-start checks screenshot capture: ${capture}`, t => {
    const dir = mkdtempSync(join(tmpdir(), 'android-cold-start-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const result = spawnSync('bash', ['-c', `${stubs}\n${screenshot}\n${coldStart}\ncold_start`], {
      env: { ...process.env, ARTIFACT_DIR: dir, CAPTURE: capture },
      encoding: 'utf8',
      timeout: 5000
    })
    assert.ifError(result.error)
    assert.equal(result.status, status, result.stderr)
    assert.equal(readFileSync(join(dir, 'cold-start.png'), 'utf8'), contents)
    if (status === 0) assert.match(result.stdout, /checked runtime logs/)
    else assert.match(result.stderr, /Could not capture nonempty screenshot/)
  })
}
