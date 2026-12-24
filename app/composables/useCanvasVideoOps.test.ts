import { expect, it, vi } from 'vitest'
import { effectScope, ref, shallowRef } from 'vue'
import { useCanvasVideoOps } from './useCanvasVideoOps'
import type { CanvasFlowNode } from '~/utils/canvas-group'
import type { CanvasNodeData } from '~/utils/canvas-node-kinds'

vi.mock('~/api/http', () => ({ default: {} }))
vi.mock('~/composables/useGenerationModelDetail', () => ({
  useGenerationModelDetail: () => ({ load: async () => null }),
}))

it('重开未完成的重拍恢复原规格，普通续写不套用重拍参数', () => {
  const params = { ratio: '3:4', resolution: '1080p', duration: 6, audio: false }
  const node = {
    id: 'retake', position: { x: 0, y: 0 },
    data: {
      kind: 'video', mode: 'idle', label: '重拍', content: '/video.mp4', prompt: '换背景',
      model: 'video-model', params, retakeParams: { sourceId: 'source', sourceLabel: '原片', start: 0, end: 0.5, total: 5 },
    },
  } satisfies CanvasFlowNode
  const scope = effectScope()
  const ops = scope.run(() => useCanvasVideoOps({
    selected: shallowRef(node), showRetakeStrip: ref(false), findNode: () => node,
    currentImageSrc: () => node.data.content, closeOverlays: vi.fn(), loadStripDuration: vi.fn(),
  } as unknown as Parameters<typeof useCanvasVideoOps>[0]))!
  try {
    ops.openExtendStudio('retake')
    expect(ops.extendStudioSettings.value).toEqual({ model: node.data.model, params })
    ops.openExtendStudio('extend')
    expect(ops.extendStudioSettings.value).toBeNull()
  }
  finally {
    scope.stop()
  }
})

it.each(['9:16', '16:9', 'adaptive', '智能'])('智能续写选择 %s 后，每个新节点保留提交的规格', async (ratio) => {
  const source = {
    id: 'source', position: { x: 0, y: 0 },
    data: { kind: 'video', label: '视频', mode: 'idle', content: '/video.mp4', prompt: '', assetId: 1 },
  } satisfies CanvasFlowNode
  const nodes: CanvasFlowNode[] = [source]
  const findNode = (id: string) => nodes.find(node => node.id === id)
  const submitDerivedTask = vi.fn(async (_node: CanvasFlowNode, _label: string, _body: { params: Record<string, unknown> }) => ({ id: 42 }))
  const scope = effectScope()
  const ops = scope.run(() => useCanvasVideoOps({
    selected: shallowRef(source), showRetakeStrip: ref(false), canvasLocked: ref(false),
    generationModels: ref([{ model: 'video-model', abilities: ['video_reference'] }]),
    currentImageSrc: () => source.data.content, closeOverlays: vi.fn(), loadStripDuration: vi.fn(),
    runEpoch: () => 0, findNode, addEdges: vi.fn(), submitDerivedTask,
    addNode(kind: 'video', x: number, y: number, _parent: string | null, patch?: Partial<CanvasNodeData>) {
      const id = String(nodes.length)
      nodes.push({ id, position: { x, y }, data: { label: id, mode: 'idle', content: '', prompt: '', ...patch, kind } })
      return id
    },
  } as unknown as Parameters<typeof useCanvasVideoOps>[0]))!
  try {
    ops.openExtendStudio()
    await ops.onExtendStudioSubmit({
      type: 'extend', model: 'video-model', prompt: '继续向前走', style: '', cameras: [],
      seconds: 6, ratio, resolution: '720p', videoFormat: 'mp4', audio: false, count: 2,
      range: { start: 0, end: 1, duration: 5 }, refs: [],
    })
    expect(submitDerivedTask).toHaveBeenCalledTimes(2)
    const params = { mode: 'reference', resolution: '720p', duration: 6, audio: false, ...(ratio === '智能' ? {} : { ratio }) }
    for (const [node, , body] of submitDerivedTask.mock.calls) {
      expect(body.params).toEqual({ ...params, count: 1, video_format: 'mp4' })
      expect(node.data).toMatchObject({ model: 'video-model', videoMode: 'reference', prompt: '继续向前走' })
      expect(node.data?.kind !== 'group' && node.data?.params).toEqual(params)
    }
    expect(source.data).not.toHaveProperty('params')
  }
  finally {
    scope.stop()
  }
})
