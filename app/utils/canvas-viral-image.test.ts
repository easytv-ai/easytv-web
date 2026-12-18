import { describe, expect, it } from 'vitest'
import { prepareViralImageGraph, viralImageResultPrompt } from './canvas-viral-image'
import type { CanvasWorkflowGraph } from './canvas-workflow'

function graph(): CanvasWorkflowGraph {
  return {
    version: 1,
    nodes: [
      { id: 'p1', kind: 'image', x: 0, y: 0, data: { label: '商品图', prompt: '原图' } },
      { id: 'r1', kind: 'image', x: 1, y: 0, data: { label: '复刻图', prompt: '原图' } },
      { id: 'out', kind: 'image', x: 2, y: 0, data: { label: '复刻结果', prompt: '高度复刻这张海报，换成方形金管。' } },
    ],
    edges: [{ source: 'p1', target: 'out' }, { source: 'r1', target: 'out' }],
  }
}

describe('prepareViralImageGraph', () => {
  it('把复刻图排到商品图前面，并写明商品必须按商品图换', () => {
    const next = prepareViralImageGraph(graph())
    expect(next.edges.map(edge => edge.source)).toEqual(['r1', 'p1'])
    expect(next.nodes[2]?.data.prompt).toContain('不能保留复刻图里的原商品')
    expect(next.nodes[2]?.data.prompt).toContain('不能留下原商品文案')
    expect(viralImageResultPrompt('只保留构图、文字、背景和装饰。不能保留复刻图里的原商品。')).toContain('不能留下原商品文案')
    expect(viralImageResultPrompt('只保留构图、文字、背景和装饰。不能保留复刻图里的原商品。')).not.toContain('只保留构图、文字、背景和装饰')
    expect(next.nodes[2]?.data.prompt).toContain('换成方形金管')
    expect(next.nodes[0]?.data.prompt).toBe('原图')
    expect(next.nodes.map(node => node.y)).toEqual([0, 0, 0])
    expect(next.nodes[1]!.x).toBeGreaterThan(next.nodes[0]!.x!)
    expect(next.nodes[2]!.x).toBeGreaterThan(next.nodes[1]!.x!)
    expect(prepareViralImageGraph(next)).toBe(next)
  })

  it('普通工作流不改连线', () => {
    const plain = graph()
    plain.nodes = plain.nodes.map(node => ({ ...node, data: { ...node.data, label: node.id } }))
    expect(prepareViralImageGraph(plain)).toBe(plain)
    const kept = viralImageResultPrompt('不能保留复刻图里的原商品。照旧')
    expect(kept.startsWith('不能保留复刻图里的原商品。照旧')).toBe(true)
    expect(viralImageResultPrompt(kept)).toBe(kept)
  })
})
