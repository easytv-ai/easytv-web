import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { multipartMime, uploadMultipart } from './asset-multipart'

const api = vi.hoisted(() => ({ post: vi.fn(), owner: '7' }))
vi.mock('~/api/http', () => ({ default: { post: api.post } }))
vi.mock('~/utils/auth-user', () => ({ getUserId: () => api.owner }))
vi.mock('~/utils/workspace', () => ({ readWorkspaceTeamId: () => 2 }))

const put = vi.fn()
class Upload {
  upload = { onprogress: (_event: { loaded: number }) => {} }
  status = 200
  open = vi.fn()
  setRequestHeader = vi.fn()
  onload = () => {}
  onerror = () => {}

  send(blob: Blob) {
    if (put(this, blob) === false)
      return
    this.upload.onprogress({ loaded: blob.size })
    this.onload()
  }
}

const file = new File(['123456789'], 'movie.mp4')
const success = (data: unknown) => ({ success: true, data })
const init = success({ enabled: true, session_id: 'session', part_size: 4, parts: [2] })
const fallback = vi.fn()
const progress = vi.fn()
const finalize = vi.fn()
const store = new Map<string, string>()
function send(key: string, input = file, signal?: AbortSignal) {
  const form = new FormData()
  form.set('canvas_id', '15')
  return uploadMultipart(input, 'video/mp4', form, key, fallback, progress, signal, finalize)
}

