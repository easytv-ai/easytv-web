import { afterEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useCanvasGenerate } from './useCanvasGenerate'
import { staleReason, type InputSnapshot } from '~/utils/canvas-upstream'
import type { CanvasFlowNode } from '~/utils/canvas-group'

const task = vi.hoisted(() => vi.fn())
vi.mock('~/composables/useCanvasAssetSource', () => ({ useCanvasAssetSource: () => ({ task }) }))
vi.mock('~/composables/useCanvasReferenceImages', () => ({ checkReferenceImages: async () => ({}) }))

afterEach(() => {
  vi.unstubAllGlobals()
  task.mockReset()
})

it.each(['video', 'image'] as const)('%s 自动质检用修正词生成，受理前用户再编辑仍能正确识别', async (kind) => {
  vi.stubGlobal('ref', ref)
  vi.stubGlobal('useState', () => ref([]))
  vi.stubGlobal('useGenerationModelDetail', () => ({ load: async () => null, peek: () => null }))
  const node = {
    id: 'shot', position: { x: 0, y: 0 },
    data: { kind, mode: 'idle', label: '镜头', model: 'demo', prompt: '旧词', content: '/result.mp4' },
  } satisfies CanvasFlowNode
  let snapshot: InputSnapshot | undefined
  const { onGenerate } = useCanvasGenerate({
    nodes: ref([node]), edges: ref([]), runEpoch: () => 1, canvasId: () => 1,
    inspectorRef: ref(null), connectedTextPrompt: () => '', nodePlainText: () => '',
    estimateSpend: () => 1, gateSpend: async () => true, applyTaskToNode: vi.fn(),
    stampInputSnapshot: (_: string, value: InputSnapshot) => { snapshot = value },
    notify: vi.fn(), t: (key: string) => key, refreshWallet: vi.fn(), pushHistory: vi.fn(),
    applyMediaNodeSize: vi.fn(), track: vi.fn(),
  } as unknown as Parameters<typeof useCanvasGenerate>[0])
  const submit = async (prompt: string) => {
    const before = node.data.prompt
    await onGenerate({ model: 'demo', prompt, params: {} }, node, {
      valid: () => true,
      accepted: () => {
        if (node.data.prompt === before)
          node.data.prompt = prompt
      },
    })
    expect(task).toHaveBeenLastCalledWith(expect.objectContaining({ prompt }))
    expect(snapshot?.prompt).toBe(prompt)
    return staleReason({ id: node.id, data: { ...node.data, inputSnapshot: snapshot }, upstream: [] })
  }
  const response = { success: true, data: { id: 11, status: 'succeeded' } }
  task.mockResolvedValueOnce(response)
  expect(await submit('质检修正')).toBeNull()
  task.mockImplementationOnce(async () => {
    node.data.prompt = '用户新编辑'
    return response
  })
  expect(await submit('第二次修正')).toBe('input')
  expect(node.data.prompt).toBe('用户新编辑')
})
