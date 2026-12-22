import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import type { Edge } from '@vue-flow/core'
import { useCanvasHistory } from '../composables/useCanvasHistory'
import { collectClipAssetIds } from './canvas-clip-envelope'
import { sanitizeGraphForSave } from './canvas-graph-save'
import type { CanvasFlowNode } from './canvas-group'

function node(id: string): CanvasFlowNode {
  return { id, type: 'easytv', position: { x: 0, y: 0 }, data: { kind: 'text', label: id } } as CanvasFlowNode
}

describe('useCanvasHistory', () => {
  it('边快照只省去两端节点引用，撤销和重做保留业务数据', async () => {
    const nodes = ref<CanvasFlowNode[]>([node('a'), node('b')])
    const edge = {
      id: 'e',
      source: 'a',
      target: 'b',
      sourceHandle: 'out',
      targetHandle: 'in',
      data: { sourceNode: '原始素材', extra: { targetNode: '分镜' } },
    }
    const live = { ...edge, sourceNode: nodes.value[0], targetNode: nodes.value[1] }
    const edges = ref<Edge[]>([live])
    const history = useCanvasHistory({ nodes, edges, emitChange: () => {} })
    history.resetHistory()
    expect(JSON.parse(history.snapshot().edges)).toEqual([edge])
    expect(live.sourceNode).toBe(nodes.value[0])
    expect(live.targetNode).toBe(nodes.value[1])

    edges.value = []
    history.pushHistory()
    history.undo()
    await nextTick()
    expect(edges.value).toEqual([edge])
    history.redo()
    await nextTick()
    expect(edges.value).toEqual([])
  })

  it('删除素材节点仅改变当前画布图，仍有复用时保留引用，删除最后一处后可撤销和重做', async () => {
    const source = { ...node('image-1'), data: { kind: 'image', assetId: 73, content: '/clip.png' } }
    const copy = { ...source, id: 'image-2' }
    const nodes = ref([source, copy])
    const edges = ref([{ id: 'e', source: source.id, target: copy.id }])
    const changes: number[][] = []
    function snapshot() {
      return sanitizeGraphForSave({ nodes: nodes.value, edges: edges.value })
    }
    const history = useCanvasHistory({
      nodes, edges, emitChange: () => changes.push(collectClipAssetIds(snapshot().nodes)),
    })
    history.gate.suppress = false
    history.resetHistory()
    const original = snapshot()
    nodes.value = [copy]
    edges.value = []
    history.pushHistory()
    nodes.value = []
    history.pushHistory()
    expect(snapshot().nodes).toEqual([])
    expect(changes).toEqual([[73], []])
    history.undo()
    await nextTick()
    expect(snapshot().nodes).toEqual([original.nodes[1]])
    expect(snapshot().edges).toEqual([])
    history.undo()
    await nextTick()
    expect(snapshot()).toEqual(original)
    history.redo()
    await nextTick()
    history.redo()
    await nextTick()
    expect(changes).toEqual([[73], [], [73], [73], [73], []])
    expect(snapshot().nodes).toEqual([])
    expect(original.nodes).toHaveLength(2)
  })

  it('相同快照不重复入栈，内容变了才新增', () => {
    const nodes = ref<CanvasFlowNode[]>([node('a')])
    const edges = ref<Edge[]>([])
    const changes: number[] = []
    const history = useCanvasHistory({
      nodes,
      edges,
      emitChange: () => { changes.push(1) },
    })
    history.gate.suppress = false
    history.pushHistory()
    history.pushHistory()
    expect(history.historySnaps.value).toHaveLength(1)
    nodes.value = [node('a'), node('b')]
    history.pushHistory()
    expect(history.historySnaps.value).toHaveLength(2)
    expect(history.canUndo.value).toBe(true)
    expect(changes.length).toBeGreaterThan(0)
  })

  it('撤销回到上一版，重做再回来', async () => {
    const nodes = ref<CanvasFlowNode[]>([node('a')])
    const edges = ref<Edge[]>([])
    const history = useCanvasHistory({ nodes, edges, emitChange: () => {} })
    history.gate.suppress = false
    history.pushHistory()
    nodes.value = [node('b')]
    history.pushHistory()
    history.undo()
    expect(nodes.value.map(item => item.id)).toEqual(['a'])
    history.redo()
    expect(nodes.value.map(item => item.id)).toEqual(['b'])
    await nextTick()
    expect(history.gate.lock).toBe(false)
  })

  it('lock 期间不入栈', () => {
    const nodes = ref<CanvasFlowNode[]>([node('a')])
    const edges = ref<Edge[]>([])
    const history = useCanvasHistory({ nodes, edges, emitChange: () => {} })
    history.gate.suppress = false
    history.pushHistory()
    history.gate.lock = true
    nodes.value = [node('b')]
    history.pushHistory()
    expect(history.historySnaps.value).toHaveLength(1)
  })
})

