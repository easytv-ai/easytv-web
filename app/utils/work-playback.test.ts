import { afterEach, describe, expect, it, vi } from 'vitest'
import { workPreviewUrl } from './work-playback'
import { createWorkPlayer, qualityName } from './work-player'

function makeVideo() {
  return Object.assign(new EventTarget(), {
    src: '', paused: false, currentTime: 0,
    canPlayType: () => 'probably',
    play: vi.fn(async () => {}),
    pause: vi.fn(), load: vi.fn(), removeAttribute: vi.fn(),
  }) as unknown as HTMLVideoElement
}

describe('作品播放', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.doUnmock('hls.js')
  })

  it('只有旧作品可回退原视频', () => {
    const legacy = { video_url: 'original' }
    expect(workPreviewUrl(legacy)).toBe('original')
    expect(workPreviewUrl({ ...legacy, playback_status: 'processing' })).toBe('')
    expect(workPreviewUrl({ ...legacy, playback_status: 'ready' })).toBe('')
    expect(workPreviewUrl({ ...legacy, hls_url: 'stream' })).toBe('')
    expect(workPreviewUrl({ ...legacy, preview_url: 'small' })).toBe('small')
  })

  it('点击后才加载原生 HLS，出错仅回退一次，切换作品清理事件', async () => {
    const video = makeVideo()
    const error = vi.fn()
    const player = createWorkPlayer(video, 'stream', 'preview', error)
    expect(video.src).toBe('')
    await player.play()
    expect(video.src).toBe('stream')
    video.currentTime = 18
    video.dispatchEvent(new Event('error'))
    expect(video.src).toBe('preview')
    expect(video.currentTime).toBe(18)
    expect(video.play).toHaveBeenCalledTimes(2)
    expect(error).not.toHaveBeenCalled()
    video.dispatchEvent(new Event('error'))
    expect(error).toHaveBeenCalledOnce()
    player.destroy()
    video.dispatchEvent(new Event('error'))
    expect(error).toHaveBeenCalledOnce()
    expect(video.removeAttribute).toHaveBeenCalledWith('src')
  })

  it('不支持 HLS 的环境回退整片预览', async () => {
    const video = makeVideo()
    video.canPlayType = () => ''
    const player = createWorkPlayer(video, 'stream', 'preview', vi.fn())
    await player.play()
    expect(video.src).toBe('preview')
    expect(video.play).toHaveBeenCalledOnce()
    player.destroy()
  })

  it('1080p 以上仅最高档显示原画质，保留非标准实际尺寸', () => {
    expect([480, 720, 1080, 2160].map(size => qualityName(size, 2160)))
      .toEqual(['smooth', 'hd', 'fullHd', 'original'])
    expect(qualityName(1440, 2160)).toBe('')
    expect(qualityName(1440, 1440)).toBe('original')
    expect(qualityName(2048, 2048)).toBe('original')
    expect(qualityName(960, 960)).toBe('')
  })

  it('HLS 按真实短边排序，切档映射回原始索引，弱网自动和预览均保留进度', async () => {
    const video = makeVideo()
    const storage = { getItem: vi.fn(() => '1080'), setItem: vi.fn() }
    vi.stubGlobal('localStorage', storage)
    video.canPlayType = () => ''
    const callbacks = new Map<string, () => void>()
    const engine = {
      levels: [{ width: 720, height: 1280 }, { width: 1080, height: 1920 }, { width: 480, height: 854 }],
      manualLevel: -1, nextLevel: -1,
      on: (name: string, fn: () => void) => callbacks.set(name, fn),
      attachMedia: vi.fn(), loadSource: vi.fn(), destroy: vi.fn(() => { video.currentTime = 0 }),
    }
    vi.doMock('hls.js', () => ({
      default: class {
        static isSupported = () => true
        static Events = { MANIFEST_PARSED: 'ready', LEVELS_UPDATED: 'update', LEVEL_SWITCHED: 'switched', ERROR: 'error' }
        constructor() { return engine }
      },
    }))
    const quality = vi.fn()
    const player = createWorkPlayer(video, 'master', 'mp4', vi.fn(), quality)
    await player.play()
    callbacks.get('ready')!()
    expect(quality).toHaveBeenLastCalledWith({ options: [480, 720, 1080], selected: 1080, preview: false })
    expect(engine.nextLevel).toBe(1)
    callbacks.get('switched')!()
    expect(quality).toHaveBeenLastCalledWith({ options: [480, 720, 1080], selected: 0, preview: false })
    expect(storage.setItem).not.toHaveBeenCalled()
    video.currentTime = 24
    player.setQuality(1080)
    expect(engine.nextLevel).toBe(1)
    expect(quality).toHaveBeenLastCalledWith({ options: [480, 720, 1080], selected: 1080, preview: false })
    player.setQuality(480)
    expect(engine.nextLevel).toBe(2)
    player.setQuality(720)
    player.setQuality(2160)
    expect(engine.nextLevel).toBe(0)
    expect(storage.setItem).toHaveBeenLastCalledWith('easytv:watch:quality', '720')
    player.setQuality(0)
    expect(engine.nextLevel).toBe(-1)
    expect(storage.setItem).toHaveBeenLastCalledWith('easytv:watch:quality', '0')
    expect(video.currentTime).toBe(24)
    expect(engine.loadSource).toHaveBeenCalledOnce()
    // 旧清单的中间档留给自动选档，手选最高档必须仍指向原始索引。
    engine.levels.push({ width: 1440, height: 2560 }, { width: 2160, height: 3840 })
    callbacks.get('update')!()
    expect(quality).toHaveBeenLastCalledWith({ options: [480, 720, 1080, 2160], selected: 0, preview: false })
    player.setQuality(2160)
    player.setQuality(1440)
    expect(engine.nextLevel).toBe(4)
    expect(storage.setItem).toHaveBeenLastCalledWith('easytv:watch:quality', '2160')
    player.setQuality(0)
    expect(engine.nextLevel).toBe(-1)
    engine.levels.splice(1)
    callbacks.get('update')!()
    expect(quality).toHaveBeenLastCalledWith({ options: [720], selected: 0, preview: false })
    video.dispatchEvent(new Event('error'))
    callbacks.get('ready')!()
    expect(quality).toHaveBeenLastCalledWith({ options: [], selected: 0, preview: true })
    expect(video.currentTime).toBe(24)
    expect(video.src).toBe('mp4')
    player.destroy()
  })

  it('原生 HLS 切换清晰度保留进度和暂停状态，自动回到主清单', async () => {
    const url = 'https://media.example/1/master.m3u8'
    const text = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=3364699,RESOLUTION=1280x720
720p/stream.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=6277696,RESOLUTION=1920x1080
1080p/stream.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=9000000,RESOLUTION=3840x2160
https://other.example/2160p/stream.m3u8`
    const fetchManifest = vi.fn(async () => ({ ok: true, url, text: async () => text }))
    vi.stubGlobal('fetch', fetchManifest)
    const video = makeVideo()
    const quality = vi.fn()
    const player = createWorkPlayer(video, url, 'preview', vi.fn(), quality)
    expect(fetchManifest).not.toHaveBeenCalled()
    await player.play()
    await vi.waitFor(() => expect(quality).toHaveBeenCalledWith({ options: [720, 1080], selected: 0, preview: false }))
    video.currentTime = 15
    player.setQuality(1080)
    expect(video.src).toBe('https://media.example/1/1080p/stream.m3u8')
    expect(video.currentTime).toBe(15)
    Object.assign(video, { paused: true })
    player.setQuality(0)
    expect(video.src).toBe(url)
    expect(video.play).toHaveBeenCalledTimes(2)
    player.destroy()
    player.setQuality(720)
    expect(video.src).toBe(url)
  })

  it('原生 HLS 仅恢复可用偏好，手选档失效先退回自动，不影响后续作品', async () => {
    const url = 'https://media.example/master.m3u8'
    const sizes = [480, 720, 1080, 1440]
    const manifest = () => sizes.map(size => `#EXT-X-STREAM-INF:RESOLUTION=${size}x${size}\r\n${size}p/stream.m3u8`).join('\r\n')
    vi.stubGlobal('fetch', async () => ({ ok: true, url, text: manifest }))
    const storage = { getItem: () => '2160', setItem: vi.fn() }
    vi.stubGlobal('localStorage', storage)
    for (const expected of [0, 2160]) {
      const options = expected ? [480, 720, 1080, 2160] : [480, 720, 1080, 1440]
      const video = makeVideo()
      const quality = vi.fn()
      const player = createWorkPlayer(video, url, 'preview', vi.fn(), quality)
      await player.play()
      await vi.waitFor(() => expect(quality).toHaveBeenCalledWith({ options, selected: expected, preview: false }))
      if (expected) {
        expect(video.src).toBe('https://media.example/2160p/stream.m3u8')
        video.currentTime = 27
        video.dispatchEvent(new Event('error'))
        expect(video.currentTime).toBe(27)
        expect(quality).toHaveBeenLastCalledWith({ options, selected: 0, preview: false })
      }
      expect(video.src).toBe(url)
      expect(storage.setItem).not.toHaveBeenCalled()
      player.destroy()
      if (!expected)
        sizes.push(2160)
    }
  })

  it('五档旧片隐藏的偏好只在当前作品退回自动，非标准最高档仍可手选', async () => {
    const url = 'https://media.example/master.m3u8'
    const manifest = [1440, 480, 2048, 1080, 720].map(size => `#EXT-X-STREAM-INF:RESOLUTION=4096x${size}\n${size}p/stream.m3u8`).join('\n')
    vi.stubGlobal('fetch', async () => ({ ok: true, url, text: async () => manifest }))
    const storage = { getItem: () => '1440', setItem: vi.fn() }
    vi.stubGlobal('localStorage', storage)
    const video = makeVideo()
    const quality = vi.fn()
    const player = createWorkPlayer(video, url, 'preview', vi.fn(), quality)
    await player.play()
    await vi.waitFor(() => expect(quality).toHaveBeenCalledWith({ options: [480, 720, 1080, 2048], selected: 0, preview: false }))
    player.setQuality(1440)
    expect(video.src).toBe(url)
    expect(storage.setItem).not.toHaveBeenCalled()
    player.setQuality(2048)
    expect(video.src).toBe('https://media.example/2048p/stream.m3u8')
    player.destroy()
  })
})
