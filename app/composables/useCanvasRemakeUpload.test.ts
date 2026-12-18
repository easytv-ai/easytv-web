import { effectScope } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stashRemakeDraft, takeRemakeDraft, type RemakeDraft } from '~/utils/remake-source'
import type { Asset } from '~/types/creative'
import { useCanvasRemakeUpload } from './useCanvasRemakeUpload'

const upload = vi.hoisted(() => vi.fn())
vi.mock('~/api/asset', () => ({ default: { upload } }))

function draft(): RemakeDraft {
  return {
    versions: 3, width: 720, height: 1280, duration: 6, analysisPoints: 4,
    media: { video: new File(['1234'], 'test.mp4'), role: new File(['12'], 'role.png') },
    options: { direction: '换主角', videoModel: 'video', visionModel: 'vision', resolution: '720p' },
  }
}
const video = { id: 1, type: 'video', url: '/videos/a.mp4', name: 'a.mp4' } as Asset
const role = { id: 2, type: 'image', url: '/images/b.png', name: 'b.png' } as Asset

afterEach(() => {
  upload.mockReset()
  vi.restoreAllMocks()
})

describe('画布复刻素材交接', () => {
  it('首页只交接文件，画布只能凭本次入口接收一次', () => {
    const input = draft()
    const id = stashRemakeDraft(input)
    expect(takeRemakeDraft('other')).toBeNull()
    expect(takeRemakeDraft(id)).toBe(input)
    expect(takeRemakeDraft(id)).toBeNull()
    expect(upload).not.toHaveBeenCalled()
  })

  it('本地预览与参考图重试均不上传原片，按需上传复用同一请求', async () => {
    const scope = effectScope()
    const state = scope.run(() => useCanvasRemakeUpload(key => key))!
    const ready = vi.fn()
    const release = vi.spyOn(URL, 'revokeObjectURL')
    const media = draft().media
    state.attach('group', media.video as File)
    const preview = state.preview('group')
    expect(preview).toMatch(/^blob:/)
    expect(upload).not.toHaveBeenCalled()
    upload.mockResolvedValueOnce({ success: false, message: '图片失败' })
    state.startPictures(media, ready)
    await vi.waitFor(() => expect(state.pictureError.value).toBe('图片失败'))
    expect(ready).not.toHaveBeenCalled()
    upload.mockResolvedValueOnce({ success: true, data: role })
    await Promise.all([state.retry(), state.retry()])
    expect(ready).toHaveBeenCalledOnce()
    expect(ready.mock.calls[0]![0].role.assetId).toBe(2)
    expect(upload.mock.calls.map(([file]) => file.name)).toEqual(['role.png', 'role.png'])
    upload.mockResolvedValueOnce({ success: true, data: video })
    const first = state.ensureVideo('group')
    expect(state.ensureVideo('group')).toBe(first)
    expect(await first).toBe(video)
    expect(await state.ensureVideo('group')).toBe(video)
    expect(upload).toHaveBeenCalledTimes(3)
    scope.stop()
    expect(release).toHaveBeenCalledWith(preview)
    expect(state.preview('group')).toBe('')
  })

  it('资产库素材直接复用，离开画布后忽略迟到的图片', async () => {
    const scope = effectScope()
    const state = scope.run(() => useCanvasRemakeUpload(key => key))!
    const ready = vi.fn()
    state.startPictures({ video, role }, ready)
    await vi.waitFor(() => expect(state.uploading.value).toBe(false))
    expect(upload).not.toHaveBeenCalled()
    upload.mockResolvedValue({ success: true, data: role })
    state.startPictures(draft().media, ready)
    scope.stop()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(ready).toHaveBeenCalledOnce()
  })
})
