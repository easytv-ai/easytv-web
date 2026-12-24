import type Hls from 'hls.js'

export type WorkQuality = { options: number[], selected: number, preview?: boolean }

const preferenceKey = 'easytv:watch:quality'

function preferredQuality() {
  try {
    return Number(localStorage.getItem(preferenceKey)) || 0
  }
  catch {
    return 0
  }
}

/** 按清单实际像素标注，不把非常规画幅的短边凑整成更高的档位。 */
export function qualityName(size: number, highest: number) {
  switch (size) {
    case 480: return 'smooth'
    case 720: return 'hd'
    case 1080: return 'fullHd'
    default: return size > 1080 && size === highest ? 'original' : ''
  }
}

// 原生 HLS 没有可选档位 API。只识别本站主清单内的相对路径，读取失败时保留原生自动播放。
async function nativeVariants(playlist: string, signal: AbortSignal) {
  const response = await fetch(playlist, { signal, cache: 'no-store' })
  if (!response.ok)
    return []
  const manifest = await response.text()
  const variants = /^#EXT-X-STREAM-INF:.*?RESOLUTION=(\d+)x(\d+).*\r?\n(\d+p\/stream\.m3u8)\r?$/gm
  return Array.from(manifest.matchAll(variants), ([, w, h, path]) => ({
    size: Math.min(Number(w), Number(h)),
    url: new URL(path!, response.url).href,
  }))
}

/** 只在点击播放后请求清单和分片。切换作品时即使库仍在加载，也不能再绑定旧播放器。 */
export function createWorkPlayer(video: HTMLVideoElement, playlist: string, mp4: string, onError: () => void, onQuality?: (state: WorkQuality) => void) {
  let disposed = false
  let starting = false
  let fallback = false
  let player: Hls | undefined
  let nativeRequest: AbortController | undefined
  let variants: { size: number, url?: string }[] = []
  let options: number[] = []
  let selected = 0

  function updateVariants(levels: typeof variants) {
    // 旧清单可能同时有 1440p 和更高档。仅精简手选菜单，保留自动选档及清单原始索引。
    variants = levels
    const sizes = [...new Set(levels.map(v => v.size).filter(size => size > 0))].sort((a, b) => a - b)
    options = sizes.filter((_, index) => index < 3 || index === sizes.length - 1)
  }

  function reportQuality(size: number) {
    selected = size
    onQuality?.({ options, selected, preview: fallback })
  }

  function changeSource(url: string, resume: boolean, position = video.currentTime) {
    video.src = url
    if (position > 0)
      video.currentTime = position
    if (resume)
      void video.play().catch(() => {})
  }

  function setQuality(size: number, remember = true) {
    if (disposed || fallback || !variants.length || (size !== 0 && !options.includes(size)))
      return
    const index = size === 0 ? -1 : variants.findIndex(v => v.size === size)
    if (remember) {
      try {
        localStorage.setItem(preferenceKey, String(size))
      }
      catch { /* 禁用本地存储仍可在本次播放中切档。 */ }
    }
    if (size === selected && (!player || player.manualLevel === index))
      return
    if (player) {
      // nextLevel 保留当前播放中的分片，-1 恢复自适应码率。
      player.nextLevel = index
    }
    else if (nativeRequest) {
      changeSource(variants[index]?.url ?? playlist, !video.paused)
    }
    else {
      return
    }
    reportQuality(size)
  }

  function restoreQuality() {
    const preferred = preferredQuality()
    if (options.length > 1 && options.includes(preferred))
      setQuality(preferred, false)
    else
      reportQuality(0)
  }

  function fail() {
    if (disposed)
      return
    if (!playlist || fallback || !mp4) {
      onError()
      return
    }
    const resume = starting || !video.paused || Boolean(video.error)
    // 原生播放固定档失效时先还原主清单，避免某一档异常就降到预览。
    if (nativeRequest && selected) {
      reportQuality(0)
      changeSource(playlist, resume)
      return
    }
    fallback = true
    nativeRequest?.abort()
    const position = video.currentTime
    updateVariants([])
    reportQuality(0)
    player?.destroy()
    player = undefined
    changeSource(mp4, resume, position)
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
          if (onQuality) {
            nativeRequest = new AbortController()
            void nativeVariants(playlist, nativeRequest.signal).then((levels) => {
              if (!disposed && !fallback) {
                updateVariants(levels)
                restoreQuality()
              }
            }).catch(() => {})
          }
        }
        else {
          const { default: Hls } = await import('hls.js')
          if (disposed)
            return
          if (!Hls.isSupported())
            return fail()
          player = new Hls({ backBufferLength: 30, maxBufferLength: 20 })
          const updateLevels = (initial: boolean) => {
            if (!player || disposed || fallback)
              return
            // 保留 hls.js 的索引顺序。竖屏也按短边标注清晰度。
            updateVariants(player.levels.map(level => ({ size: Math.min(level.width, level.height) })))
            const manual = variants[player.manualLevel]?.size
            if (initial)
              restoreQuality()
            else if (variants.length && player.manualLevel !== -1 && (!manual || !options.includes(manual)))
              setQuality(0, false)
            else
              reportQuality(manual || 0)
          }
          player.on(Hls.Events.MANIFEST_PARSED, () => updateLevels(true))
          player.on(Hls.Events.LEVELS_UPDATED, () => updateLevels(false))
          // 单档不可用时 hls.js 可能自行回到自动选档，不覆盖用户下次播放的偏好。
          player.on(Hls.Events.LEVEL_SWITCHED, () => {
            if (player && !disposed && !fallback && selected && player.manualLevel === -1)
              reportQuality(0)
          })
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
    nativeRequest?.abort()
    video.removeEventListener('error', fail)
    player?.destroy()
    video.pause()
    video.removeAttribute('src')
    video.load()
  }

  return { play, setQuality, destroy }
}
