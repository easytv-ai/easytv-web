import { beforeEach, describe, expect, it, vi } from 'vitest'
import { browserFrameAsset } from './browser-frame'

const media = vi.hoisted(() => ({
  get: vi.fn(),
  upload: vi.fn(async () => ({ success: true, data: { id: 31 } })),
  capture: vi.fn(async () => ({ width: 1280, height: 720, blob: new Blob(['tail']) })),
  fit: vi.fn(async () => new Blob(['fit'])),
}))

vi.mock('~/api/asset', () => ({ default: media }))
vi.mock('./canvas-video-frame', () => ({ captureVideoFrame: media.capture }))
vi.mock('./canvas-image-edit', () => ({ fitVideoFrame: media.fit }))

describe('工作室镜头衔接', () => {
  beforeEach(() => vi.clearAllMocks())

  it('上一镜先取实际末帧，再按下一镜需要的尺寸上传一张图', async () => {
    media.get.mockResolvedValueOnce({ success: true, data: { type: 'video', url: 'prev.mp4' } })
    expect(await browserFrameAsset(12, { width: 720, height: 1280 }, 42, () => true)).toBe(31)
    expect(media.capture).toHaveBeenCalledWith('prev.mp4', Infinity)
    expect(media.fit).toHaveBeenCalledWith(expect.stringMatching(/^blob:/), 720, 1280)
    expect(media.upload).toHaveBeenCalledExactlyOnceWith(expect.any(File), { canvasId: 42 }, 'media')
  })

  it('已适配的分镜原图直接复用，缺少尺寸记录则生成已知规格的图片', async () => {
    const target = { width: 720, height: 1280 }
    media.get.mockResolvedValueOnce({ success: true, data: { type: 'image', url: 'frame.jpg', ...target } })
      .mockResolvedValueOnce({ success: true, data: { type: 'image', url: 'frame.jpg' } })
    expect(await browserFrameAsset(8, target, 42, () => true)).toBe(8)
    expect(media.upload).not.toHaveBeenCalled()
    expect(await browserFrameAsset(9, target, 42, () => true)).toBe(31)
    expect(media.fit).toHaveBeenCalledWith('frame.jpg', 720, 1280)
    expect(media.capture).not.toHaveBeenCalled()
  })

  it('取帧期间批次失效，停止上传', async () => {
    let active = true
    media.get.mockResolvedValueOnce({ success: true, data: { type: 'video', url: 'prev.mp4' } })
    media.capture.mockImplementationOnce(async () => {
      active = false
      return { width: 1280, height: 720, blob: new Blob(['tail']) }
    })
    expect(await browserFrameAsset(12, null, 42, () => active)).toBe(0)
    expect(media.upload).not.toHaveBeenCalled()
  })
})
