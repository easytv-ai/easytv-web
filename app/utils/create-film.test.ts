import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimelineInputs } from '~/types/creative'
import { renderStudioFilm, renderStudioPreview, studioTracks } from './create-film'
import { timelineArgs } from './canvas-timeline'
import { mergeVideoBlobs, mixBgmBlobs, renderTimeline } from './canvas-video-merge.ffmpeg'

vi.mock('./canvas-video-frame', () => ({
  probeMediaDuration: async (src: string) => src.includes('voice') ? 3 : 5,
}))
vi.mock('./canvas-video-merge.ffmpeg', () => ({
  mergeVideoBlobs: vi.fn(async () => new Blob(['joined'])),
  renderTimeline: vi.fn(async () => new Blob(['rendered'])),
  mixBgmBlobs: vi.fn(async () => new Blob(['mixed'])),
}))

function inputs(): TimelineInputs {
  return {
    timeline: { aspect: '9:16', voice: true, subtitles: true, bgm_volume: 0, lang: '', bgm_asset_id: 0, resolution: '1080p', clips: [] },
    bgm_url: 'bgm', watermark: false, subtitle_text: '',
    clips: [
      { node_id: 'v1', asset_id: 9, url: 'candidate', duration: 0, in: 1, out: 2, text: 'a', voice_url: 'voice', orig_volume: 0, voice_volume: 0.6 },
      { node_id: 'v1', asset_id: 9, url: 'candidate', duration: 5, in: 2, out: 4, text: '', orig_volume: 0.3 },
    ],
  }
}

describe('工作室浏览器合成', () => {
  beforeEach(() => vi.clearAllMocks())

  it('正式成片按提供的顺序合并，有水印时按画幅渲染', async () => {
    const clips = ['b', 'a'].map(id => ({ id, url: id, seconds: 5 }))
    const report = vi.fn()
    await renderStudioFilm(clips, '16:9', false, report)
    expect(mergeVideoBlobs).toHaveBeenCalledWith(['b', 'a'], report)
    await renderStudioFilm(clips, '9:16', true, report)
    expect(renderTimeline).toHaveBeenCalledWith(expect.any(Array), report,
      [expect.objectContaining({ watermark: true, length: 10 })], { width: 720, height: 1280 })
  })

  it('重复片段保留各自出入点和音量，配音延长时冻结出点，不多取原片', async () => {
    const { clips, layers, total } = await studioTracks(inputs())
    expect(total).toBeCloseTo(5.45)
    expect(clips[0]).toMatchObject({ start: 1, end: 4.45, freezeTail: 2.45, volume: 0 })
    expect(clips[1]).toMatchObject({ start: 2, end: 4, volume: 0.3 })
    expect(layers[0]).toMatchObject({ kind: 'sound', at: 0.15, volume: 0.6 })
    const args = timelineArgs(clips.map(clip => ({ clip, file: 'source.mp4', audio: true }))).join(' ')
    expect(args).toContain('-ss 1 -t 1.0000 -i source.mp4')
    expect(args).toContain('tpad=stop_mode=clone:stop_duration=2.4500')
  })

  it('外部字幕覆盖逐镜台词，预览固定为 480p，配乐为零时不混入', async () => {
    const input = inputs()
    input.subtitle_text = '1\n00:00:00,400 --> 00:00:01,200\nHello'
    await renderStudioPreview(input, vi.fn())
    const [, , layers, size] = vi.mocked(renderTimeline).mock.calls[0]!
    expect(size).toEqual({ width: 480, height: 854 })
    expect(layers?.filter(l => l.kind === 'caption')).toEqual([expect.objectContaining({ text: 'Hello', at: 0.4 })])
    expect(mixBgmBlobs).not.toHaveBeenCalled()
    input.timeline.bgm_volume = 0.2
    await renderStudioPreview(input, vi.fn())
    expect(mixBgmBlobs).toHaveBeenCalledOnce()
  })
})
