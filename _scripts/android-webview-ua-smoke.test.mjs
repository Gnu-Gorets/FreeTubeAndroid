import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const activity = await readFile(new URL('../android/app/src/main/java/io/freetubeapp/freetubeandroid/MainActivity.kt', import.meta.url), 'utf8')
const smokeTest = await readFile(new URL('./android-smoke-test.sh', import.meta.url), 'utf8')

test('WebView User-Agent smoke action checks desktop UA and runs from smoke script', () => {
  assert.match(activity, /action != "webview_ua"/)
  assert.match(activity, /navigator\.userAgent/)
  assert.match(activity, /Mozilla\/5\.0 \(X11; Linux x86_64\)/)
  assert.ok(activity.includes(String.raw`/\b(?:Android|Mobile)\b/i`))
  assert.match(activity, /SMOKE_WEBVIEW_UA_TEST:/)
  assert.match(smokeTest, /run_web_smoke_action webview_ua/)
  assert.match(smokeTest, /webview-ua\) run_test webview-ua webview_ua/)
  assert.match(smokeTest, /run_test webview-ua webview_ua/)
})
