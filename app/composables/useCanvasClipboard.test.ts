import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import assetApi from '~/api/asset'
import { encodeClipEnvelope, parseClipEnvelope } from '~/utils/canvas-clip-envelope'
import type { CanvasNodeKind } from '~/utils/canvas-node-kinds'
import { useCanvasClipboard } from './useCanvasClipboard'

vi.mock('~/api/asset', () => ({ default: { importAssets: vi.fn() } }))

describe('跨画布粘贴的引用保护', () => {
  const addNodes = vi.fn()
  const pushHistory = vi.fn()
  const request = vi.mocked(assetApi.importAssets)
  const pack = parseClipEnvelope(encodeClipEnvelope({
    canvasId: 1, teamId: 1, edges: [], incoming: [],
    items: [{
      id: 'one', kind: 'image', x: 0, y: 0,
      data: { kind: 'image', label: 'test', content: 'https://example.test/image', assetId: 7, prompt: '', mode: 'idle' },
    }],
  }))
  let team: number
  let clipboard: ReturnType<typeof useCanvasClipboard>

  beforeEach(async () => {
    team = 2
    request.mockReset()
    addNodes.mockClear()
    pushHistory.mockClear()
    await renderToString(createSSRApp({
      setup() {
        clipboard = useCanvasClipboard({
          nodes: ref([]), edges: ref([]), paneMenu: ref(null),
          counts: { image: 1 } as Record<CanvasNodeKind, number>,
          defaultEdgeOptions: { type: 'test', animated: false },
          addNodes, pushHistory, addEdges: vi.fn(),
          canvasId: () => 2, teamId: () => team,
        })
        return () => null
      },
    }))
  })

  it('必须先得到有权使用的副本，再记录节点和历史版本', async () => {
    request.mockResolvedValueOnce({ success: true, message: '', data: { copied: 1, missing: 0, items: [{ from: 7, to: 15, status: 'copied' }] } })
    const result = clipboard.pasteEnvelope(pack)
    expect(addNodes).not.toHaveBeenCalled()
    expect(await result).toBe(true)
    expect(addNodes.mock.calls[0]?.[0]?.[0]?.data.assetId).toBe(15)
    expect(pushHistory).toHaveBeenCalledTimes(1)
  })

  it('权限不足时不向画布及历史快照写入旧地址', async () => {
    request.mockResolvedValueOnce({ success: true, message: '', data: { copied: 0, missing: 1, items: [{ from: 7, to: 0, status: 'missing' }] } })
    expect(await clipboard.pasteEnvelope(pack)).toBe(false)
    expect(addNodes).not.toHaveBeenCalled()
    expect(pushHistory).not.toHaveBeenCalled()
  })

  it('请求期间切换团队时丢弃返回结果', async () => {
    request.mockResolvedValueOnce({ success: true, message: '', data: { copied: 0, missing: 0, items: [{ from: 7, to: 7, status: 'same' }] } })
    const result = clipboard.pasteEnvelope(pack)
    team = 3
    expect(await result).toBe(false)
    expect(addNodes).not.toHaveBeenCalled()
    expect(pushHistory).not.toHaveBeenCalled()
  })
})
