import { describe, expect, it } from 'vitest'
import { prepareProductSetGraph, productSetResultPrompt } from './canvas-product-set'
import type { CanvasWorkflowGraph } from './canvas-workflow'

function graph(): CanvasWorkflowGraph {
  return {
    version: 1,
    nodes: [
      { id: 'p1', kind: 'image', x: 0, y: 0, data: { label: '商品图', prompt: '原图' } },
      { id: 'p2', kind: 'image', x: 1, y: 0, data: { label: '商品图', prompt: '原图' } },
      { id: 'hero', kind: 'image', x: 2, y: 0, data: { label: '商品主图', prompt: '白底棚拍，商品居中。' } },
      { id: 'detail', kind: 'image', x: 3, y: 0, data: { label: '细节特写', prompt: '拍瓶盖螺纹。' } },
    ],
    edges: [{ source: 'hero', target: 'detail' }],
  }
}

describe('prepareProductSetGraph', () => {
  it('把每张商品图连到每张套图结果，并写明商品必须按商品图出', () => {
    const next = prepareProductSetGraph(graph())
    expect(next.edges.filter(edge => edge.target === 'hero').map(edge => edge.source)).toEqual(['p1', 'p2'])
    expect(next.edges.filter(edge => edge.target === 'detail').map(edge => edge.source)).toEqual(['p1', 'p2'])
    expect(next.nodes[2]?.data.prompt).toContain('不能换成另一件商品')
    expect(next.nodes[2]?.data.prompt).toContain('白底棚拍')
    expect(next.nodes[0]?.data.prompt).toBe('原图')
    expect(next.nodes[1]!.y).toBeGreaterThan(next.nodes[0]!.y!)
    expect(next.nodes[2]!.x).toBeGreaterThan(next.nodes[0]!.x!)
    expect(prepareProductSetGraph(next)).toBe(next)
  })

  it('普通工作流和爆款图复刻不改', () => {
    const plain = graph()
    plain.nodes = plain.nodes.map(node => ({ ...node, data: { ...node.data, label: node.id } }))
    expect(prepareProductSetGraph(plain)).toBe(plain)
    const viral = graph()
    viral.nodes[2] = { ...viral.nodes[2]!, data: { label: '复刻结果', prompt: '换商品' } }
    viral.nodes.push({ id: 'r1', kind: 'image', x: 4, y: 0, data: { label: '复刻图', prompt: '原图' } })
    expect(prepareProductSetGraph(viral)).toBe(viral)
    expect(productSetResultPrompt('不能换成另一件商品。照旧')).toBe('不能换成另一件商品。照旧')
  })
})
