import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { BufferedRange, ClientAbrState, MediaHeader, NextRequestPolicy, SabrRedirect, StreamProtectionStatus, UMPPartId, VideoPlaybackAbrRequest } from 'googlevideo/protos'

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

function setupTestStream(testPlayer = player, manifest = null) {
  return setupSabrScheme({ url: 'https://example.test/sabr', poToken: '', ustreamerConfig: '', clientInfo: {} }, () => testPlayer, () => manifest, { value: 1920 }, { value: 1080 })
}

function requestSegment(uri = 'sabr:video?init&formatId=137-1-&resolution=1080') {
  return networking.handle(uri, { uris: [uri], retryParameters: {} }, 0, null, () => {}).promise
}

function umpPart(type, bytes) {
  assert.ok(bytes.length < 128)
  return [type, bytes.length, ...bytes]
}

function sabrLogEntries(warn, event) {
  const prefix = `[SABR] ${event} `
  return warn.mock.calls.map(({ arguments: [line] }) => line)
    .filter(line => line.startsWith(prefix)).map(line => JSON.parse(line.slice(prefix.length)))
}

test('SABR sends valid protobuf for adaptive video initialization', async (t) => {
  let sentRequest
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    sentRequest = VideoPlaybackAbrRequest.decode(body)
    return new Response('')
  })

  setupTestStream()
  await assert.rejects(requestSegment()) // No media in mock response.
  assert.deepEqual(sentRequest?.partialSegments, [])
  assert.deepEqual(sentRequest.selectedVideoFormatIds.map(({ itag }) => itag), [137])
  assert.deepEqual(sentRequest.selectedAudioFormatIds.map(({ itag }) => itag), [140])
  // Reference bytes from GoogleVideo 4.1.1.
  assert.equal(Buffer.from(ClientAbrState.encode(sentRequest.clientAbrState).finish()).toString('hex'), '8001b8089001800f9801b808a801b808b80180897a9d020000803f')
})

test('SABR preserves nonzero audio state and buffer values', async (t) => {
  let sentRequest
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    sentRequest = VideoPlaybackAbrRequest.decode(body)
    return new Response('')
  })
  const track = { active: true, audioRoles: ['main'], originalAudioId: '140-1-', originalVideoId: '137-1-' }
  const segmentPositions = new Map([[0, 0], [2, 0], [4, 2], [6, 3]])
  const segmentIndex = { find: time => segmentPositions.get(time) }
  setupTestStream({
    ...player,
    getVariantTracks: () => [track],
    getBufferedInfo: () => ({ audio: [{ start: 0, end: 2 }, { start: 4, end: 6 }], video: [{ start: 0, end: 2 }] }),
  }, {
    variants: [{ audio: { originalId: track.originalAudioId, segmentIndex }, video: { originalId: track.originalVideoId, segmentIndex } }],
  })

  await assert.rejects(requestSegment('sabr:audio?startTimeMs=2000&sq=2&formatId=140-1-&drc&vb'))
  const hex = (codec, value) => Buffer.from(codec.encode(value).finish()).toString('hex')
  // Reference bytes from GoogleVideo 4.1.1.
  assert.equal(hex(ClientAbrState, sentRequest.clientAbrState), '9001800f9801b808b80180897ae001d00f9d020000803fc00201f00201e00401')
  assert.deepEqual(sentRequest.bufferedRanges.map(range => hex(BufferedRange, range)), [
    '0a05088c01100118d00f',
    '0a05088c01100110a01f18d00f20022803',
    '0a05088901100118ffffffff0720ffffffff0728ffffffff07320910ffffffff0718e807',
  ])
})

