import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Asset } from '~/types/creative'
import { downloadAssets } from './asset-download'

const origin = 'https://studio.example'
const remote = 'https://media.example/asset.jpg?sig=test'
const fetchMock = vi.fn<typeof fetch>()
const openMock = vi.fn()
const clicks: string[] = []

function asset(name: string, url = remote) {
  return { id: 1, type: 'image', name, url, mime: 'image/jpeg' } as Asset
}

beforeEach(() => {
  clicks.length = 0
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('window', { location: { origin }, open: openMock })
  vi.stubGlobal('document', {
    createElement: () => ({ download: '', click() { clicks.push(this.download) } }),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
  fetchMock.mockReset()
  openMock.mockReset()
})

describe('asset downloads', () => {
  it('uses browser downloads on the same origin and disambiguates file names', async () => {
    const onProgress = vi.fn()
    const url = origin + '/image'
    const result = await downloadAssets([
      asset('A/B', url), asset('a:b.jpg', url), asset('aux.png', url), asset('..', url),
    ], onProgress)
    expect(clicks).toEqual(['A_B.jpg', 'a_b (1).jpg', '_aux.png', 'asset-1.jpg'])
    expect(result).toEqual({ failed: 0, opened: 0 })
    expect(onProgress.mock.calls.flat()).toEqual([1, 2, 3, 4])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uses the media proxy after a CORS failure and releases each blob URL', async () => {
    vi.useFakeTimers()
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:one')
    fetchMock.mockRejectedValueOnce(new TypeError('CORS')).mockResolvedValueOnce(new Response('image'))
    const result = downloadAssets([asset('photo')])
    await vi.runAllTimersAsync()
    expect(await result).toEqual({ failed: 0, opened: 0 })
    expect(fetchMock).toHaveBeenLastCalledWith('/api/canvas-media?url=' + encodeURIComponent(remote))
    expect(clicks).toEqual(['photo.jpg'])
    expect(revoke).toHaveBeenCalledWith('blob:one')
  })

  it('only uses media extensions for names from shared assets', async () => {
    await downloadAssets([
      asset('poster.exe', origin + '/asset.jpg'),
      asset('poster', origin + '/asset.html'),
      { ...asset('file.cmd', origin + '/binary'), mime: 'application/octet-stream' },
    ])
    expect(clicks).toEqual(['poster.exe.jpg', 'poster.jpg', 'file.cmd.bin'])
  })

  it('opens the original only for a single unavailable item, never fans out tabs', async () => {
    const opened = { opener: {} }
    openMock.mockReturnValue(opened)
    fetchMock.mockRejectedValue(new TypeError('network'))
    const file = asset('A')
    expect(await downloadAssets([file])).toEqual({ failed: 0, opened: 1 })
    expect(opened.opener).toBeNull()
    expect(await downloadAssets([file, file, asset('invalid', 'javascript:void(0)')])).toEqual({ failed: 3, opened: 0 })
    expect(openMock).toHaveBeenCalledTimes(1)
  })

  it('streams one file at a time to a picked directory, skipping existing files', async () => {
    const written: string[] = []
    const getFileHandle = vi.fn(async (name: string, opts?: { create: boolean }) => {
      if (!opts?.create && name !== 'test.jpg')
        throw new DOMException('missing', 'NotFoundError')
      return {
        createWritable: async () => new WritableStream({ close: () => { written.push(name) } }),
      }
    })
    Object.assign(window, { showDirectoryPicker: async () => ({ getFileHandle }) })
    fetchMock.mockRejectedValueOnce(new TypeError('CORS')).mockResolvedValueOnce(new Response('first'))
      .mockImplementationOnce(async () => {
        expect(written).toEqual(['test (1).jpg'])
        return new Response('second')
      })
    const result = await downloadAssets([asset('test.jpg'), asset('test')])
    expect(written).toEqual(['test (1).jpg', 'test (2).jpg'])
    expect(result).toEqual({ failed: 0, opened: 0 })
    expect(clicks).toEqual([])
  })

  it('does not fetch or retry when the user cancels the directory picker', async () => {
    const abort = new DOMException('cancel', 'AbortError')
    Object.assign(window, { showDirectoryPicker: vi.fn().mockRejectedValue(abort) })
    await expect(downloadAssets([asset('A'), asset('B')])).rejects.toBe(abort)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
