import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { CanvasFlowNode } from '~/utils/canvas-group'
import type { Asset } from '~/types/creative'
import { useCanvasTimeline, type TimelineResource } from './useCanvasTimeline'

const hold = vi.hoisted(() => vi.fn())
vi.mock('./useCanvasAssetSource', () => ({ useCanvasAssetSource: () => ({ hold }) }))
vi.mock('~/utils/canvas-video-frame', () => ({ probeMediaDuration: async () => 10 }))

afterEach(() => {
  hold.mockReset()
  vi.unstubAllGlobals()
})

async function append(inputs: TimelineResource[]) {
  vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
  const commit = vi.fn()
  const notify = vi.fn()
  const link = vi.fn()
  const app = createSSRApp({
    async setup() {
      const editor = useCanvasTimeline({
        names: {} as Parameters<typeof useCanvasTimeline>[0]['names'],
        find: () => ({ id: 't', data: { kind: 'timeline' } } as CanvasFlowNode),
        blocked: () => false, media: () => [], subtitles: () => [],
        commit, notify, link, select: vi.fn(), transcribe: vi.fn(), render: vi.fn(),
        canUndo: ref(false), canRedo: ref(false), undo: vi.fn(), redo: vi.fn(), running: ref(false),
      })
      await editor.append('t', inputs)
      return () => null
    },
  })
  await renderToString(app)
  return { commit, notify, link }
}

describe('剪辑器批量导入', () => {
  it.each([true, false])('空时间线按最终画面时长放置音频，音频在前 %s', async (audioFirst) => {
    const audio = { nodeId: 'a', asset: { name: 'A', type: 'audio', url: 'https://example.test/a.mp3' } }
    const image = { nodeId: 'i', asset: { name: 'I', type: 'image', url: '/upload/i.png' } }
    const { commit, notify, link } = await append(audioFirst ? [audio, image, image] : [image, image, audio])
    expect(hold).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
    expect(commit).toHaveBeenCalledOnce()
    expect(commit.mock.calls[0]?.[1]).toHaveLength(2)
    expect(commit.mock.calls[0]?.[2]).toMatchObject([{ kind: 'sound', at: 0, length: 6, duration: 10 }])
    expect(link).toHaveBeenCalledWith('a', 't')
  })

  const libraryImage = (id: number): TimelineResource => ({
    fromLibrary: true, asset: { id, name: 'I', type: 'image', url: '/upload/i.png' } as Asset,
  })
  it('资产库按选择顺序暂存并添加，不创建画布连线', async () => {
    hold.mockResolvedValue(true)
    const { commit, link } = await append([libraryImage(8), libraryImage(3)])
    expect(hold).toHaveBeenCalledWith([8, 3])
    expect(commit.mock.calls[0]?.[1]).toMatchObject([{ assetId: 8 }, { assetId: 3 }])
    expect(link).not.toHaveBeenCalled()
  })
  it('资产库素材暂存失败时不写入时间轴', async () => {
    hold.mockResolvedValue(false)
    const { commit } = await append([libraryImage(8)])
    expect(hold).toHaveBeenCalledWith([8])
    expect(commit).not.toHaveBeenCalled()
  })
})
