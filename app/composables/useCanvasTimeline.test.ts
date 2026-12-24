import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { CanvasFlowNode } from '~/utils/canvas-group'
import { useCanvasTimeline } from './useCanvasTimeline'

vi.mock('./useCanvasAssetSource', () => ({ useCanvasAssetSource: () => ({}) }))
vi.mock('~/utils/canvas-video-frame', () => ({ probeMediaDuration: async () => 10 }))

afterEach(() => vi.unstubAllGlobals())

describe('剪辑器批量导入', () => {
  it.each([true, false])('空时间线按最终画面时长放置音频，音频在前 %s', async (audioFirst) => {
    vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
    const commit = vi.fn()
    const notify = vi.fn()
    const link = vi.fn()
    const audio = { nodeId: 'a', asset: { name: 'A', type: 'audio', url: 'https://example.test/a.mp3' } }
    const image = { nodeId: 'i', asset: { name: 'I', type: 'image', url: '/upload/i.png' } }
    const app = createSSRApp({
      async setup() {
        const editor = useCanvasTimeline({
          names: {} as Parameters<typeof useCanvasTimeline>[0]['names'],
          find: () => ({ id: 't', data: { kind: 'timeline' } } as CanvasFlowNode),
          blocked: () => false, media: () => [], subtitles: () => [],
          commit, notify, link, select: vi.fn(), pick: vi.fn(), transcribe: vi.fn(), render: vi.fn(),
          canUndo: ref(false), canRedo: ref(false), undo: vi.fn(), redo: vi.fn(), running: ref(false),
        })
        await editor.append('t', audioFirst ? [audio, image, image] : [image, image, audio])
        return () => null
      },
    })
    await renderToString(app)
    expect(notify).not.toHaveBeenCalled()
    expect(commit).toHaveBeenCalledOnce()
    expect(commit.mock.calls[0]?.[1]).toHaveLength(2)
    expect(commit.mock.calls[0]?.[2]).toMatchObject([{ kind: 'sound', at: 0, length: 6, duration: 10 }])
    expect(link).toHaveBeenCalledWith('a', 't')
  })
})
