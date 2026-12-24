import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { NextRequestPolicy, SabrRedirect, UMPPartId, VideoPlaybackAbrRequest } from 'googlevideo/protos'

const shakaMock = `data:text/javascript,${encodeURIComponent(`
  export const networking = { registerScheme(_, handler) { this.handle = handler } }
  export default {
    net: { NetworkingEngine: networking },
    util: {
      AbortableOperation: class { constructor(promise) { this.promise = promise } },
      Error: class extends Error {
        static Severity = { RECOVERABLE: 1 }
        static Category = { NETWORK: 1 }
        static Code = { HTTP_ERROR: 1002 }
      }
    }
  }
`)}`

const pluginUrl = new URL('../src/renderer/helpers/player/SabrSchemePlugin.js', import.meta.url)
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === pluginUrl.href) {
      if (specifier === 'shaka-player') return nextResolve(shakaMock, context)
      if (specifier === '../utils') return nextResolve('data:text/javascript,export const deepCopy = structuredClone', context)
    }
    return nextResolve(specifier, context)
  },
})
const { setupSabrScheme } = await import(pluginUrl.href)
hooks.deregister()
const { networking } = await import(shakaMock)

const player = {
  isAudioOnly: () => false,
  getVariantTracks: () => [{ audioRoles: ['main'], originalAudioId: '140-1-' }],
  getStats: () => ({ estimatedBandwidth: 2_000_000 }),
  getPlaybackRate: () => 1,
}

function setupTestStream() {
  return setupSabrScheme({ url: 'https://example.test/sabr', poToken: '', ustreamerConfig: '', clientInfo: {} }, () => player, () => null, { value: 1920 }, { value: 1080 })
}

function requestInitSegment() {
  const uri = 'sabr:video?init&formatId=137-1-&resolution=1080'
  return networking.handle(uri, { uris: [uri], retryParameters: {} }, 0, null, () => {}).promise
}

test('SABR sends valid protobuf for adaptive video initialization', async (t) => {
  let sentRequest
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    sentRequest = VideoPlaybackAbrRequest.decode(body)
    return new Response('')
  })

  setupTestStream()
  await assert.rejects(requestInitSegment()) // No media in mock response.
  assert.deepEqual(sentRequest?.partialSegments, [])
  assert.deepEqual(sentRequest.selectedVideoFormatIds.map(({ itag }) => itag), [137])
  assert.deepEqual(sentRequest.selectedAudioFormatIds.map(({ itag }) => itag), [140])
})

test('SABR logs repeated waits on one policy and identifies reload reason', async (t) => {
  sessionStorage.setItem('sabrDebugMessageTypes', 'ALL')
  t.after(() => sessionStorage.removeItem('sabrDebugMessageTypes'))
  const warn = t.mock.method(console, 'warn', () => {})
  const policy = NextRequestPolicy.encode({ backoffTimeMs: 1 }).finish()
  const redirect = SabrRedirect.encode({ url: 'https://example.test/private' }).finish()
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    signal.throwIfAborted()
    const first = new URL(url).searchParams.get('rn') === '0'
    const body = first ? policy : redirect
    assert.ok(body.length < 128)
    return new Response(Uint8Array.of(first ? UMPPartId.NEXT_REQUEST_POLICY : UMPPartId.SABR_REDIRECT, body.length, ...body))
  })
  const reload = t.mock.fn()
  setupTestStream().onReloadOnce(reload)

  await assert.rejects(requestInitSegment())
  const logs = warn.mock.calls.map(({ arguments: [line] }) => line)
  const entries = (event) => logs.filter(line => line.startsWith(`[SABR] ${event} `)).map(line => JSON.parse(line.split(' ').slice(2).join(' ')))
  const [received, ...morePolicies] = entries('BACKOFF_POLICY')
  assert.deepEqual(morePolicies, [])
  assert.equal(received?.requestNumber, 0)
  const waits = entries('BACKOFF_DETECTED')
  assert.deepEqual(waits.map(wait => wait.policyId), Array(3).fill(received.policyId))
  assert.deepEqual(waits.map(wait => wait.waitNumber), [1, 2, 3])
  assert.ok(waits.every(wait => wait.streamId === received.streamId && wait.operationId === received.operationId && wait.track === 'video'))
  assert.deepEqual(entries('RELOAD_DUE_TO_BACKOFF').map(({ reason }) => reason), ['backoff_count_limit'])
  assert.equal(reload.mock.callCount(), 1)
  assert.ok(logs.every(line => !line.includes('example.test')))
})

test('SABR reload refreshes only current video before saving progress', async () => {
  const readSource = relativePath => readFileSync(new URL(relativePath, import.meta.url), 'utf8')
  const localSource = readSource('../src/renderer/helpers/api/local.js')
  const cacheCode = localSource.slice(localSource.indexOf('const localVideoInfoCache'), localSource.indexOf('async function getLocalVideoInfoUncached')).replaceAll('export ', '')
  const watchSource = readSource('../src/renderer/views/Watch/Watch.js')
  const start = watchSource.indexOf('    async onSabrReloadRequested()')
  const watchHandler = watchSource.slice(start, watchSource.indexOf('\n    },', start) + '\n    }'.length)
  let loads = 0
  const { getLocalVideoInfo, onSabrReloadRequested } = runInNewContext(`${cacheCode}\n;({ getLocalVideoInfo, ${watchHandler} })`, {
    getLocalVideoInfoUncached: async (id) => ({ id, load: ++loads }),
    showToast: () => {},
    process: { env: {} },
  })
  const initial = await getLocalVideoInfo('current')
  const other = await getLocalVideoInfo('other')
  assert.equal(await getLocalVideoInfo('current'), initial)
  let routeRead
  await onSabrReloadRequested.call({
    videoId: 'current',
    async saveWatchProgressForReload() {
      routeRead = await getLocalVideoInfo('current')
      assert.notEqual(routeRead, initial)
    },
    async reloadView() {
      assert.equal(await getLocalVideoInfo('current'), routeRead)
    },
  })
  assert.equal(await getLocalVideoInfo('other'), other)
  assert.equal(loads, 3)
})
