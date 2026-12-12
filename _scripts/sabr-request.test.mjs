import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { VideoPlaybackAbrRequest } from 'googlevideo/protos'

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

test('SABR sends valid protobuf for adaptive video initialization', async (t) => {
  let sentRequest
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    sentRequest = VideoPlaybackAbrRequest.decode(body)
    return new Response('')
  })

  const player = {
    isAudioOnly: () => false,
    getVariantTracks: () => [{ audioRoles: ['main'], originalAudioId: '140-1-' }],
    getStats: () => ({ estimatedBandwidth: 2_000_000 }),
    getPlaybackRate: () => 1,
  }
  setupSabrScheme({ url: 'https://example.test/sabr', poToken: '', ustreamerConfig: '', clientInfo: {} }, () => player, () => null, { value: 1920 }, { value: 1080 })

  const uri = 'sabr:video?init&formatId=137-1-&resolution=1080'
  const request = networking.handle(uri, { uris: [uri], retryParameters: {} }, 0, null, () => {})
  await assert.rejects(request.promise) // No media in mock response.
  assert.deepEqual(sentRequest?.partialSegments, [])
  assert.deepEqual(sentRequest.selectedVideoFormatIds.map(({ itag }) => itag), [137])
  assert.deepEqual(sentRequest.selectedAudioFormatIds.map(({ itag }) => itag), [140])
})
