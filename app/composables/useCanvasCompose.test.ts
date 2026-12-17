import { effectScope, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { useCanvasCompose } from './useCanvasCompose'
import type { ComposeOptions } from '~/utils/canvas-compose'
import type { CanvasFlowNode } from '~/utils/canvas-group'

const { upload, create } = vi.hoisted(() => ({ upload: vi.fn(), create: vi.fn() }))
vi.mock('~/api/asset', () => ({ default: { upload } }))
vi.mock('~/api/screenplay', () => ({ composeApi: { create } }))

const shots = [3, 1, 2].map(assetId => ({
  id: String(assetId), assetId, duration: 5, x: 0, y: 0, w: 160, h: 90, label: 'shot', url: 'clip',
}))

async function compose(options: Partial<ComposeOptions>) {
  const scope = effectScope()
  const onNode = vi.fn()
  const onDone = vi.fn()
  const dropNode = vi.fn()
  const node = (id: string) => ({
    id, position: { x: 0, y: 0 },
    data: { kind: 'video' as const, label: id, content: '', prompt: '', mode: 'idle' as const },
  })
  const service = scope.run(() => useCanvasCompose({
    serverAvailable: () => true,
    canvasId: () => 8,
    nodes: ref<CanvasFlowNode[]>([]),
    findNode: node,
    spawnMediaNode: () => node('film'),
    updateNodeData: vi.fn(),
    dropNode,
    pushHistory: vi.fn(),
    notify: vi.fn(),
    track: vi.fn(),
    t: key => key,
  }))!
  create.mockReset().mockResolvedValue({ success: true, data: { id: 10, status: 2, output_asset_id: 70 } })
  try {
    await service.submit(shots, {
      aspect: '16:9', resolution: '1080p', subtitles: false, voice: true, lang: 'zh',
      bgmAssetId: 0, bgmVolume: 0.2, preview: false, package: true, ...options,
    }, { onNode, onDone })
    return { onNode, onDone, dropNode }
  }
  finally {
    scope.stop()
  }
}

describe('创作计划交给画布合成', () => {
  it('将 15 秒自动配乐上传为音频，按分镜顺序提交并回传成片节点', async () => {
    upload.mockReset().mockResolvedValue({ success: true, data: { id: 42 } })
    const { onNode, onDone } = await compose({ autoScore: true })
    expect(upload).toHaveBeenCalledWith(expect.objectContaining({ type: 'audio/wav', size: 720044 }), undefined, 'media')
    const [canvas, request] = create.mock.calls[0]!
    expect(canvas).toBe(8)
    expect(request.timeline).toMatchObject({ bgm_asset_id: 42, bgm_volume: 0.2, clips: [{ asset_id: 3 }, { asset_id: 1 }, { asset_id: 2 }] })
    expect(onNode).toHaveBeenCalledWith('film')
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ ok: true, nodeId: 'film' }))
  })

  it('配乐上传失败时不提交无配乐成片', async () => {
    upload.mockReset().mockResolvedValue({ success: false, message: 'upload failed' })
    const { onDone, dropNode } = await compose({ autoScore: true })
    expect(create).not.toHaveBeenCalled()
    expect(dropNode).toHaveBeenCalledWith('film')
    expect(onDone).toHaveBeenCalledWith({ ok: false, error: 'upload failed' })
  })

  it.each([0, 66])('选择现有音轨或不混配乐时跳过上传，音轨 ID 为 %i', async (bgmAssetId) => {
    upload.mockReset()
    await compose({ bgmAssetId })
    expect(upload).not.toHaveBeenCalled()
    expect(create.mock.calls[0]![1].timeline.bgm_asset_id).toBe(bgmAssetId)
  })
})