test('SABR logs repeated waits on one policy and identifies reload reason', async (t) => {
  sessionStorage.setItem('sabrDebugMessageTypes', 'ALL')
  t.after(() => sessionStorage.removeItem('sabrDebugMessageTypes'))
  const warn = t.mock.method(console, 'warn', () => {})
  const policy = NextRequestPolicy.encode({ backoffTimeMs: 1 }).finish()
  const redirect = SabrRedirect.encode({ url: 'https://example.test/private' }).finish()
  const protection = umpPart(UMPPartId.STREAM_PROTECTION_STATUS, StreamProtectionStatus.encode({ status: 1 }).finish())
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    signal.throwIfAborted()
    const first = new URL(url).searchParams.get('rn') === '0'
    return new Response(Uint8Array.from(first ? [...umpPart(UMPPartId.NEXT_REQUEST_POLICY, policy), ...protection] : umpPart(UMPPartId.SABR_REDIRECT, redirect)))
  })
  const reload = t.mock.fn()
  setupTestStream().onReloadOnce(reload)

  await assert.rejects(requestSegment())
  const logs = warn.mock.calls.map(({ arguments: [line] }) => line)
  const entries = event => sabrLogEntries(warn, event)
  const [received, ...morePolicies] = entries('BACKOFF_POLICY')
  assert.deepEqual(morePolicies, [])
  assert.equal(received?.requestNumber, 0)
  const [response] = entries('BACKOFF_RESPONSE')
  assert.equal(response?.policyId, received.policyId)
  assert.equal(response.mediaHeaderCount, 0)
  assert.equal(response.httpStatus, 200)
  assert.equal(response.protectionStatus, 1)
  assert.equal(response.responseBytes, policy.length + 2 + protection.length)
  assert.deepEqual(response.partCounts, { NEXT_REQUEST_POLICY: 1, STREAM_PROTECTION_STATUS: 1 })
  assert.equal(response.unreadBytesAtEof, 0)
  assert.deepEqual(response.headerRejections, [])
  assert.equal(response.termination, 'eof')
  assert.equal(response.matchedHeader, false)
  assert.equal(response.segmentComplete, false)
  const waits = entries('BACKOFF_DETECTED')
  assert.deepEqual(waits.map(wait => wait.policyId), Array(3).fill(received.policyId))
  assert.deepEqual(waits.map(wait => wait.waitNumber), [1, 2, 3])
  assert.ok(waits.every(wait => wait.streamId === received.streamId && wait.operationId === received.operationId && wait.track === 'video'))
  assert.deepEqual(entries('RELOAD_DUE_TO_BACKOFF').map(({ reason }) => reason), ['backoff_count_limit'])
  assert.equal(reload.mock.callCount(), 1)
  assert.ok(logs.every(line => !line.includes('example.test')))
})

test('SABR diagnostics distinguish rejected headers from complete segments', async (t) => {
  sessionStorage.setItem('sabrDebugMessageTypes', 'BACKOFF_RESPONSE')
  t.after(() => sessionStorage.removeItem('sabrDebugMessageTypes'))
  const formatId = { itag: 137, lastModified: '1' }
  const header = { headerId: 0, segmentNum: 2, formatId }
  const policy = umpPart(UMPPartId.NEXT_REQUEST_POLICY, NextRequestPolicy.encode({ backoffTimeMs: 1 }).finish())
  const cases = [
    ['decode_failed', [0x80]],
    ['missing_format_id', { ...header, formatId: undefined }],
    ['itag_mismatch', { ...header, formatId: { ...formatId, itag: 136 } }],
    ['last_modified_mismatch', { ...header, formatId: { ...formatId, lastModified: undefined } }],
    ['empty_xtags_mismatch', { ...header, formatId: { ...formatId, xtags: '' } }],
    ['sequence_mismatch', { ...header, segmentNum: 3 }],
    ['missing_header_id', { ...header, headerId: undefined }],
    ['complete', header],
  ]

  for (const [result, fixture] of cases) {
    await t.test(result, async (t) => {
      const warn = t.mock.method(console, 'warn', () => {})
      const complete = result === 'complete'
      const bytes = Array.isArray(fixture) ? fixture : MediaHeader.encode(fixture).finish()
      const fetch = t.mock.method(globalThis, 'fetch', async (url) => {
        if (new URL(url).searchParams.get('rn') !== '0') return new Response('')
        return new Response(Uint8Array.of(
          ...policy,
          ...umpPart(UMPPartId.MEDIA_HEADER, bytes),
          ...(complete ? umpPart(UMPPartId.MEDIA_HEADER, [0x80]) : []),
          ...umpPart(UMPPartId.MEDIA, [0, 42]),
          ...umpPart(UMPPartId.MEDIA_END, [0]),
        ))
      })
      setupTestStream()
      const request = requestSegment('sabr:video?startTimeMs=2000&sq=2&formatId=137-1-&resolution=1080')
      if (complete) {
        assert.deepEqual((await request).data, Uint8Array.of(42))
      } else {
        await assert.rejects(request)
      }
      const [response] = sabrLogEntries(warn, 'BACKOFF_RESPONSE')
      assert.equal(response?.sequenceNumber, 2)
      assert.equal(response.mediaHeaderCount, complete ? 2 : 1)
      assert.deepEqual(response.headerRejections, complete ? [] : [result])
      if (result === 'missing_format_id') {
        assert.equal(fetch.mock.callCount(), 1)
        assert.equal(response.termination, 'interrupted')
      }
      assert.equal(response.matchedHeader, complete)
      assert.equal(response.segmentComplete, complete)
      if (complete) {
        assert.deepEqual(response.partCounts, { NEXT_REQUEST_POLICY: 1, MEDIA_HEADER: 2, MEDIA: 1, MEDIA_END: 1 })
        assert.equal(response.unreadBytesAtEof, null)
      }
    })
  }
})

