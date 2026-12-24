import { describe, expect, it } from 'vitest'
import { agentContext, agentImages, agentReferenceTargets, allowsChatAttachment, mediaRequest } from './canvas-agent-media'
import { normalizeAgentAsk, type AgentMediaNode, type AssistChange } from './canvas-assist'

const image = { assetId: 12, name: '产品', url: '/12.png' }
const other = { assetId: 24, name: '替换图', url: '/24.png' }
const nodes: AgentMediaNode[] = [
  { ...image, id: 'a', kind: 'image', selected: true },
  { ...other, id: 'b', kind: 'image', selected: false },
]

describe('Agent 对话附件', () => {
  it('按网关当前声明识别新模型，切到仅文字的同名模型时优先于配置、标签和名称', () => {
    const model = { type: 'text' as const, model: 'new-chat', input_modalities: ['text', 'image'] }
    expect(allowsChatAttachment('image', model)).toBe(true)
    expect(allowsChatAttachment('audio', model)).toBe(false)
    expect(allowsChatAttachment('video', model)).toBe(false)
    expect(allowsChatAttachment('video', model, { videoFrames: true })).toBe(true)
    const textOnly = { ...model, model: 'qwen3.8-max', abilities: ['vision'], input_modalities: ['text'] }
    expect(allowsChatAttachment('image', textOnly, { visionModel: textOnly.model })).toBe(false)
    expect(allowsChatAttachment('video', textOnly, { videoFrames: true })).toBe(false)
    expect(allowsChatAttachment('image', { ...textOnly, input_modalities: [] })).toBe(true)
  })

  it('独立判断音视频输入，不把它们当成图片能力', () => {
    const model = { type: 'text' as const, model: 'new-chat', input_modalities: ['text', 'audio', 'video'] }
    expect(allowsChatAttachment('image', model)).toBe(false)
    expect(allowsChatAttachment('video', model)).toBe(true)
    expect(allowsChatAttachment('audio', model)).toBe(true)
  })

  it.each(['qwen3.8-max', 'qwen3.8-flash', 'vendor/Qwen3.8-Max-0902', 'qwen3.8-max@thinking:on'])('手选 %s 可以添加图片和抽帧视频', (model) => {
    const selected = { type: 'text' as const, model }
    expect(allowsChatAttachment('image', selected)).toBe(true)
    expect(allowsChatAttachment('video', selected, { videoFrames: true })).toBe(true)
    expect(allowsChatAttachment('audio', selected)).toBe(false)
  })

  it('手选时也识别后台指定的看图模型和能力标签', () => {
    const selected = { type: 'text' as const, model: 'custom-model' }
    expect(allowsChatAttachment('image', selected, { visionModel: ' custom-model ' })).toBe(true)
    expect(allowsChatAttachment('image', { ...selected, abilities: ['vision'] })).toBe(true)
    expect(allowsChatAttachment('image', selected, { visionModel: 'other' })).toBe(false)
  })

  it('自动匹配放行，手选纯文本模型仍拒绝图片', () => {
    expect(allowsChatAttachment('image', null)).toBe(true)
    for (const model of ['qwen3-32b', 'qwen3.8-max-embedding', 'deepseek-chat'])
      expect(allowsChatAttachment('image', { type: 'text', model })).toBe(false)
  })
})

describe('Agent 素材追问', () => {
  it('图片和视频不要求文字选项，普通问题和未知类型不能打开上传卡', () => {
    for (const kind of ['image', 'video'])
      expect(normalizeAgentAsk({ kind, question: '提供素材' })).toEqual({ kind, question: '提供素材', options: [] })
    expect(normalizeAgentAsk({ kind: 'image', question: '' })).toBeNull()
    expect(normalizeAgentAsk({ kind: 'link', question: '链接' })).toBeNull()
  })

  it('兼容旧版直接索图，排除教程和否定句', () => {
    expect(mediaRequest('需要保留瓶身。请提供一张图片。')?.kind).toBe('image')
    expect(mediaRequest('请上传参考视频')?.kind).toBe('video')
    expect(mediaRequest('Please upload a picture of your product.')?.kind).toBe('image')
    expect(mediaRequest('不用再上传图片了。')).toBeNull()
    expect(mediaRequest('如何上传图片？')).toBeNull()
    expect(mediaRequest('已上传图片。')).toBeNull()
  })

  it('新图和明确引用优先，去重，不把视频当作图片', () => {
    expect(agentImages([other], [], nodes, [image], true)).toEqual([other])
    expect(agentImages([], ['b'], nodes, [image], true)).toEqual([other])
    expect(agentImages([other], ['b'], nodes, [], false)).toEqual([other])
    expect(agentImages([], [], nodes, [other], true)).toEqual([image])
    expect(agentImages([], ['video'], nodes, [image], false)).toEqual([])
    expect(agentImages([], [], [], [image], false)).toEqual([image])
  })

  it('会话恢复、重试和清除不会串用旧参考图', () => {
    const memory = { goal: '香水广告', constraints: '9:16', stage: '分镜' }
    const history = [{ role: 'user' as const, images: [image] }, { role: 'assistant' as const, memory }]
    expect(agentContext(JSON.parse(JSON.stringify(history)))).toEqual({ images: [image], memory })
    expect(agentContext([...history, { role: 'user', images: [other] }])).toEqual({ images: [other], memory })
    expect(agentContext([...history, { role: 'assistant', resetContext: true }])).toEqual({ images: [] })
    expect(agentContext([])).toEqual({ images: [] })
  })

  it('只给目标节点挂图，避免给下游视频再加一次首帧', () => {
    const changes: AssistChange[] = [{
      action: 'apply_graph',
      graph: {
        version: 1,
        nodes: ['text', 'image', 'video'].map(kind => ({ id: kind, kind, x: 0, y: 0, data: {} })),
        edges: [{ source: 'text', target: 'image' }, { source: 'image', target: 'video' }],
      },
    }]
    const refs = { images: [image] }
    expect([...agentReferenceTargets(changes, refs)]).toEqual(['image'])
    expect([...agentReferenceTargets(changes, { ...refs, targets: ['video', 'image', 'fake'] })]).toEqual(['image'])
    expect(agentReferenceTargets(changes, { ...refs, targets: [] }).size).toBe(0)
    changes.push({ action: 'add_node', label: 'product', kind: 'image' })
    expect(agentReferenceTargets(changes, refs).size).toBe(0)
    expect([...agentReferenceTargets(changes, { ...refs, targets: ['product'] })]).toEqual(['product'])
    const edit: AssistChange[] = [{ action: 'update_prompt', node_id: 'a', kind: 'image' }]
    expect(agentReferenceTargets(edit, refs).size).toBe(0)
    expect([...agentReferenceTargets(edit, { ...refs, targets: ['a'] })]).toEqual(['a'])
  })
})
