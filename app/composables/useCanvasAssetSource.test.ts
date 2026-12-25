import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import assetApi from '~/api/asset'
import taskApi from '~/api/task'
import { canvasAssetSessionKey, firstCanvasSave, prepareCanvasFrames, useCanvasAssetSource } from './useCanvasAssetSource'
import { useCanvasAssetSession } from './useCanvasAssetSession'

vi.mock('~/api/asset', () => ({ default: { upload: vi.fn(), hold: vi.fn(), get: vi.fn() } }))
vi.mock('~/utils/canvas-image-edit', async importOriginal => ({
  ...await importOriginal<typeof import('~/utils/canvas-image-edit')>(),
  fitVideoFrame: async () => new Blob(['fit'], { type: 'image/jpeg' }),
}))
vi.mock('~/api/task', () => ({ default: { create: vi.fn() } }))
vi.mock('~/api/media', () => ({ default: { create: vi.fn() } }))
vi.mock('./useStudioRemovalScope', () => ({ useStudioRemovalScope: () => () => ({ valid: () => true }) }))

afterEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('画布素材来源', () => {
  it('多版视频按输出尺寸复用适配后的首帧，保留原节点和普通参考图', async () => {
    const source = { id: 8, url: 'https://example.org/source.jpg', width: 512, height: 512 }
    vi.mocked(assetApi.get).mockResolvedValue({ success: true, data: source as any })
    vi.mocked(assetApi.upload).mockResolvedValueOnce({ success: true, data: { id: 9 } as any })
      .mockResolvedValueOnce({ success: true, data: { id: 10 } as any })
    const inputs = [{ asset_id: 8, role: 'first_frame' }, { asset_id: 11, role: 'reference_image' }]
    const items = ['16:9', '16:9', '9:16'].map(ratio => ({
      type: 'video' as const, model: 'fit', prompt: '', params: { resolution: '720p', ratio }, inputs,
    }))
    const result = await prepareCanvasFrames(items, [{ model: 'fit', frame_match: 1 }], 37, () => true)
    expect(result.data?.map(item => item.inputs.map(input => input.asset_id))).toEqual([[9, 11], [9, 11], [10, 11]])
    expect(assetApi.upload).toHaveBeenCalledTimes(2)
    expect(assetApi.upload).toHaveBeenCalledWith(expect.any(File), { canvasId: 37 }, 'media')
    expect(inputs[0]?.asset_id).toBe(8)
  })

  it('适配中切换画布不再上传或提交', async () => {
    vi.mocked(assetApi.get).mockResolvedValueOnce({ success: true, data: { url: 'https://example.org/source.jpg' } as any })
    const result = await prepareCanvasFrames([{
      type: 'video', model: 'fit', prompt: '', params: { resolution: '720p' }, inputs: [{ asset_id: 8, role: 'first_frame' }],
    }], [{ model: 'fit', frame_match: 1 }], 37, () => false)
    expect(result.success).toBe(false)
    expect(assetApi.upload).not.toHaveBeenCalled()
  })

  it('上传和生成同时开始，共用一次首存并绑定真实画布 ID', async () => {
    let id = 0
    const save = vi.fn(async () => { await Promise.resolve(); id = 37 })
    const ensure = firstCanvasSave(() => id, save, () => true)
    const app = createSSRApp({}).provide(canvasAssetSessionKey, { ensure, hold: vi.fn(), imported: vi.fn() })
    const source = app.runWithContext(() => useCanvasAssetSource())
    const file = new File(['image'], 'test.png')
    await Promise.all([source.upload(file), source.task({ type: 'image', prompt: '树', model: 'test' })])
    expect(save).toHaveBeenCalledOnce()
    expect(assetApi.upload).toHaveBeenCalledWith(file, { canvasId: 37 })
    expect(taskApi.create).toHaveBeenCalledWith(expect.objectContaining({ canvas_id: 37 }))
  })

  it('首存失败或跨空间切换时不退化为无项目上传，也不提交生成任务', async () => {
    let valid = true
    let id = 0
    const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockImplementationOnce(async () => {
      id = 37
      valid = false
    })
    const ensure = firstCanvasSave(() => id, save, () => valid)
    const app = createSSRApp({}).provide(canvasAssetSessionKey, { ensure, hold: vi.fn(), imported: vi.fn() })
    const source = app.runWithContext(() => useCanvasAssetSource())
    expect((await source.upload(new File([], 'test.png'))).success).toBe(false)
    expect((await source.task({ type: 'image', prompt: '树', model: 'test' })).success).toBe(false)
    expect(assetApi.upload).not.toHaveBeenCalled()
    expect(taskApi.create).not.toHaveBeenCalled()
  })

  it('临时引用按 200 项分批，仅续租画布上仍未保存的素材，缺失时不接受引入', async () => {
    vi.useFakeTimers()
    const hold = vi.mocked(assetApi.hold).mockResolvedValue({ success: true, data: { missing: [] } })
    const warn = vi.fn()
    let session!: ReturnType<typeof useCanvasAssetSession>
    await renderToString(createSSRApp({
      setup() {
        session = useCanvasAssetSession({ id: () => 9, valid: () => true, save: vi.fn(), references: () => [4, 7], warn })
        return () => null
      },
    }))
    const ids = Array.from({ length: 201 }, (_, i) => i + 1)
    expect(await session.hold([...ids, 201])).toBe(true)
    expect(hold.mock.calls.map(([rows]) => rows.length)).toEqual([200, 1])
    session.saved([7])
    await vi.advanceTimersByTimeAsync(300000)
    expect(hold).toHaveBeenLastCalledWith([4], 9)
    session.saved([4])
    await vi.advanceTimersByTimeAsync(300000)
    expect(hold).toHaveBeenCalledTimes(3)
    hold.mockResolvedValueOnce({ success: true, data: { missing: [8] } })
    expect(await session.hold([8])).toBe(false)
    expect(warn).toHaveBeenCalledOnce()
    session.reset()
  })
})
