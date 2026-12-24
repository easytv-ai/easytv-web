import { afterEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useCanvasMediaJobs } from './useCanvasMediaJobs'
import type { CanvasFlowNode } from '~/utils/canvas-group'

const createTask = vi.hoisted(() => vi.fn())
vi.mock('~/api/task', () => ({ default: { create: createTask } }))
vi.mock('~/api/http', () => ({ default: {} }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it.each([
  { label: 'AI图像扩展', params: { edit: 'outpaint', mode: 'i2i', ratio: '3:4' }, saved: { mode: 'i2i', ratio: '3:4' } },
  { label: '打光', params: {}, saved: undefined },
  { label: '多视角', params: {}, saved: undefined },
])('$label 在提交前保存所选模型和可复用的规格', async ({ label, params, saved }) => {
  vi.stubGlobal('useState', () => ref([]))
  const node = {
    id: 'result', position: { x: 0, y: 0 },
    data: { kind: 'image', mode: 'idle', label, content: '', prompt: 'edit' },
  } satisfies CanvasFlowNode
  const jobs = useCanvasMediaJobs({
    canvasId: () => 5,
    estimateSpend: () => 0,
    gateSpend: async () => true,
    updateNodeData(id: string, patch: Record<string, unknown>) {
      expect(id).toBe(node.id)
      Object.assign(node.data, patch)
    },
    applyTaskToNode: vi.fn(), pushHistory: vi.fn(), refreshWallet: vi.fn(),
  } as unknown as Parameters<typeof useCanvasMediaJobs>[0])
  createTask.mockImplementationOnce(async () => {
    const restored = JSON.parse(JSON.stringify(node.data))
    expect(restored.model).toBe('image-model')
    expect(restored.params).toEqual(saved)
    return { success: true, data: { id: 10, status: 'succeeded' } }
  })
  await jobs.submitDerivedTask(node, label, { type: 'image', model: 'image-model', prompt: 'edit', params })
  expect(createTask).toHaveBeenCalledWith(expect.objectContaining({ params, node_id: node.id, canvas_id: 5 }))
})
