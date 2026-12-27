import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const watch = await readFile(new URL('../src/renderer/views/Watch/Watch.js', import.meta.url), 'utf8')
const player = await readFile(new URL('../src/renderer/components/ft-shaka-video-player/ft-shaka-video-player.js', import.meta.url), 'utf8')
const transitionCondition = watch.match(/const isPlaylistTransition = ([\s\S]*?)\n\n\s+try/)
const readyHandler = watch.match(/handleVideoFrameReady: function \(\) \{([\s\S]*?)\n\s+\},/)
const frameEmitter = player.match(/function emitFrameReady\(\) \{([\s\S]*?)\n\s+\}/)

assert.ok(transitionCondition && readyHandler && frameEmitter)

function isPlaylistTransition(overrides = {}) {
  return Boolean(runInNewContext(`(${transitionCondition[1]})`, {
    watchingPlaylist: true,
    playlistType: 'normal',
    playlistId: 'playlist-1',
    $route: { query: { playlistId: 'playlist-1' }, params: { id: 'next-video' } },
    isLoading: false,
    videoId: 'current-video',
    ...overrides
  }))
}

test('keeps player mounted only during same-playlist video transition', () => {
  assert.equal(isPlaylistTransition(), true)
  assert.equal(isPlaylistTransition({ watchingPlaylist: false }), false)
  assert.equal(isPlaylistTransition({ playlistType: 'downloaded' }), false)
  assert.equal(isPlaylistTransition({ playlistId: 'another-playlist' }), false)
  assert.equal(isPlaylistTransition({ isLoading: true }), false)
  assert.equal(isPlaylistTransition({ videoId: 'next-video' }), false)
  assert.equal(isPlaylistTransition({ videoId: '' }), false)
})

test('clears transition state after first video frame becomes ready', () => {
  const state = { isPlaylistTransition: true, resumePlaylistPlayback: true }
  runInNewContext(`(function () {${readyHandler[1]} }).call(state)`, { state })
  assert.deepEqual(state, { isPlaylistTransition: false, resumePlaylistPlayback: false })
})

test('emits frame-ready once', () => {
  const result = runInNewContext(`
    let firstFrameEmitted = false
    const emitted = []
    const emit = event => emitted.push(event)
    function emitFrameReady() {${frameEmitter[1]}\n    }
    emitFrameReady()
    emitFrameReady()
    ;({ firstFrameEmitted, emitted })
  `)
  assert.equal(result.firstFrameEmitted, true)
  assert.deepEqual(Array.from(result.emitted), ['frame-ready'])
})
