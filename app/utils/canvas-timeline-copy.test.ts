import { describe, expect, it } from 'vitest'
import { timelineArgs, type EditClip, type EditLayer } from './canvas-timeline'
import { canCopyTimelineVideo, timelineCopyPlan, validTimelineCopy, type TimelineStream } from './canvas-timeline-copy'

const clip: EditClip = { kind: 'video', name: 'A', url: 'a.mp4', start: 0, end: 2, duration: 2 }
const video: TimelineStream = {
  codec_type: 'video', codec_name: 'h264', codec_tag_string: 'avc1', extradata: 'avc-config',
  width: 1280, height: 720, pix_fmt: 'yuv420p', field_order: 'progressive', sample_aspect_ratio: '1:1',
  start_time: '0', duration: '2', time_base: '1/15360', nb_frames: '60', avg_frame_rate: '30/1', r_frame_rate: '30/1',
}
const audio: TimelineStream = {
  codec_type: 'audio', codec_name: 'aac', extradata: 'aac-config', time_base: '1/44100',
  start_time: '0', duration: '2', sample_rate: '44100', channel_layout: 'stereo',
}
const input = { clip, file: 'input-0.mp4', streams: [video, audio], audio: true }
const sound: EditLayer = { id: 's', kind: 'sound', at: 1, length: 2, duration: 2, name: 'voice', source: { url: 'voice.wav' }, volume: 0.5 }

describe('剪辑器快速导出', () => {
  it('保留原片顺序及重复镜头，音视频均可直接复制', () => {
    expect(canCopyTimelineVideo([clip, clip], [])).toBe(true)
    const second = { ...input, file: 'input-1.mp4' }
    expect(timelineCopyPlan([second, input, second], false)).toEqual({
      frames: 180, copyAudio: true,
      list: 'file input-1.mp4\nduration 2\nfile input-0.mp4\nduration 2\nfile input-1.mp4\nduration 2\n',
    })
  })

  it('裁剪、变更画面、转场及可见图层仍需渲染', () => {
    const edits: Partial<EditClip>[] = [
      { start: 0.1 }, { end: 1.9 }, { hidden: true }, { kind: 'image' }, { freezeTail: 0.2 },
      { brightness: 1.1 }, { transition: { type: 'fade', duration: 0.5 } },
    ]
    for (const edit of edits)
      expect(canCopyTimelineVideo([{ ...clip, ...edit }, clip], [])).toBe(false)
    expect(canCopyTimelineVideo([clip], [{ id: 't', kind: 'caption', text: 'A', style: 'boxed', at: 0, length: 1 }])).toBe(false)
    expect(canCopyTimelineVideo([clip], [{ id: 'o', kind: 'overlay', clip, x: 0, y: 0, size: 1, volume: 1, at: 0, length: 1 }])).toBe(false)
  })

  it('不接受未知信息、旋转、帧率或编码配置不一致的源文件', () => {
    const changes: Partial<TimelineStream>[] = [
      { width: 720 }, { codec_name: 'hevc' }, { avg_frame_rate: '30000/1001' }, { r_frame_rate: '60/1' },
      { side_data_list: [{ rotation: 90 }] }, { sample_aspect_ratio: '4:3' }, { extradata: 'other' },
      { time_base: '1/90000' }, { start_time: '0.5' }, { nb_frames: '59' }, { duration: '2.5' },
    ]
    for (const change of changes)
      expect(timelineCopyPlan([input, { ...input, streams: [{ ...video, ...change }] }], false)).toBeUndefined()
    expect(timelineCopyPlan([{ ...input, streams: undefined }], false)).toBeUndefined()
  })

  it('混音、静音、音量调整和缺音轨都只重做音频', () => {
    expect(canCopyTimelineVideo([clip], [sound])).toBe(true)
    for (const changed of [
      { ...input, streams: [video] }, { ...input, streams: [video, { ...audio, sample_rate: '48000' }] },
      { ...input, clip: { ...clip, muted: true } }, { ...input, clip: { ...clip, volume: 0.5 } },
    ])
      expect(timelineCopyPlan([input, changed], false)?.copyAudio).toBe(false)
    expect(timelineCopyPlan([input], true)?.copyAudio).toBe(false)
    const args = timelineArgs([input, { ...input, audio: false }], [{ layer: sound, audio: true, file: 'voice.wav' }], undefined, ['-f', 'concat', '-i', 'timeline.ffconcat']).join(' ')
    expect(args).toContain('-map 3:v:0 -map [mixed]')
    expect(args).toContain('anullsrc')
    expect(args).toContain('volume=0.5,adelay=1000|1000')
    expect(args).toContain('-c:v copy -c:a aac')
    expect(args).not.toMatch(/scale=|libx264|fps=30/)
  })

  it('即使命令成功也拒绝缺帧、无声或音画长度不符的输出', () => {
    expect(validTimelineCopy([video, audio], 60)).toBe(true)
    expect(validTimelineCopy([video, audio], 120)).toBe(false)
    expect(validTimelineCopy([video], 60)).toBe(false)
    expect(validTimelineCopy([video, { ...audio, duration: '1.9' }], 60)).toBe(false)
  })
})
