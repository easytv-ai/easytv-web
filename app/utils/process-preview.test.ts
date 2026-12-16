import { describe, expect, it } from 'vitest'
import { processFocusZoom, processPreviewPosition, processPromptParts, processPromptText, processReferences } from './process-preview'
import type { ProcessNode } from './process-directory'

function node(id: string, kind: string, content: string): ProcessNode {
  return { id, kind, content, x: 0, y: 0, label: '', model: '', prompt: '', ref_url: '' }
}

describe('创作过程节点预览', () => {
  it('媒体地址不算提示词，空白提示词不占用卡片空间', () => {
    const image = node('a', 'image', 'https://cdn.test/a.png')
    expect(processPromptText(image)).toBe('')
    image.prompt = '  \n '
    expect(processPromptText(image)).toBe('')
    expect(processFocusZoom(image, [image], 320, 670)).toBe(1.25)
    expect(processPromptText(node('t', 'text', ' 正文 '))).toBe('正文')
  })

  it('定位首排图片时为组名留出上方间距，后续行保持单节点缩放', () => {
    const group = { ...node('g', 'group', ''), y: 243.45 }
    const top = { ...node('a', 'image', ''), prompt: '日出', parent_id: group.id, y: 271.45 }
    const next = { ...top, id: 'b', y: 618.74 }
    const nodes = [next, group, top]
    expect(processFocusZoom(top, nodes, 320, 670)).toBeCloseTo(352 / 348)
    expect(processFocusZoom(next, nodes, 320, 670)).toBeCloseTo(352 / 320)
  })

  it('按连线顺序展示，忽略无素材、文本、反向连线及重复的参考图', () => {
    const video = node('v', 'video', '')
    video.ref_url = 'https://cdn.test/a.png'
    const refs = processReferences(video, {
      nodes: [
        video, node('img', 'image', video.ref_url), node('other', 'image', 'https://cdn.test/other.png'),
        node('voice', 'audio', 'https://cdn.test/voice'), node('txt', 'text', 'https://cdn.test/text'),
        node('blank', 'video', ''),
      ],
      edges: [...['voice', 'img', 'blank', 'txt', 'v'].map(source => ({ source, target: 'v' })), { source: 'v', target: 'other' }],
    })
    expect(refs).toEqual([{ kind: 'audio', content: 'https://cdn.test/voice' }, { kind: 'image', content: video.ref_url }])
  })

  it('还原正文里的引用标签，按类型编号或素材名定位，缺失引用保留名称', () => {
    const refs = [{ content: 'a', kind: 'audio' as const }, { content: 'b', label: '主角', kind: 'image' as const }]
    const parts = processPromptParts('开场{{ref:主角}}\n{{ref:图片1}}与{{ref:失效}}', refs)
    expect(parts.map(p => p.text).join('')).toBe('开场主角\n图片1与失效')
    expect(parts.filter(p => p.token).map(p => p.media?.content)).toEqual(['b', 'b', undefined])
  })

  it('单独设置的参考素材没有连线时也可以预览', () => {
    const image = node('img', 'image', '')
    image.ref_url = 'https://cdn.test/b.mp4?x=2'
    expect(processReferences(image, { nodes: [], edges: [] })).toEqual([{ kind: 'video', content: image.ref_url }])
  })

  it('保持实际像素宽度，对齐节点底边，靠近侧栏和底部时自动避让', () => {
    const area = { width: 960, height: 670 }
    const rect = { x: 450, y: 180, width: 60, height: 40 }
    expect(processPreviewPosition(rect, area, 244)).toEqual({ width: '660px', left: '150px', top: '223px' })
    expect(processPreviewPosition({ ...rect, x: 2, y: 540 }, area, 244)).toEqual({ width: '660px', left: '8px', top: '293px' })
    expect(processPreviewPosition(rect, { width: 390, height: 720 }, 244).width).toBe('374px')
  })

  it('窗口变窄且竖视频上下都放不下卡片时，底栏不会挡住生成参数', () => {
    const area = { width: 663, height: 629 }
    const rect = { x: 228, y: 20, width: 207, height: 368 }
    expect(processPreviewPosition(rect, area, 244).top).toBe('325px')
  })
})
