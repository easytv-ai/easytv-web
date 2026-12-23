import { describe, expect, it, vi } from 'vitest'
import { workPreviewUrl } from './work-playback'
import { createWorkPlayer } from './work-player'

function makeVideo() {
  return Object.assign(new EventTarget(), {
    src: '', paused: false, currentTime: 0,
    canPlayType: () => 'probably',
    play: vi.fn(async () => {}),
    pause: vi.fn(), load: vi.fn(), removeAttribute: vi.fn(),
  }) as unknown as HTMLVideoElement
}

describe('作品播放', () => {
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
})
