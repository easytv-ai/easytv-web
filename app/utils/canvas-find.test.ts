import { describe, expect, it } from 'vitest'
import { findKindLabel, matchesFindItem, matchingNodes, stepFindableIndex, type CanvasFindItem } from './canvas-find'
import { processDirectory } from './process-directory'

const items: CanvasFindItem[] = [
  { id: 'video-1', label: '开场镜头', kind: 'video', prompt: '黄昏公路' },
  { id: 'image-2', label: '角色定妆', kind: 'image', prompt: '红衣女子' },
  { id: 'text-3', label: '旁白', kind: 'text', prompt: '' },
]

describe('matchingNodes', () => {
  it('星图与节点目录都能查到 20 条以后的节点和原名', () => {
    const nodes = Array.from({ length: 25 }, (_, i) => ({ ...items[0]!, id: String(i), alias: '片段-' + i }))
    expect(matchingNodes(nodes, '开场')).toHaveLength(25)
    expect(matchingNodes(nodes, '片段-24').map(item => item.id)).toEqual(['24'])
    expect(matchingNodes(nodes, '  ')).toHaveLength(25)
    expect(stepFindableIndex(matchingNodes(nodes, '开场'), '19', 1)).toBe(20)
  })

  it('按画布别名和类型搜索时保留分组路径，折叠只影响当前目录', () => {
    const nodes = [
      { id: 'g', kind: 'group', label: '第一章', content: '', prompt: '' },
      ...items.map(item => ({ ...item, content: '', parent_id: 'g', alias: '镜头原名' })),
    ]
    const ids = (kind: string, query: string, folded: string[] = []) =>
      processDirectory(nodes, kind, query, new Set(folded), matchesFindItem).map(row => row.node.id)
    expect(ids('image', '镜头原名')).toEqual(['g', 'image-2'])
    expect(ids('', 'VIDEO-1')).toEqual(['g', 'video-1'])
    expect(ids('text', '第一章')).toEqual(['g', 'text-3'])
    expect(ids('', '', ['g'])).toEqual(['g'])
    expect(ids('audio', '')).toEqual([])
  })

  it('按名称 / 类型 / 提示词 / id 过滤', () => {
    expect(matchingNodes(items, '定妆').map(item => item.id)).toEqual(['image-2'])
    expect(matchingNodes(items, 'VIDEO').map(item => item.id)).toEqual(['video-1'])
    expect(matchingNodes(items, '公路').map(item => item.id)).toEqual(['video-1'])
    expect(matchingNodes(items, 'text-3').map(item => item.id)).toEqual(['text-3'])
  })

  it('F3 在命中列表里绕圈', () => {
    expect(stepFindableIndex(items, 'video-1', 1)).toBe(1)
    expect(stepFindableIndex(items, 'text-3', 1)).toBe(0)
    expect(stepFindableIndex(items, 'video-1', -1)).toBe(2)
    expect(stepFindableIndex(items, 'missing', 1)).toBe(0)
  })

  it('类型文案跟节点菜单同一套，可翻译', () => {
    expect(findKindLabel('image')).toBe('图片')
    expect(findKindLabel('video')).toBe('视频')
    expect(findKindLabel('group')).toBe('组')
    expect(findKindLabel('image', key => key === '图片' ? 'Image' : key)).toBe('Image')
    expect(findKindLabel('unknown')).toBe('unknown')
    expect(matchingNodes([{ ...items[1]!, kindLabel: '图片' }], '图片').map(item => item.id)).toEqual(['image-2'])
  })
})
