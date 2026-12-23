import type Hls from 'hls.js'

/** 只在点击播放后请求清单和分片。切换作品时即使库仍在加载，也不能再绑定旧播放器。 */
export function createWorkPlayer(video: HTMLVideoElement, playlist: string, mp4: string, onError: () => void) {
  let disposed = false
  let starting = false
  let fallback = false
  let player: Hls | undefined

  function fail() {
    if (disposed)
      return
    if (!playlist || fallback || !mp4) {
      onError()
      return
    }
    const position = video.currentTime
    const resume = starting || !video.paused || Boolean(video.error)
    fallback = true
    player?.destroy()
    player = undefined
    video.src = mp4
    if (position > 0)
      video.currentTime = position
    if (resume)
      void video.play().catch(() => {})
  }

  video.addEventListener('error', fail)

  async function play() {
    if (starting || disposed)
      return
    starting = true
    try {
      if (playlist && !fallback && !player && !video.src) {
        if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = playlist
        }
        else {
          const { default: Hls } = await import('hls.js')
          if (disposed)
            return
          if (!Hls.isSupported())
            return fail()
          player = new Hls({ backBufferLength: 30, maxBufferLength: 20 })
          player.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal && !fallback)
              fail()
          })
          player.loadSource(playlist)
          player.attachMedia(video)
        }
      }
      if (!playlist && !mp4)
        return onError()
      await video.play().catch(() => {})
    }
    catch {
      fail()
    }
    finally {
      starting = false
    }
  }

  function destroy() {
    disposed = true
    video.removeEventListener('error', fail)
    player?.destroy()
    video.pause()
    video.removeAttribute('src')
    video.load()
  }

  return { play, destroy }
}