describe('OSS 分片上传', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    store.clear()
    api.owner = '7'
    vi.stubGlobal('XMLHttpRequest', Upload)
    vi.stubGlobal('tryUseNuxtApp', () => null)
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key),
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    })
    api.post.mockImplementation(async (url: string, body: { part_number: number }) => {
      if (url.endsWith('/init'))
        return init
      if (url.endsWith('/part'))
        return success({ url: 'https://oss.test/' + body.part_number })
      return success({ id: 9 })
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('小文件、非视频和模型参考素材维持原上传路径', () => {
    const large = { name: 'CLIP.MOV', size: 64 * 1024 * 1024 } as File
    expect(multipartMime(file)).toBe('')
    expect(multipartMime({ ...large, size: large.size - 1 })).toBe('')
    expect(multipartMime({ ...large, name: 'clip.mp4', size: large.size + 1 })).toBe('video/mp4')
    expect(multipartMime(large, 'skill_video')).toBe('')
    expect(multipartMime(large, 'compose')).toBe('video/quicktime')
    expect(multipartMime(large, 'upload')).toBe('video/quicktime')
    expect(multipartMime({ ...large, name: 'photo.png' })).toBe('')
  })

  it('跳过已上传分片，最后一片按剩余字节上传，只在服务端确认后完成', async () => {
    expect(multipartMime(file, 'upload', true)).toBe('video/mp4')
    expect(await send('A')).toEqual(success({ id: 9 }))
    expect(finalize).toHaveBeenCalledTimes(1)
    expect(finalize.mock.invocationCallOrder[0]!).toBeGreaterThan(put.mock.invocationCallOrder.at(-1)!)
    expect(finalize.mock.invocationCallOrder[0]!).toBeLessThan(api.post.mock.invocationCallOrder.at(-1)!)
    expect(api.post.mock.calls[0]?.[1]).toMatchObject({ canvas_id: 15, upload_key: 'A', size: 9, source: 'upload' })
    // 兼容旧服务只返回首片 url，剩余分片单独签名。
    expect(api.post.mock.calls.filter(([url]) => url.endsWith('/part')).map(([, body]) => body)).toEqual([
      { session_id: 'session', part_number: 1, part_numbers: [1, 3] },
      { session_id: 'session', part_number: 3 },
    ])
    expect(put.mock.calls.map(([xhr, blob]) => [xhr.open.mock.calls[0], blob.size])).toEqual([
      [['PUT', 'https://oss.test/1'], 4],
      [['PUT', 'https://oss.test/3'], 1],
    ])
    for (const [xhr] of put.mock.calls)
      expect(xhr.setRequestHeader.mock.calls).toEqual([['Content-Type', 'application/octet-stream']])
    expect(api.post.mock.calls.at(-1)).toEqual([
      '/user/asset/multipart/complete', { session_id: 'session' }, undefined, undefined, { timeout: 120000 },
    ])
    expect(progress.mock.calls.at(-1)).toEqual([100])
    expect(progress.mock.calls.slice(0, -1).every(([n]) => n < 100)).toBe(true)
    expect(store.size).toBe(0)
    expect(fallback).not.toHaveBeenCalled()
  })

  it('256 片仅签 43 次，每批最多 6 片，上批全部完成才签下一批，最多并发 3 片', async () => {
    let active = 0
    let peak = 0
    let finished = 0
    const signedAt: number[] = []
    api.post.mockImplementation(async (url: string, body: { part_number: number, part_numbers?: number[] }) => {
      if (url.endsWith('/init'))
        return success({ enabled: true, session_id: 'session', part_size: 1, parts: [] })
      if (!url.endsWith('/part'))
        return success({ id: 11 })
      signedAt.push(finished)
      const numbers = body.part_numbers || [body.part_number]
      return success({
        url: 'https://oss.test/' + body.part_number,
        urls: Object.fromEntries(numbers.map(n => [n, 'https://oss.test/' + n])),
      })
    })
    put.mockImplementation((xhr: Upload) => {
      peak = Math.max(peak, ++active)
      queueMicrotask(() => {
        active--
        finished++
        xhr.onload()
      })
      return false
    })
    const input = new File([new Uint8Array(256)], 'video.mp4')
    expect(await send('large', input)).toEqual(success({ id: 11 }))
    expect(signedAt).toEqual(Array.from({ length: 43 }, (_, i) => i * 6))
    expect(peak).toBe(3)
    expect(put.mock.calls.map(([xhr]) => xhr.open.mock.calls[0][1])).toEqual(
      Array.from({ length: 256 }, (_, i) => 'https://oss.test/' + (i + 1)),
    )
  })

  it('批签后某一片 PUT 失败，只重新签名并发送失败的分片', async () => {
    api.post.mockResolvedValueOnce(init)
      .mockResolvedValueOnce(success({ url: 'first', urls: { 1: 'first', 3: 'expired' } }))
      .mockResolvedValueOnce(success({ url: 'renewed' }))
    put.mockImplementation((xhr: Upload) => {
      if (xhr.open.mock.calls[0]?.[1] === 'expired')
        xhr.status = 403
    })
    expect(await send('retry')).toEqual(success({ id: 9 }))
    expect(api.post.mock.calls.filter(([url]) => url.endsWith('/part')).map(([, body]) => body)).toEqual([
      { session_id: 'session', part_number: 1, part_numbers: [1, 3] },
      { session_id: 'session', part_number: 3 },
    ])
    expect(put.mock.calls.map(([xhr]) => xhr.open.mock.calls[0][1])).toEqual(['first', 'expired', 'renewed'])
  })

  it('OSS 连续网络错误提示检查访问来源，保留续传键，不提交合并或回退重传', async () => {
    put.mockImplementation((xhr: Upload) => {
      xhr.onerror()
      return false
    })
    expect(await send('network')).toMatchObject({ success: false, message: expect.stringContaining('跨域') })
    expect([...store.values()]).toEqual(['network'])
    expect(api.post.mock.calls.some(([url]) => url.endsWith('/complete'))).toBe(false)
    expect(fallback).not.toHaveBeenCalled()
  })

  it('上次合并响应丢失后，重选同一文件复用请求键，内容不同的同名文件分开处理', async () => {
    api.post.mockResolvedValueOnce(init).mockResolvedValueOnce(success({ url: 'https://oss.test/1' }))
      .mockResolvedValueOnce(success({ url: 'https://oss.test/3' })).mockResolvedValueOnce({ success: false })
    expect((await send('first')).success).toBe(false)
    expect(store.size).toBe(1)
    await send('other', new File(['123446789'], file.name))
    api.post.mockResolvedValueOnce(success({ enabled: true, asset: { id: 10 } }))
    expect(await send('retry')).toEqual(success({ id: 10 }))
    expect(api.post.mock.calls.filter(([url]) => url.endsWith('/init')).map(([, body]) => body.upload_key))
      .toEqual(['first', 'other', 'first'])
    expect(store.size).toBe(0)
  })

  it('分片失败重新签名，禁止在未上传完时合并或改走代理', async () => {
    put.mockImplementation((xhr: Upload) => {
      if (xhr.open.mock.calls[0]?.[1] === 'https://oss.test/1')
        xhr.status = 403
    })
    expect((await send('A')).success).toBe(false)
    expect(api.post.mock.calls.filter(([, body]) => body.part_number === 1)).toHaveLength(3)
    expect(api.post.mock.calls.some(([url]) => url.endsWith('/complete'))).toBe(false)
    expect(fallback).not.toHaveBeenCalled()
  })

  it('仅能力未开启或旧接口缺失时回退，权限失败不回退', async () => {
    fallback.mockResolvedValue(success({ id: 22 }))
    api.post.mockResolvedValueOnce(success({ enabled: false })).mockResolvedValueOnce({ statusCode: 404 })
      .mockResolvedValueOnce({ statusCode: 403, success: false })
    expect(await send('A')).toEqual(success({ id: 22 }))
    expect(await send('B')).toEqual(success({ id: 22 }))
    expect(store.size).toBe(0)
    expect((await send('C')).success).toBe(false)
    expect(fallback).toHaveBeenCalledTimes(2)
    expect(put).not.toHaveBeenCalled()
  })

  it('首次初始化和过期重建前都保存请求键，响应丢失时仍能续传', async () => {
    const lost = { success: false, transportError: 'network' }
    api.post.mockResolvedValueOnce(lost)
    await send('original')
    expect([...store.values()]).toEqual(['original'])
    api.post.mockResolvedValueOnce(success({ enabled: true, expired: true })).mockResolvedValueOnce(lost)
    await send('next')
    const renewed = api.post.mock.calls[2]?.[1].upload_key
    expect(renewed).not.toBe('original')
    expect([...store.values()]).toEqual([renewed])
    api.post.mockResolvedValueOnce(success({ enabled: true, asset: { id: 44 } }))
    expect(await send('last')).toEqual(success({ id: 44 }))
    expect(api.post.mock.calls[3]?.[1].upload_key).toBe(renewed)
    expect(store.size).toBe(0)
  })

  const merging = success({ enabled: true, session_id: 'session', processing: true, parts: [] })
  const uploaded = success({ ...init.data as Record<string, unknown>, parts: [1, 2, 3] })

  it.each([{ transportError: 'network' }, { transportError: 'timeout' }, { statusCode: 502 }, { statusCode: 504 }])('合并响应丢失 %o，按原键退避轮询直到资产可用', async (failure) => {
    vi.useFakeTimers()
    api.post.mockResolvedValueOnce(uploaded).mockResolvedValueOnce({ success: false, ...failure })
      .mockResolvedValueOnce(merging).mockResolvedValueOnce(success({ enabled: true, asset: { id: 45 } }))
    const pending = send('same-key')
    await vi.waitFor(() => expect(api.post).toHaveBeenCalledTimes(2))
    await vi.advanceTimersByTimeAsync(4900)
    expect(api.post).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(100)
    expect(api.post).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(10000)
    expect(await pending).toEqual(success({ id: 45 }))
    expect(api.post.mock.calls.slice(2).map(([url, body]) => [url, body.upload_key])).toEqual([
      ['/user/asset/multipart/init', 'same-key'],
      ['/user/asset/multipart/init', 'same-key'],
    ])
    expect(put).not.toHaveBeenCalled()
    expect(store.size).toBe(0)
  })

  it('重选时已有合并任务，等服务端释放后最多再发两次合并', async () => {
    vi.useFakeTimers()
    const timeout = { success: false, statusCode: 504 }
    api.post.mockResolvedValueOnce(merging).mockResolvedValueOnce(uploaded).mockResolvedValueOnce(timeout)
      .mockResolvedValueOnce(uploaded).mockResolvedValueOnce(timeout).mockResolvedValueOnce(uploaded)
    const pending = send('resume')
    await vi.waitFor(() => expect(api.post).toHaveBeenCalledTimes(1))
    await vi.advanceTimersByTimeAsync(35000)
    expect((await pending).success).toBe(false)
    expect(api.post.mock.calls.filter(([url]) => url.endsWith('/complete'))).toHaveLength(2)
    expect(put).not.toHaveBeenCalled()
    expect(store.size).toBe(1)
  })

  it('取消等待时停止轮询，但不撤销已提交的云端任务', async () => {
    vi.useFakeTimers()
    api.post.mockResolvedValueOnce(merging)
    const controller = new AbortController()
    const pending = send('resume', file, controller.signal)
    await vi.waitFor(() => expect(api.post).toHaveBeenCalledOnce())
    controller.abort()
    expect((await pending).success).toBe(false)
    await vi.advanceTimersByTimeAsync(30000)
    expect(api.post).toHaveBeenCalledOnce()
    expect(store.size).toBe(1)
  })

  it('会话过期换新键，账号变化立即停止', async () => {
    api.post.mockResolvedValueOnce(success({ enabled: true, expired: true }))
    await send('old')
    expect(api.post.mock.calls[1]?.[1].upload_key).not.toBe('old')
    api.post.mockImplementationOnce(() => {
      api.owner = '8'
      return init
    })
    put.mockClear()
    expect((await send('switch')).success).toBe(false)
    expect(put).not.toHaveBeenCalled()
  })
})
