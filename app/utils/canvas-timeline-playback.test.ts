import { afterEach, describe, expect, it, vi } from 'vitest'
import { arrangeClips, type EditClip } from './canvas-timeline'
import { audioSlice, TimelinePlayback } from './canvas-timeline-playback'

const decoder = vi.hoisted(() => ({
  open: vi.fn(),
  close: vi.fn(),
  wait: Promise.resolve(),
}))

vi.mock('mediabunny', () => ({
  MP4: {}, QTFF: {}, WEBM: {}, MATROSKA: {},
  UrlSource: class {
    constructor(public url: string) {}
  },
  Input: class {
    constructor(private options: { source: { url: string } }) {
      decoder.open(options.source.url)
    }

    getPrimaryVideoTrack() { return this.options.source }
    getPrimaryAudioTrack() { return this.options.source }
    dispose() {}
  },
  VideoSampleSink: class {
    async *samples() {
      yield { timestamp: 0, close: decoder.close, drawWithFit: vi.fn() }
    }
  },
  AudioBufferSink: class {
    constructor(private track: { url: string }) {}
    async *buffers() {
      if (this.track.url.endsWith('/b')) await decoder.wait
      yield { timestamp: 0, duration: 1, buffer: {} }
    }
  },
}))

const clips: EditClip[] = ['a', 'b', 'c'].map(name => ({
  kind: 'video', name, url: 'https://example.test/' + name, start: 0.125, end: 0.625, duration: 1,
}))

function setup() {
  vi.stubGlobal('location', { origin: 'https://example.test' })
  vi.stubGlobal('HTMLImageElement', class {})
  const start = vi.fn()
  const stop = vi.fn()
  const context = {
    currentTime: 3,
    createGain: () => ({ context, gain: {}, connect: vi.fn(), disconnect: vi.fn() }),
    createBufferSource: () => ({ start, stop, connect: vi.fn() }),
  }
  const canvas = { getContext: () => ({ fillRect: vi.fn() }) } as unknown as HTMLCanvasElement
  const playback = new TimelinePlayback(clips, 0)
  const tick = (time: number) => {
    context.currentTime = time
    return playback.tick(context as unknown as AudioContext, false, canvas, canvas)
  }
  return { start, stop, playback, tick }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  decoder.wait = Promise.resolve()
})

describe('画布时间线实时预览', () => {
  it('跨入点的数据保留首个有效采样，尾包在出点截断', () => {
    const item = arrangeClips(clips).items[1]!
    expect(audioSlice(item, { timestamp: 0, duration: 0.25 }, 0.5))
      .toEqual({ start: 0.5, offset: 0.125, duration: 0.125 })
    expect(audioSlice(item, { timestamp: 0.5, duration: 0.25 }, 0.5))
      .toEqual({ start: 0.875, offset: 0, duration: 0.125 })
    expect(audioSlice(item, { timestamp: 0, duration: 0.125 }, 0.5)).toBeUndefined()
  })

  it('只预读当前和下一段，换段前已经在同一时钟排好原声，暂停释放资源', async () => {
    const { start, stop, playback, tick } = setup()
    await vi.waitFor(() => expect(tick(3)?.waiting).toBe(false))
    expect(decoder.open).toHaveBeenCalledTimes(2)
    expect(start.mock.calls).toEqual([[3.025, 0.125, 0.5], [3.525, 0.125, 0.5]])
    tick(3.54)
    expect(decoder.open).toHaveBeenCalledTimes(3)
    expect(decoder.close).toHaveBeenCalledTimes(1)
    playback.dispose()
    expect(stop).toHaveBeenCalledTimes(2)
  })

  it('下一段加载过慢时停在切点，恢复后仍从完整入点开始', async () => {
    let resume!: () => void
    decoder.wait = new Promise<void>((resolve) => { resume = resolve })
    const { start, playback, tick } = setup()
    await vi.waitFor(() => expect(tick(3)?.waiting).toBe(false))
    expect(start).toHaveBeenCalledTimes(1)
    expect(tick(4)).toMatchObject({ time: 0.5, waiting: true })
    resume()
    await vi.waitFor(() => expect(tick(5)?.waiting).toBe(false))
    expect(start.mock.calls[1]).toEqual([5.025, 0.125, 0.5])
    playback.dispose()
  })
})
