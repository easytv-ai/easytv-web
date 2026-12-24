import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EditClip } from './canvas-timeline'
import { createTimelineFrames } from './canvas-timeline-frames'

const clip: EditClip = { name: 'A', kind: 'video', url: '/a.mp4', start: 0, end: 8, duration: 8 }

function setup(limit?: number) {
  const videos: HTMLVideoElement[] = []
  vi.stubGlobal('document', {
    createElement(tag: string) {
      if (tag === 'canvas') return { getContext: () => ({ drawImage: vi.fn() }) }
      const video = {
        currentTime: 0, readyState: 2, videoWidth: 640, videoHeight: 360,
        removeAttribute: vi.fn(), load: vi.fn(),
      } as unknown as HTMLVideoElement
      videos.push(video)
      return video
    },
  })
  const { subscribe, nearest } = createTimelineFrames(limit)
  return { videos, frames: subscribe, nearest }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('剪辑时间轴缩略图', () => {
  it('节点与底部剪辑共享解码，切换视频时只能选用对应区间的完整画面', () => {
    const { frames, nearest, videos } = setup()
    const node = vi.fn()
    const dock = vi.fn()
    frames(clip.url, clip, 2, node)
    frames(clip.url, clip, 4, dock)
    const video = videos[0]!
    video.onloadeddata!(new Event('loadeddata'))
    video.onseeked!(new Event('seeked'))
    const first = nearest(clip.url, clip, 0)
    expect(first).toMatchObject({ width: 160, height: 90 })
    expect(nearest(clip.url, { ...clip, start: 3 }, 4)).toBeUndefined()
    expect(nearest('/b.mp4', clip, 0)).toBeUndefined()
    video.onseeked!(new Event('seeked'))
    expect(nearest(clip.url, clip, 5)).not.toBe(first)
    expect(nearest(clip.url, { ...clip, end: 6 }, 5)).toBe(first)
    video.onseeked!(new Event('seeked'))
    video.onseeked!(new Event('seeked'))
    expect(node).toHaveBeenCalledTimes(2)
    expect(dock).toHaveBeenCalledTimes(4)
    frames(clip.url, clip, 4, dock)
    expect(videos).toHaveLength(1)
  })

  it('首帧就绪后逐格显示，重开不解码，放大只补空格，裁剪不带入区间外的帧', () => {
    const { frames, videos } = setup()
    const painted: (number | undefined)[][] = []
    const show = (count: number, start = 0) => frames(clip.url, { ...clip, start }, count,
      cells => painted.push(cells.map(cell => cell?.time)))
    show(2)
    const video = videos[0]!
    video.onloadeddata!(new Event('loadeddata'))
    expect(painted).toHaveLength(0)
    video.onseeked!(new Event('seeked'))
    expect(painted.at(-1)).toEqual([0, undefined])
    expect(video.currentTime).toBe(6)
    video.onseeked!(new Event('seeked'))
    expect(video.load).toHaveBeenCalledOnce()
    show(2)
    expect(painted.at(-1)).toEqual([0, 6])
    expect(videos).toHaveLength(1)
    show(4)
    expect(painted.at(-1)).toEqual([0, undefined, undefined, 6])
    const zoom = videos[1]!
    zoom.onloadeddata!(new Event('loadeddata'))
    zoom.onseeked!(new Event('seeked'))
    zoom.onseeked!(new Event('seeked'))
    expect(painted.at(-1)).toEqual([0, 3, 5, 6])
    show(2, 4)
    expect(painted.at(-1)).toEqual([5, 6])
    expect(videos).toHaveLength(2)
  })

  it('相同素材共享解码，取消订阅不再绘制，切换素材不会串帧', () => {
    vi.useFakeTimers()
    const { frames, videos } = setup()
    const a = vi.fn()
    const b = vi.fn()
    const other = vi.fn()
    const cancel = frames(clip.url, clip, 2, a)
    frames(clip.url, clip, 2, b)
    expect(videos).toHaveLength(1)
    cancel!()
    vi.advanceTimersByTime(300)
    videos[0]!.onloadeddata!(new Event('loadeddata'))
    videos[0]!.onseeked!(new Event('seeked'))
    expect(a).not.toHaveBeenCalled()
    expect(b).toHaveBeenCalledOnce()
    const stop = frames('/b.mp4', clip, 2, other)
    expect(other).not.toHaveBeenCalled()
    stop!()
    vi.advanceTimersByTime(300)
    expect(videos[1]!.load).toHaveBeenCalledOnce()
    expect(videos[1]!.onloadeddata).toBeNull()
  })

  it('切换面板等布局完成后沿用正在解码的视频，保留已经显示的首帧', () => {
    vi.useFakeTimers()
    const { frames, videos } = setup()
    const stop = frames(clip.url, clip, 2, vi.fn())
    const video = videos[0]!
    video.onloadeddata!(new Event('loadeddata'))
    video.onseeked!(new Event('seeked'))
    stop!()
    vi.advanceTimersByTime(80)
    const paint = vi.fn()
    frames(clip.url, clip, 4, paint)
    expect(paint).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(300)
    expect(videos).toHaveLength(1)
    video.onseeked!(new Event('seeked'))
    expect(paint).toHaveBeenCalledTimes(2)
    expect(video.currentTime).toBe(3)
  })

  it('静态图片只解码一次，不受片段长度和显示宽度影响', () => {
    const { frames } = setup()
    const image = { naturalWidth: 480, naturalHeight: 320, onload: null as (() => void) | null }
    const load = vi.fn(function () { return image })
    vi.stubGlobal('Image', load)
    const photo = { ...clip, kind: 'image' as const, url: '/photo.jpg' }
    const paint = vi.fn()
    frames(photo.url, photo, 4, paint)
    image.onload!()
    frames(photo.url, { ...photo, end: 4 }, 6, paint)
    expect(load).toHaveBeenCalledOnce()
    expect(paint).toHaveBeenCalledTimes(2)
  })

  it('缓存满后淘汰最久未使用的帧，加载失败后可以重试', () => {
    const { frames, videos } = setup(2)
    const read = (src: string) => frames(src, clip, 1, vi.fn())
    for (const src of ['a', 'b', 'a', 'c', 'a']) {
      read(src)
      videos.at(-1)!.onloadeddata?.(new Event('loadeddata'))
      videos.at(-1)!.onseeked?.(new Event('seeked'))
    }
    expect(videos).toHaveLength(3)
    read('b')
    videos[3]!.onerror!(new Event('error'))
    read('b')
    expect(videos).toHaveLength(5)
  })
})