describe('协作时保住撤销栈', () => {
  function textNode(id: string, label = id, x = 0): CanvasFlowNode {
    return { id, type: 'easytv', position: { x, y: 0 }, data: { kind: 'text', label } } as CanvasFlowNode
  }

  it('队友加了节点后撤销，只退自己的操作，队友的节点还在', async () => {
    const nodes = ref<CanvasFlowNode[]>([textNode('a')])
    const edges = ref<Edge[]>([])
    const history = useCanvasHistory({ nodes, edges, emitChange: () => {} })
    history.gate.suppress = false
    history.resetHistory()
    nodes.value = [textNode('a'), textNode('mine')]
    history.pushHistory()
    // 队友保存：多了一个节点 peer
    const before = history.snapshot()
    nodes.value = [textNode('a'), textNode('mine'), textNode('peer')]
    history.rebaseHistory(before)
    expect(history.canUndo.value).toBe(true)
    history.undo()
    await nextTick()
    expect(nodes.value.map(node => node.id)).toEqual(['a', 'peer'])
    history.redo()
    await nextTick()
    expect(nodes.value.map(node => node.id)).toEqual(['a', 'mine', 'peer'])
  })

  it('队友删掉的节点不会被撤销带回来，连着它的线也一起收掉', async () => {
    const nodes = ref<CanvasFlowNode[]>([textNode('a'), textNode('b')])
    const edges = ref<Edge[]>([{ id: 'e', source: 'a', target: 'b' } as Edge])
    const history = useCanvasHistory({ nodes, edges, emitChange: () => {} })
    history.gate.suppress = false
    history.resetHistory()
    nodes.value = [textNode('a', '改过'), textNode('b')]
    history.pushHistory()
    const before = history.snapshot()
    nodes.value = [textNode('a', '改过')]
    edges.value = []
    history.rebaseHistory(before)
    history.undo()
    await nextTick()
    expect(nodes.value.map(node => node.id)).toEqual(['a'])
    expect(nodes.value[0]!.data?.label).toBe('a')
    expect(edges.value).toEqual([])
  })

  it('队友改了别的字段，撤销自己的移动不会把它改回去；同一字段以队友为准', async () => {
    const nodes = ref<CanvasFlowNode[]>([textNode('a', '原文', 0)])
    const edges = ref<Edge[]>([])
    const history = useCanvasHistory({ nodes, edges, emitChange: () => {} })
    history.gate.suppress = false
    history.resetHistory()
    nodes.value = [textNode('a', '原文', 100)]
    history.pushHistory()
    const before = history.snapshot()
    nodes.value = [textNode('a', '队友改的', 100)]
    history.rebaseHistory(before)
    history.undo()
    await nextTick()
    expect(nodes.value[0]!.position.x).toBe(0)
    expect(nodes.value[0]!.data?.label).toBe('队友改的')
  })

  it('换图没有带来差异时栈原样保留', () => {
    const nodes = ref<CanvasFlowNode[]>([textNode('a')])
    const edges = ref<Edge[]>([])
    const history = useCanvasHistory({ nodes, edges, emitChange: () => {} })
    history.gate.suppress = false
    history.resetHistory()
    nodes.value = [textNode('a'), textNode('b')]
    history.pushHistory()
    const first = history.historySnaps.value[0]
    history.rebaseHistory(history.snapshot())
    expect(history.historySnaps.value).toHaveLength(2)
    expect(history.historySnaps.value[0]).toEqual(first)
  })
})
