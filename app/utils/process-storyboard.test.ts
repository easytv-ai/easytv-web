import { describe, expect, it } from 'vitest'
import { storyboardDuration, storyboardMedia } from './process-storyboard'
import type { ProcessNode } from './process-directory'

function node(id: string, kind: string, label = id): ProcessNode {
  return { id, kind, label, prompt: '角色在场景里摆放道具', content: 'https://cdn.test/' + id, x: 0, y: 0, model: '', ref_url: '' }
}

describe('创作过程故事板', () => {
  it('只展示公开媒体，按成片标记区分视频', () => {
    const result = storyboardMedia([
      node('g', 'group'), node('t', 'text'), { ...node('blank', 'image'), content: '' },
      node('s', 'audio'), node('v', 'video'), { ...node('b', 'video'), media: { final: true } },
    ])
    expect(result.map(item => [item.node.id, item.category])).toEqual([['s', ''], ['v', 'clip'], ['b', 'final']])
  })

  it('图片按明确名称、分组或类型分类，歧义名称不从提示词推测', () => {
    const result = storyboardMedia([
      node('g', 'group', '角色'), { ...node('a', 'image'), parent_id: 'g' }, node('b', 'scene'),
      node('c', 'image', '道具 2'), node('d', 'image', '人物与场景'), node('e', 'image'),
    ])
    expect(result.map(item => item.category)).toEqual(['character', 'scene', 'object', 'other', 'other'])
  })

  it('时长优先使用实际播放长度，忽略自动时长占位符', () => {
    const video = node('clip', 'video')
    expect(storyboardDuration({ ...video, media: { duration: 6.02 }, spec: { duration: 8 } })).toBe(6)
    expect(storyboardDuration({ ...video, spec: { duration: -1 } })).toBe(0)
  })
})
