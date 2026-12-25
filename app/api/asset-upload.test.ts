import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DIRECT_UPLOAD_THRESHOLD } from '~/utils/asset-direct-upload'
import { activeAssetUploads } from '~/utils/asset-upload-progress'
import assetApi from './asset'
import http from './http'
import { skillApi } from './skill'

vi.mock('~/utils/acceptLanguage', () => ({ resolveAcceptLanguageHeader: () => 'zh-CN' }))
vi.mock('~/utils/auth-user', () => ({
  getUserId: () => '7',
  authUserHeaders: (headers: Record<string, string>) => ({ ...headers, 'EasyTV-Team': '7' }),
}))
vi.mock('~/utils/auth-session-expired', () => ({
  isSessionExpiredResponse: (res: { statusCode: number }) => res.statusCode === 401,
  wrapIfUnauthorized: (res: unknown) => res,
}))

const requests: MockUpload[] = []
class MockUpload {
  timeout = 0
  status = 200
  response: unknown = { success: true, data: { id: 42 } }
  open = vi.fn()
  setRequestHeader = vi.fn()
  send = vi.fn((_form: FormData) => requests.push(this))
  upload = {
    onprogress: (_event: { lengthComputable: boolean, loaded: number, total: number }) => {},
    onload: () => {},
  }

  onload = () => {}
  onerror = () => {}
  ontimeout = () => {}
  onabort = () => {}
}

const file = new File(['sample'], 'clip.mp4', { type: 'video/mp4' })
const fetchMock = vi.fn()

