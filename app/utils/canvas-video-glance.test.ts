import { describe, expect, it } from 'vitest'
import { glanceVideo, videoGlanceNote } from './canvas-video-glance'

describe('videoGlanceNote', () => {
  it('按时间顺序列出关键帧', () => {
    const note = videoGlanceNote('原片.mp4', 12.2, [
      { startSec: 0, endSec: 6 },
      { startSec: 6, endSec: 12 },
    ])
    expect(note).toContain('原片.mp4')
    expect(note).toContain('约 12 秒')
    expect(note).toContain('1. 0–6 秒')
    expect(note).toContain('2. 6–12 秒')
    expect(note).toContain('不是完整分镜')
  })
})

describe('glanceVideo', () => {
  it('上传成功的帧按顺序交出去', async () => {
    const glance = await glanceVideo({
      src: 'https://cdn.example.com/a.mp4',
      name: '参考',
      maxFrames: 2,
      durationOf: async () => 8,
      capture: async () => ({ blob: new Blob(['x'], { type: 'image/jpeg' }) }),
      upload: async (_file, index) => 10 + index,
    })
    expect(glance?.imageIds).toEqual([11, 12])
    expect(glance?.note).toContain('参考')
  })

  it('一帧都传不上就返回空', async () => {
    const glance = await glanceVideo({
      src: 'https://cdn.example.com/a.mp4',
      durationOf: async () => 4,
      capture: async () => {
        throw new Error('cors')
      },
      upload: async () => 1,
    })
    expect(glance).toBeNull()
  })
})