test('SABR reports bytes left in truncated UMP frame at EOF', async (t) => {
  sessionStorage.setItem('sabrDebugMessageTypes', 'BACKOFF_RESPONSE')
  t.after(() => sessionStorage.removeItem('sabrDebugMessageTypes'))
  const warn = t.mock.method(console, 'warn', () => {})
  const policy = umpPart(UMPPartId.NEXT_REQUEST_POLICY, NextRequestPolicy.encode({ backoffTimeMs: 1 }).finish())
  const header = umpPart(UMPPartId.MEDIA_HEADER, MediaHeader.encode({
    headerId: 0,
    segmentNum: 2,
    formatId: { itag: 137, lastModified: '1' },
  }).finish()).slice(0, -1)
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (new URL(url).searchParams.get('rn') !== '0') return new Response('')
    return new Response(Uint8Array.of(...policy, ...header))
  })
  setupTestStream()
  await assert.rejects(requestSegment('sabr:video?startTimeMs=2000&sq=2&formatId=137-1-&resolution=1080'))
  const [response] = sabrLogEntries(warn, 'BACKOFF_RESPONSE')
  assert.equal(response?.termination, 'eof')
  assert.equal(response.mediaHeaderCount, 0)
  assert.equal(response.responseBytes, policy.length + header.length)
  assert.equal(Object.hasOwn(response, 'protectionStatus'), false)
  assert.deepEqual(response.partCounts, { NEXT_REQUEST_POLICY: 1 })
  assert.equal(response.unreadBytesAtEof, header.length)
})

test('Android SABR stops repeat reloads and keeps manual retry available', async () => {
  const source = readFileSync(new URL('../src/renderer/views/Watch/Watch.js', import.meta.url), 'utf8')
  const handlers = source.slice(source.indexOf('    onManualReloadRequested:'), source.indexOf('    ...mapActions([\n      \'updateHistory\''))
  const watcher = source.slice(source.indexOf('    async $route('), source.indexOf('    userPlaylistsReady()'))
  const effects = []
  const view = runInNewContext(`({ ${handlers}${watcher} })`, {
    process: { env: { IS_ANDROID: true } },
    throttle: callback => callback,
    invalidateLocalVideoInfo: () => effects.push('invalidate'),
    showToast: () => {},
    console: { warn: () => {} },
  })
  view.t = key => key
  view.videoId = 'first'
  view.sabrAutoReloadUsed = false
  const first = { params: { id: 'first' } }
  view.reloadView = async () => { effects.push('reload') }
  view.saveWatchProgressForReload = async () => {
    await view.$route(first, first)
    return true
  }

  await view.onSabrReloadRequested()
  assert.deepEqual(effects, ['invalidate', 'reload'])
  await view.onSabrReloadRequested()
  assert.deepEqual(effects, ['invalidate', 'reload'])
  assert.equal(view.errorMessage, 'Video.SABR playback did not recover')

  view.saveWatchProgressForReload = async () => false
  await view.onManualReloadRequested()
  assert.equal(view.sabrAutoReloadUsed, false)
  await view.onSabrReloadRequested()
  assert.deepEqual(effects.slice(-3), ['reload', 'invalidate', 'reload'])
  assert.equal(view.sabrAutoReloadUsed, true)
  await view.$route({ params: { id: 'second' } }, first)
  assert.equal(view.sabrAutoReloadUsed, false)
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