describe('素材上传', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('tryUseNuxtApp', () => null)
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { apiBaseUrl: 'https://example.test/' } }))
    vi.stubGlobal('XMLHttpRequest', MockUpload)
    vi.stubGlobal('$fetch', fetchMock.mockReset().mockResolvedValue({ success: true }))
  })

  afterEach(() => {
    requests.length = 0
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('普通请求仍为 120 秒，后台加工文件用 600 秒但不另弹提示', async () => {
    await assetApi.get(1)
    await http.post('/other', new FormData())
    await assetApi.upload(file, undefined, 'media')
    expect(fetchMock.mock.calls.map(([, options]) => options.timeout)).toEqual([120000, 120000, 600000])
    expect(fetchMock.mock.calls[2]![1].body.get('source')).toBe('media')
    expect(fetchMock.mock.calls[2]![1].headers['Idempotency-Key']).toEqual(expect.any(String))
    expect(requests).toHaveLength(0)
    expect(activeAssetUploads.size).toBe(0)
  })

  it.each(['cover', 'skill_video', 'avatar', 'auxiliary', 'compose'] as const)('上传用途 %s 透传给服务端', async (source) => {
    await assetApi.upload(file, undefined, source)
    expect(fetchMock.mock.calls[0]![1].body.get('source')).toBe(source)
    expect(activeAssetUploads.size).toBe(0)
  })

  it('明确选择项目时上传与收录可同时传递，画布来源优先', async () => {
    const upload = assetApi.upload(file, { projectId: 5, libraryCategory: 'scene' })
    const canvas = assetApi.upload(file, { projectId: 5, canvasId: 7 })
    const first = requests[0]!.send.mock.calls[0]![0]
    expect(first.get('project_id')).toBe('5')
    expect(first.get('library_category')).toBe('scene')
    const second = requests[1]!.send.mock.calls[0]![0]
    expect(second.get('canvas_id')).toBe('7')
    expect(second.get('project_id')).toBeNull()
    requests[0]!.onload()
    requests[1]!.onload()
    await Promise.all([upload, canvas])
  })

  it('画布来源和直接收录与筛选项目分开传递', async () => {
    const canvas = assetApi.upload(file, { canvasId: 56 })
    const library = assetApi.upload(file, { libraryCategory: 'scene' })
    const first = requests[0]!.send.mock.calls[0]![0]
    const second = requests[1]!.send.mock.calls[0]![0]
    expect(first.get('canvas_id')).toBe('56')
    expect(first.get('project_id')).toBeNull()
    expect(first.get('library_category')).toBeNull()
    expect(second.get('library_category')).toBe('scene')
    expect(second.get('project_id')).toBeNull()
    expect(second.get('canvas_id')).toBeNull()
    requests[0]!.onload()
    requests[1]!.onload()
    await Promise.all([canvas, library])
  })

  it('保留表单和请求头，按字节汇报进度，发完后等服务器确认才结束', async () => {
    const result = assetApi.upload(file, 13)
    const xhr = requests[0]!
    expect(xhr.timeout).toBe(600000)
    expect(xhr.open).toHaveBeenCalledWith('POST', 'https://example.test/user/asset/upload')
    expect(xhr.setRequestHeader).toHaveBeenCalledWith('EasyTV-Team', '7')
    expect(xhr.setRequestHeader).toHaveBeenCalledWith('Accept-Language', 'zh-CN')
    const form = xhr.send.mock.calls[0]![0]
    expect(form.get('project_id')).toBe('13')
    expect(form.get('file')).toMatchObject({ name: file.name, size: file.size })
    xhr.upload.onprogress({ lengthComputable: true, loaded: 3, total: 8 })
    vi.advanceTimersByTime(500)
    expect([...activeAssetUploads.values()]).toEqual([{ name: file.name, percent: 37 }])
    xhr.upload.onload()
    vi.advanceTimersByTime(120000)
    expect([...activeAssetUploads.values()]).toEqual([{ name: file.name, percent: 100 }])
    xhr.onload()
    expect(await result).toEqual(xhr.response)
    expect(activeAssetUploads.size).toBe(0)
  })

  it('画布自己显示上传进度，等待服务器响应时也不弹全局进度条', async () => {
    const progress = vi.fn()
    const result = assetApi.upload(file, undefined, undefined, undefined, progress)
    const xhr = requests[0]!
    expect(xhr.send.mock.calls[0]![0].has('source')).toBe(false)
    xhr.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 })
    vi.advanceTimersByTime(500)
    expect(progress).toHaveBeenLastCalledWith(50)
    expect(activeAssetUploads.size).toBe(0)
    xhr.upload.onload()
    vi.advanceTimersByTime(30000)
    expect(progress).toHaveBeenLastCalledWith(100)
    expect(activeAssetUploads.size).toBe(0)
    xhr.onload()
    await result
  })

  it('同名上传互不干扰，超时、网络失败各自收起提示', async () => {
    const first = assetApi.upload(file)
    const second = assetApi.upload(file)
    vi.advanceTimersByTime(500)
    expect(activeAssetUploads.size).toBe(2)
    requests[0]!.ontimeout()
    expect(await first).toMatchObject({ success: false, message: expect.stringContaining('超时') })
    expect(activeAssetUploads.size).toBe(1)
    requests[1]!.onerror()
    expect(await second).toMatchObject({ success: false, message: expect.stringContaining('网络') })
    expect(activeAssetUploads.size).toBe(0)
  })

  it('同一文件的独立上传使用不同键，显式重试保留原键', async () => {
    const first = assetApi.upload(file)
    const second = assetApi.upload(file)
    const key = (index: number) => requests[index]!.setRequestHeader.mock.calls.find(([name]) => name === 'Idempotency-Key')?.[1]
    expect(key(0)).toBeTruthy()
    expect(key(1)).not.toBe(key(0))
    requests[0]!.onerror()
    requests[1]!.onload()
    await Promise.all([first, second])
    const retry = assetApi.upload(file, undefined, undefined, key(0))
    expect(key(2)).toBe(key(0))
    requests[2]!.onload()
    await retry
  })

  it('技能包导入复用上传进度与 600 秒限制', async () => {
    const result = skillApi.importPackage(new File(['zip'], 'skill.zip'))
    const xhr = requests[0]!
    expect(xhr.timeout).toBe(600000)
    expect(xhr.open).toHaveBeenCalledWith('POST', 'https://example.test/user/skill/import')
    expect(xhr.setRequestHeader).not.toHaveBeenCalledWith('Idempotency-Key', expect.any(String))
    vi.advanceTimersByTime(500)
    expect(activeAssetUploads.size).toBe(1)
    xhr.onload()
    await result
    expect(activeAssetUploads.size).toBe(0)
  })

  it('区分无状态码的超时、网络断开和网关超时', async () => {
    fetchMock.mockRejectedValueOnce({ cause: { name: 'TimeoutError' } })
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockRejectedValueOnce({ statusCode: 504 })
    expect(await http.get('/a')).toMatchObject({ transportError: 'timeout', message: '请求超时，请稍后重试' })
    expect(await http.get('/b')).toMatchObject({ transportError: 'network' })
    expect(await http.get('/c')).toMatchObject({ statusCode: 504, message: '网关超时，请稍后重试' })
  })

  it('快速返回的 HTTP 错误保留状态码和文案，不残留延迟提示', async () => {
    const result = assetApi.upload(file)
    const xhr = requests[0]!
    xhr.status = 413
    xhr.response = { message: '文件过大' }
    xhr.onload()
    expect(await result).toMatchObject({ success: false, statusCode: 413, message: '文件过大' })
    vi.advanceTimersByTime(500)
    expect(activeAssetUploads.size).toBe(0)
  })

  it('视频不足 64 MiB 时仍走表单上传', async () => {
    const small = new File(['clip'], 'clip.mp4', { type: 'video/mp4' })
    Object.defineProperty(small, 'size', { value: 64 * 1024 * 1024 - 1 })
    const result = assetApi.upload(small, undefined, undefined, undefined, vi.fn(), new AbortController().signal)
    expect(requests[0]!.open).toHaveBeenCalledWith('POST', 'https://example.test/user/asset/upload')
    requests[0]!.onload()
    await result
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('发布小视频时也直传 OSS，最后一片成功后进入合并阶段', async () => {
    const small = new File(['clip'], 'clip.mp4', { type: 'video/mp4' })
    fetchMock
      .mockResolvedValueOnce({ success: true, data: { enabled: false } })
      .mockResolvedValueOnce({ success: true, data: { ticket: 'ticket', part_size: 8 * 1024 * 1024, parts: [{ number: 1, url: 'https://oss.test/part1' }] } })
      .mockResolvedValueOnce({ success: true, data: { id: 9 } })
    const onFinalize = vi.fn()
    const result = assetApi.upload(small, undefined, 'upload', undefined, vi.fn(), undefined, { onFinalize })
    await vi.waitFor(() => expect(requests).toHaveLength(1))
    expect(requests[0]!.open).toHaveBeenCalledWith('PUT', 'https://oss.test/part1')
    expect(onFinalize).not.toHaveBeenCalled()
    requests[0]!.onload()
    expect(await result).toMatchObject({ success: true })
    expect(onFinalize).toHaveBeenCalledTimes(1)
    expect(onFinalize.mock.invocationCallOrder[0]!).toBeLessThan(fetchMock.mock.invocationCallOrder[2]!)
  })

  it('视频刚好 64 MiB 时无需传入取消信号即可续传，未开启续传时走原分片直传', async () => {
    const big = new File(['clip'], 'clip.mp4', { type: 'video/mp4' })
    Object.defineProperty(big, 'size', { value: DIRECT_UPLOAD_THRESHOLD })
    fetchMock
      .mockResolvedValueOnce({ success: true, data: { enabled: false } })
      .mockResolvedValueOnce({
        success: true,
        data: {
          ticket: 'ticket-1',
          part_size: DIRECT_UPLOAD_THRESHOLD,
          parts: [{ number: 1, url: 'https://oss.test/part1' }],
        },
      })
      .mockResolvedValueOnce({ success: true, data: { id: 9, url: 'https://cdn.example/a.mp4' } })
    const progress = vi.fn()
    const result = assetApi.upload(big, { canvasId: 56 }, undefined, undefined, progress)
    await vi.waitFor(() => expect(requests).toHaveLength(1))
    expect(fetchMock.mock.calls[0]![0]).toBe('https://example.test/user/asset/multipart/init')
    expect(fetchMock.mock.calls[1]![0]).toBe('https://example.test/user/asset/upload/init')
    expect(fetchMock.mock.calls[1]![1].body).toMatchObject({
      filename: 'clip.mp4',
      size: DIRECT_UPLOAD_THRESHOLD,
      canvas_id: 56,
    })
    expect(requests[0]!.open).toHaveBeenCalledWith('PUT', 'https://oss.test/part1')
    requests[0]!.onload()
    expect(await result).toEqual({ success: true, data: { id: 9, url: 'https://cdn.example/a.mp4' } })
    expect(fetchMock.mock.calls[2]![0]).toBe('https://example.test/user/asset/upload/complete')
    expect(fetchMock.mock.calls[2]![1].body).toEqual({ ticket: 'ticket-1' })
    expect(fetchMock.mock.calls[2]![1].timeout).toBe(120_000)
    expect(progress).toHaveBeenCalledWith(100)
  })

  it('非视频直传合并保持原来的请求时限', async () => {
    const audio = new File(['sample'], 'audio.wav', { type: 'audio/wav' })
    Object.defineProperty(audio, 'size', { value: DIRECT_UPLOAD_THRESHOLD })
    fetchMock.mockResolvedValueOnce({
      success: true,
      data: { ticket: 'ticket-2', part_size: DIRECT_UPLOAD_THRESHOLD, parts: [{ number: 1, url: 'https://oss.test/part1' }] },
    })
    const result = assetApi.upload(audio, undefined, undefined, undefined, vi.fn())
    await vi.waitFor(() => expect(requests).toHaveLength(1))
    requests[0]!.onload()
    await result
    expect(fetchMock.mock.calls[1]![0]).toBe('https://example.test/user/asset/upload/complete')
    expect(fetchMock.mock.calls[1]![1].timeout).toBe(120_000)
  })

  it('存储不支持直传时回退到原上传接口', async () => {
    const big = new File(['clip'], 'clip.mp4', { type: 'video/mp4' })
    Object.defineProperty(big, 'size', { value: DIRECT_UPLOAD_THRESHOLD })
    fetchMock.mockResolvedValueOnce({ success: true, data: { enabled: false } })
      .mockResolvedValueOnce({ success: false, message: '当前存储不支持分片直传', data: { reason: 'direct_unavailable' } })
    const result = assetApi.upload(big, 13, undefined, undefined, vi.fn())
    await vi.waitFor(() => expect(requests).toHaveLength(1))
    expect(requests[0]!.open).toHaveBeenCalledWith('POST', 'https://example.test/user/asset/upload')
    expect(requests[0]!.send.mock.calls[0]![0].get('project_id')).toBe('13')
    requests[0]!.onload()
    await result
  })
})
