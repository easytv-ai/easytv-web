import { describe, expect, it } from 'vitest'
import { LIBTV_EXTRACT_SNIPPET, parseLibtvPaste } from './libtv-import'
import { libtvImportEnabled, setLibtvImportEnabled } from './libtv-import-switch'

const memory = () => {
  const box = new Map<string, string>()
  return {
    getItem: (key: string) => box.get(key) ?? null,
    setItem: (key: string, value: string) => { box.set(key, value) },
  }
}

describe('libtvImportEnabled', () => {
  it('缺省是开，写成 0 才关', () => {
    const storage = memory()
    expect(libtvImportEnabled(storage)).toBe(true)
    setLibtvImportEnabled(storage, false)
    expect(libtvImportEnabled(storage)).toBe(false)
    setLibtvImportEnabled(storage, true)
    expect(libtvImportEnabled(storage)).toBe(true)
  })
})

describe('parseLibtvPaste', () => {
  it('提取代码只读页面内存，并标出来源', () => {
    expect(LIBTV_EXTRACT_SNIPPET).toContain('__reactFiber')
    expect(LIBTV_EXTRACT_SNIPPET).toContain('source: \'libtv\'')
    expect(LIBTV_EXTRACT_SNIPPET).not.toContain('document.body.innerHTML')
  })

  it('把 LibTV 分组、图片地址数组和提示词收成 EasyTV 节点', () => {
    const raw = {
      source: 'libtv',
      name: '《海南日记》- 副本',
      nodes: [
        { id: 'g1', type: 'group', name: '场景图', x: -20, y: 40, w: 800, h: 500 },
        {
          id: 'i1',
          type: 'image',
          name: '女主',
          parentId: 'g1',
          x: 24,
          y: 36,
          w: 320,
          h: 220,
          url: 'https://libtv-res.liblib.art/a.jpg',
          prompt: '短发',
          ratio: '16:9',
        },
      ],
      edges: [{ id: 'e1', source: 'i1', target: 'gone' }],
    }
    const parsed = parseLibtvPaste(JSON.stringify(raw))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok)
      return
    expect(parsed.name).toBe('《海南日记》- 副本')
    expect(parsed.graph.nodes).toHaveLength(2)
    const image = parsed.graph.nodes.find(node => node.id === 'i1')
    expect(image.parentNode).toBe('g1')
    expect(image.extent).toBe('parent')
    expect(image.data).toMatchObject({ kind: 'image', content: 'https://libtv-res.liblib.art/a.jpg', prompt: '短发', params: { ratio: '16:9' } })
    expect(image.data.model).toBeUndefined()
    expect(parsed.graph.edges).toEqual([])
    expect(parsed.graph.viewport?.zoom).toBeGreaterThan(0)
  })

  it('地址数组和文本数组能收进来，空剪辑预览丢掉', () => {
    const raw = {
      name: '原创MV',
      nodes: [
        {
          id: 't1',
          type: 'text',
          position: { x: 1, y: 2 },
          width: 350,
          height: 200,
          data: { name: '角色换装', content: ['把服装换掉'], params: { prompt: '把服装换掉', model: 'magi-2' } },
        },
        {
          id: 'v1',
          type: 'video-clip',
          position: { x: 10, y: 10 },
          measured: { width: 840, height: 622 },
          data: { name: '剪辑预览 1', url: [], params: { model: 'star-video' } },
        },
        {
          id: 'i1',
          type: 'image',
          position: { x: 3, y: 4 },
          data: { name: '封面', url: ['https://example.com/p.jpg'], params: { duration: 5, resolution: '720P' } },
        },
      ],
      edges: [{ source: 'i1', target: 'v1' }],
    }
    const parsed = parseLibtvPaste(`\`\`\`json\n${JSON.stringify(raw)}\n\`\`\``)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok)
      return
    const text = parsed.graph.nodes.find(node => node.id === 't1')
    const image = parsed.graph.nodes.find(node => node.id === 'i1')
    expect(parsed.graph.nodes.map(node => node.id).sort()).toEqual(['i1', 't1'])
    expect(text.data).toMatchObject({ kind: 'text', content: '把服装换掉', prompt: '把服装换掉' })
    expect(text.data.model).toBeUndefined()
    expect(image.data.params).toEqual({ resolution: '720P', duration: 5 })
    expect(parsed.graph.edges).toEqual([])
  })

  it('拒绝空内容和超大图', () => {
    expect(parseLibtvPaste('不是 json').ok).toBe(false)
    expect(parseLibtvPaste(JSON.stringify({ source: 'libtv', nodes: [], edges: [] }))).toMatchObject({ ok: false, reason: 'empty' })
    const huge = {
      source: 'libtv',
      name: '太大',
      nodes: [{ id: 't1', type: 'text', name: '长文', x: 0, y: 0, w: 360, h: 220, text: '字'.repeat(2_200_000), prompt: '' }],
      edges: [],
    }
    expect(parseLibtvPaste(JSON.stringify(huge))).toMatchObject({ ok: false, reason: 'too-big' })
  })
})
