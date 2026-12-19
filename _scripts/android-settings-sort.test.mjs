import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const activity = await readFile(new URL('../android/app/src/main/java/io/freetubeapp/freetubeandroid/MainActivity.kt', import.meta.url), 'utf8')
const script = activity.match(/private fun runSettingsSortTest\(\) \{\s*webView\.evaluateJavascript\(\s*"""([\s\S]*?)"""/)?.[1]
assert.ok(script)

const titles = {
  general: 'Z General',
  theme: 'Å Theme',
  player: 'Ä Player',
  'external-player': 'Ö External Player',
  subscription: 'I Subscription',
  distraction: 'B Distraction',
  'parental-control': 'D Parental Control',
  privacy: 'F Privacy',
  data: 'A Data',
  downloads: 'C Downloads',
  proxy: 'G Proxy',
  'sponsor-block': 'H SponsorBlock',
  password: 'E Password'
}
const defaultOrder = Object.keys(titles)
const swedishOrder = ['general', 'data', 'distraction', 'downloads', 'parental-control', 'password', 'privacy', 'proxy', 'sponsor-block', 'subscription', 'theme', 'player', 'external-player']

async function run({ desktop = false, initial = false, missing = false, wrongOrder = false } = {}) {
  const messages = []
  const changes = []
  let enabled = initial
  let pending
  let ticks = 0
  const inputs = [false, true].map(isDesktop => ({
    checked: initial,
    getClientRects: () => isDesktop === desktop ? [{}] : [],
    click() {
      assert.equal(isDesktop, desktop, 'click visible switch only')
      assert.equal(pending, undefined, 'wait for previous settings write')
      this.checked = !this.checked
      pending = this.checked
      changes.push(pending)
      ticks = 0
    }
  }))
  const order = () => enabled && !wrongOrder ? swedishOrder : defaultOrder
  const location = { hash: '#/subscriptions' }
  await runInNewContext(script, {
    window: { location },
    document: {
      documentElement: { lang: 'sv' },
      querySelectorAll(selector) {
        assert.equal(location.hash, '#/settings')
        if (selector === '.settingsMobileSort .switch-input, .switchRow .settingsToggle .switch-input') return missing ? [] : inputs
        assert.equal(selector, '.settingsMenu a[data-section]')
        return order().map(section => ({ dataset: { section }, textContent: ` ${titles[section]} ` }))
      }
    },
    console: { log: message => messages.push(message) },
    setTimeout(resolve) {
      if (pending !== undefined && ++ticks === 2) {
        enabled = pending
        pending = undefined
        for (const input of inputs) input.checked = enabled
      }
      resolve()
    }
  })
  assert.equal(enabled, initial, 'restore original preference')
  assert.equal(pending, undefined)
  for (const input of inputs) assert.equal(input.checked, initial)
  return { messages, changes }
}

test('sorts translated menu titles on mobile and desktop and restores original state', async () => {
  for (const desktop of [false, true]) {
    for (const initial of [false, true]) {
      const { messages, changes } = await run({ desktop, initial })
      assert.deepEqual(messages, ['SETTINGS_SORT_TEST:PASS'])
      assert.deepEqual(changes, initial ? [false, true] : [true, false])
    }
  }
})

test('reports missing control instead of timing out in runner', async () => {
  const { messages, changes } = await run({ missing: true })
  assert.deepEqual(messages, ['SETTINGS_SORT_TEST:FAIL:settings controls or menu not ready'])
  assert.deepEqual(changes, [])
})

test('rejects wrong sorted order and still restores preference', async () => {
  const { messages, changes } = await run({ wrongOrder: true })
  assert.equal(messages.length, 1)
  assert.match(messages[0], /^SETTINGS_SORT_TEST:FAIL:sorted order:/)
  assert.deepEqual(changes, [true, false])
})
