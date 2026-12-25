import { effectScope, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { useCanvasCompose } from './useCanvasCompose'
import type { ComposeOptions } from '~/utils/canvas-compose'
import type { CanvasFlowNode } from '~/utils/canvas-group'
import { flushMergeUploads } from '~/utils/canvas-merge-state'

const { upload, create, render } = vi.hoisted(() => ({ upload: vi.fn(), create: vi.fn(), render: vi.fn() }))
vi.mock('~/api/asset', () => ({ default: { upload } }))
vi.mock('~/api/screenplay', () => ({ composeApi: { create } }))
vi.mock('~/utils/canvas-compose-browser', () => ({ composeInBrowser: render }))
vi.mock('~/utils/canvas-agent-score', () => ({ renderCutScore: () => new Blob(['test']) }))

const shots = [3, 1, 2].map(assetId => ({
  id: String(assetId), assetId, duration: 5, x: 0, y: 0, w: 160, h: 90, label: 'shot', url: 'clip',
}))

async function compose(options: Partial<ComposeOptions>) {
  const scope = effectScope()
  const onNode = vi.fn()
  const onDone = vi.fn()
  const addEdges = vi.fn()
  const notify = vi.fn()
  const node = (id: string) => ({
    id, position: { x: 0, y: 0 },
    data: { kind: 'video' as const, label: id, content: '', prompt: '', mode: 'idle' as const },
  })
  const spawnMediaNode = vi.fn(() => node('film'))
  const audio = { ...node('music'), data: { ...node('music').data, kind: 'audio' as const, assetId: 66, content: '/videos/music.m4a' } }
  const service = scope.run(() => useCanvasCompose({
    addEdges,
    canvasId: () => 8,
    nodes: ref<CanvasFlowNode[]>([audio]),
    findNode: node,
    spawnMediaNode,
    updateNodeData: vi.fn(),
    pushHistory: vi.fn(),
    notify,
    track: vi.fn(),
    t: key => key,
  }))!
  create.mockReset()
  render.mockClear().mockResolvedValue(new Blob(['mp4'], { type: 'video/mp4' }))
  upload.mockReset().mockResolvedValue({ success: true, data: { id: 70, url: '/videos/film.mp4' } })
  try {
    await service.submit(shots, {
      aspect: '16:9', resolution: '1080p', subtitles: false, voice: true, lang: 'zh',
      bgmAssetId: 0, bgmVolume: 0.2, preview: false, package: true, ...options,
    }, { onNode, onDone })
    await flushMergeUploads()
    return { onNode, onDone, spawnMediaNode, addEdges, notify }
  }
  finally {
    scope.stop()
  }
}

describe('画布本地合成', () => {
  it('在浏览器按分镜顺序渲染，连上全部来源，只上传成片', async () => {
    const { onNode, onDone, addEdges, spawnMediaNode } = await compose({ autoScore: true })
    expect(create).not.toHaveBeenCalled()
    expect(render).toHaveBeenCalledWith(shots, expect.objectContaining({ package: true }), expect.stringMatching(/^blob:/), '', expect.any(Function))
    expect(upload).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'video/mp4' }), { canvasId: 8 }, 'compose')
    expect(spawnMediaNode).toHaveBeenCalledWith(expect.anything(), 'video', expect.anything(), expect.anything(), expect.objectContaining({
      link: false, data: expect.objectContaining({ taskStatus: 'succeeded', params: { videoEditOperation: 'concat' } }),
    }))
    expect(addEdges.mock.calls.map(([e]) => [e.source, e.target])).toEqual(shots.map(s => [s.id, 'film']))
    expect(onNode).toHaveBeenCalledWith('film')
    expect(onDone).toHaveBeenCalledExactlyOnceWith({ ok: true, nodeId: 'film' })
  })

  it('渲染失败不留占位节点，也不回退到后台合成', async () => {
    render.mockRejectedValueOnce(new Error('encode'))
    const { onDone, spawnMediaNode } = await compose({})
    expect(create).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    expect(spawnMediaNode).not.toHaveBeenCalled()
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ ok: false, error: 'encode' }))
  })

  it.each([0, 66])('传入选中的本地配乐地址，音轨 ID 为 %i', async (bgmAssetId) => {
    await compose({ bgmAssetId })
    expect(render.mock.calls[0]?.[2]).toBe(bgmAssetId ? '/videos/music.m4a' : '')
    expect(create).not.toHaveBeenCalled()
  })
})
