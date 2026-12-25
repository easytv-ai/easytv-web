import { describe, expect, it } from 'vitest'
import type { GenerationModel } from '~/types/creative'
import { activeDraftItems, createDraft, draftBudget, draftChanges, draftOptions, draftPrice, draftReferenceIds, draftWithoutSlots, editDraft, fitDraftReferences, groupAnswer, selectDraftModel, supportsDraftInputs } from './canvas-agent-draft'
import { applyWorkflowGraph } from './canvas-workflow'
import { fitAgentConnections, rankShotReferences } from './canvas-shot-references'
import { normalizeAgentAsk, type AssistChange } from './canvas-assist'
import { savedChatRows } from './canvas-chat-text-run'

const models = [
  { model: 'photo', type: 'image', priced: true },
  { model: 'v', type: 'video', priced: true, resolutions: ['480P', '720P', '1080P'], durations: [5, 10] },
  { model: 'hd', type: 'video', priced: true, resolutions: ['1080P'], durations: [5] },
] as GenerationModel[]

it('草稿和聊天卡片只显示模型参数，不把价格倍率或尺寸转换成选项', () => {
  const image = models[0]!
  const size = { enum: ['1024x1024', '4096x4096'] }
  expect(draftOptions(image, { ...image, params: { image: { properties: { size } } } }).ratios).toEqual([])
  const aspect_ratio = { enum: ['7:5', 'adaptive'] }
  expect(draftOptions(image, { ...image, params: { image: { properties: { size, aspect_ratio } } } }).ratios).toEqual(aspect_ratio.enum)
  const video = { ...models[1]!, resolutions: [], durations: [], price_factors: { resolution: { '720P': 1 } } }
  expect(draftOptions(video)).toMatchObject({ resolutions: [], durations: [], ratios: [] })
})

function fixture() {
  const changes: AssistChange[] = [
    { action: 'apply_graph', graph: {
      version: 1,
      nodes: [
        { id: 'pic', kind: 'image', data: { model: 'photo' }, x: 0, y: 0 },
        { id: 'vid', kind: 'video', data: { model: 'v', params: { duration: 10, ratio: '16:9', resolution: '720P' } }, x: 1, y: 0 },
      ],
      edges: [{ source: 'pic', target: 'vid' }],
    } },
    { action: 'add_node', kind: 'video', model: 'v', label: '定格', params: { duration: 5, resolution: '480P' } },
  ]
  const draft = createDraft(changes, models, () => 'hd', { images: [] })!
  return { changes, draft }
}

describe('Agent draft', () => {
  it('四选三后，落图、生成、审查和重试预算均排除无用参考，换回大模型可恢复', () => {
    const sources = ['a', 'b', 'c', 'd']
    const changes: AssistChange[] = [{ action: 'apply_graph', graph: {
      version: 1,
      nodes: [...sources, 'shot'].map(id => ({ id, x: 0, y: 0, kind: 'image', data: { model: 'photo' } })),
      edges: sources.map(source => ({ source, target: 'shot' })),
    } }]
    const draft = createDraft(changes, models, () => '', { images: [] })!
    const shot = draft.items[4]!
    const detail = (maxItems: number) => ({ ...models[0]!, params: { image: { properties: { images: { type: 'array', maxItems } } } } })
    fitDraftReferences(shot, detail(3))
    const active = activeDraftItems(draft, changes)
    expect(active.map(row => row.node)).toEqual(['a', 'b', 'c', 'shot'])
    expect(draftBudget(active.map(() => 10), active.map(row => row.kind === 'audio'), 2, true))
      .toEqual({ first: 48, extra: 48, total: 96, audit: 8 })
    for (const auto of [true, false]) {
      const graph = draftChanges(changes, draft, auto)[0]!.graph!
      let count = 0
      const placed = applyWorkflowGraph(graph, { x: 0, y: 0 }, () => String(++count))
      expect([...placed.idMap.keys()]).toEqual(['a', 'b', 'c', 'shot'])
      expect(placed.nodes).toHaveLength(4)
      expect(placed.edges).toHaveLength(3)
    }
    fitDraftReferences(shot, detail(4))
    expect(activeDraftItems(draft, changes)).toHaveLength(5)
    expect(draftChanges(changes, draft, true)).toEqual(changes)
  })

  it('递归跳过只给弃用参考供图的分支，保留共享图、独立出图、文本和其他图内的同名节点', () => {
    const changes: AssistChange[] = [{ action: 'apply_graph', graph: {
      version: 1,
      nodes: ['shared', 'base', 'drop', 'keep', 'shot', 'poster', 'script'].map(id => ({
        id, x: 0, y: 0, kind: id === 'script' ? 'text' : 'image', data: { model: 'photo' },
      })),
      edges: [
        { source: 'script', target: 'base' }, { source: 'base', target: 'drop' },
        { source: 'shared', target: 'drop' }, { source: 'shared', target: 'keep' },
        { source: 'drop', target: 'shot' }, { source: 'keep', target: 'shot' },
      ],
    } }, { action: 'apply_graph', graph: {
      version: 1, nodes: [{ id: 'drop', kind: 'image', data: { model: 'photo' }, x: 0, y: 0 }], edges: [],
    } }]
    const draft = createDraft(changes, models, () => '', { images: [] })!
    const ref = draft.items.find(row => row.node === 'shot')!.inputs[0]!
    ref.excluded = true
    expect(activeDraftItems(draft, changes).map(row => row.node)).toEqual(['shared', 'keep', 'shot', 'poster', 'drop'])
    const graph = draftChanges(changes, draft)[0]!.graph!
    expect(graph.nodes.map(n => n.id)).toEqual(['shared', 'keep', 'shot', 'poster', 'script'])
    expect(graph.edges).toEqual([{ source: 'shared', target: 'keep' }, { source: 'keep', target: 'shot' }])
    ref.excluded = false
    expect(draftChanges(changes, draft)).toEqual(changes)
  })

  it('补连线只用剩余名额，按新提示词选图，不动已有图和文本', () => {
    const changes: AssistChange[] = ['原图', '蓝天', '路灯', '对白'].map(source => ({ action: 'connect', source, target: 'shot' }))
    changes.push({ action: 'update_prompt', node_id: 'shot', prompt: '路灯下的行人' })
    const fitted = fitAgentConnections(changes, id => id === '对白' ? undefined : { label: id },
      () => ({ remaining: 1, existing: new Set(['原图']), shot: '蓝天' }))
    expect(fitted.map(row => row.source || row.action)).toEqual(['原图', '路灯', '对白', 'update_prompt'])
  })
  it('按镜头选图，优先保留后面的关键角色、场景和道具，保留文本连线与其他镜头', () => {
    const labels = ['李明角色锚点', '咖啡馆场景锚点', '小雨角色锚点', '怀表道具锚点']
    const nodes = labels.map((label, i) => ({ id: 'p' + i, x: 0, y: 0, kind: 'image', data: { label, model: 'photo' } }))
    const changes: AssistChange[] = [{ action: 'apply_graph', graph: {
      version: 1,
      nodes: [...nodes, { id: 'script', kind: 'text', data: {}, x: 0, y: 0 },
        { id: 'shot', kind: 'image', data: { model: 'photo', prompt: '小雨坐在咖啡馆里打开怀表' }, x: 0, y: 0 },
        { id: 'other', kind: 'image', data: { model: 'photo', prompt: '李明推门' }, x: 0, y: 0 }],
      edges: [...nodes.map(node => ({ source: node.id, target: 'shot' })), { source: 'script', target: 'shot' }, { source: 'p0', target: 'other' }],
    } }]
    const draft = createDraft(changes, models, () => '', { images: [] })!
    const shot = draft.items[4]!
    const detail = (maxItems: number) => ({ ...models[0]!, params: { image: { properties: { images: { type: 'array', maxItems } } } } })
    fitDraftReferences(shot, detail(3))
    const graph = draftChanges(changes, draft, true)[0]!.graph!
    expect(graph.edges.filter(e => e.target === 'shot').map(e => e.source)).toEqual(['p1', 'p2', 'p3', 'script'])
    expect(graph.edges.at(-1)).toEqual({ source: 'p0', target: 'other' })
    expect(draftPrice(draft.items, shot, (_, __, inputs) => inputs.length)).toBe(3)
    expect(graph.nodes).toEqual(changes[0]!.graph!.nodes)
    fitDraftReferences(shot, detail(4))
    expect(draftChanges(changes, draft, true)).toEqual(changes)
  })

  it('直接绑定的图片按本镜头点名的图号和名称筛选，from 上游预留位置', () => {
    const images = ['a', 'blue car.png', 'c', 'd'].map((name, i) => ({ name, assetId: 10 + i, url: name }))
    const changes: AssistChange[] = [{ action: 'add_node', label: 'shot', model: 'photo', kind: 'image', prompt: '参考图4 beside a blue car', from: 'source' }]
    const draft = createDraft(changes, models, () => '', { images }, [{
      id: 'source', kind: 'image', label: '原图', prompt: '', content: '', has_media: true, task_id: 0, selected: true, upstream: [], downstream: [],
    }])!
    fitDraftReferences(draft.items[0]!, { ...models[0]!, params: { image: { properties: { images: { type: 'array', maxItems: 3 } } } } })
    expect([...draftReferenceIds(draft).get('shot')!]).toEqual([11, 13])
    expect(supportsDraftInputs(draft.items[0]!, null)).toBe(true)
  })

  it('无明显差异时按模型原顺序，有区分度的提示词优先', () => {
    const refs = [{ label: '01', prompt: '电影感，古宅' }, { label: '02', prompt: '电影感，风车' }, { label: '03', prompt: '电影感，雨伞' }]
    expect(rankShotReferences('电影感', refs)).toEqual([0, 1, 2])
    expect(rankShotReferences('电影感，撑开雨伞', refs)).toEqual([2, 0, 1])
  })
  it('按图片模型的上限检查整图，未生成的上游也占用参考位', () => {
    const parents = ['a', 'b', 'c', 'd']
    const changes: AssistChange[] = [{ action: 'apply_graph', graph: {
      version: 1,
      nodes: [...parents, 'shot'].map(id => ({ id, kind: 'image', data: { model: 'photo' }, x: 0, y: 0 })),
      edges: parents.map(source => ({ source, target: 'shot' })),
    } }]
    const draft = createDraft(changes, models, () => '', { images: [] })!
    const shot = draft.items[4]!
    const detail = { ...models[0]!, params: { image: { properties: { images: { type: 'array', description: '1-3 images' } } } } }
    expect(supportsDraftInputs(shot, detail)).toBe(false)
    expect(supportsDraftInputs(shot, { ...detail, image_input: 'url' })).toBe(false)
    expect(supportsDraftInputs(shot, null)).toBe(true)
    expect(supportsDraftInputs({ ...shot, inputs: shot.inputs.slice(0, 3) }, detail)).toBe(true)
    shot.inputs[1]!.excluded = true
    expect(supportsDraftInputs(shot, detail)).toBe(true)
    expect(draftPrice(draft.items, shot, (_, __, inputs) => inputs.length)).toBe(3)
    expect(draftChanges(changes, draft)[0]?.graph?.edges.map(edge => edge.source)).toEqual(['a', 'c', 'd'])
    expect(draftChanges(changes, draft, true)[0]?.graph?.nodes.map(node => node.id)).toEqual(['a', 'c', 'd', 'shot'])
    expect(changes[0]?.graph?.edges).toHaveLength(4)
  })
  it('keeps the original plan and graph intact when editing only the second video', () => {
    const { changes, draft } = fixture()
    expect(editDraft('第二个镜头换成高清，其他不变。', draft, models)).toBe(true)
    expect(draft.page).toBe(2)
    const result = draftChanges(changes, draft)
    expect(result[1]?.params?.resolution).toBe('1080P')
    expect(changes[1]?.params?.resolution).toBe('480P')
    expect(result[0]?.graph).toEqual(changes[0]?.graph)
    expect(editDraft('第九个镜头换成高清', draft, models)).toBe(false)
    expect(editDraft('1080P 多少钱？', draft, models)).toBeUndefined()
    expect(editDraft('不要换成480P', draft, models)).toBeUndefined()
  })
  it('uses actual quotes, upstream reference roles and supported tiers only', () => {
    const { changes, draft } = fixture()
    const first = draft.items[1]!
    expect(supportsDraftInputs(first, null)).toBe(true)
    expect(supportsDraftInputs(first, { ...models[1]!, gateway_available: true, params: { video: { properties: { prompt: { type: 'string' } } } } })).toBe(false)
    const estimate = (_: string, p: Record<string, unknown>) => p.resolution === '720P' ? 20 : 60
    expect(editDraft('太贵了，先用便宜的看看效果', draft, models, estimate)).toBe(true)
    expect(draft.items[2]?.params.resolution).toBe('720P')
    expect(draftPrice(draft.items, first, (_, p, inputs) => {
      expect(inputs[0]?.role).toBe('reference_image')
      return Number(p.duration) * 5
    })).toBe(50)
    selectDraftModel(first, models[2]!)
    expect(first.params.duration).toBe(10)
    expect(editDraft('改成480P', draft, models)).toBe(false)
    const graph = draftChanges(changes, draft)[0]!.graph!
    expect(graph.nodes[1]?.data).toMatchObject({ model: 'hd', params: { ratio: '16:9', resolution: '1080P' } })
    expect(changes[0]?.graph?.nodes[1]?.data.model).toBe('v')
  })
  it('charges for visual checks and at most one additional visual attempt, not audio retries', () => {
    expect(draftBudget([8, 30, 6], [false, false, true], 2, true)).toEqual({ audit: 4, first: 48, extra: 42, total: 90 })
    expect(draftBudget([0], [false], 0, false)?.total).toBe(0)
    expect(draftBudget([undefined], [false], 0, false)).toBeUndefined()
    expect(draftBudget([20], [false], undefined, true)).toBeUndefined()
  })
  it('round-trips paged choices and pending drafts without a running state', () => {
    const ask = normalizeAgentAsk({ question: '画幅', options: ['横', '竖'], more: [
      { question: '声音', options: ['音乐', '对白', '音乐'], multiple: true },
      { question: '声音', options: ['重复', '重复'] },
    ] })!
    expect(ask.more).toHaveLength(1)
    const group = { page: 1, answers: [{ picks: [0], note: '' }, { picks: [0, 1], note: '轻声' }] }
    expect(groupAnswer(ask, group)).toBe('画幅 横\n声音 音乐、对白、轻声')
    const { draft } = fixture()
    const rows = savedChatRows([{ role: 'assistant', draft, group, planState: 'ready' }])
    expect(JSON.parse(JSON.stringify(rows))[0]).toMatchObject({ draft, group, planState: 'ready' })
    expect(createDraft([{ action: 'add_node', kind: 'text' }], models, () => '', { images: [] })).toBeUndefined()
  })
  it('商品图和复刻图不进入待生成列表，复刻结果还在', () => {
    const changes: AssistChange[] = [{ action: 'apply_graph', graph: {
      version: 1,
      nodes: [
        { id: 'p1', kind: 'image', data: { label: '商品图', model: 'photo', prompt: '原图' }, x: 0, y: 0 },
        { id: 'r1', kind: 'image', data: { label: '复刻图', model: 'photo', prompt: '原图' }, x: 1, y: 0 },
        { id: 'out', kind: 'image', data: { label: '复刻结果', model: 'photo', prompt: '换成商品' }, x: 2, y: 0 },
      ],
      edges: [{ source: 'p1', target: 'out' }, { source: 'r1', target: 'out' }],
    } }]
    const draft = draftWithoutSlots(createDraft(changes, models, () => '', { images: [] }), [
      { node: 'p1', index: 1 },
      { node: 'r1', index: 2 },
    ])
    expect(draft?.items.map(row => row.node)).toEqual(['out'])
    expect(draftChanges(changes, draft!).find(change => change.action === 'apply_graph')?.graph?.nodes).toHaveLength(3)
  })
  it('商品图和复刻图不会因为参考张数不够被丢掉', () => {
    const changes: AssistChange[] = [{ action: 'apply_graph', graph: {
      version: 1,
      nodes: [
        { id: 'p1', kind: 'image', data: { label: '商品图', model: 'photo', prompt: '原图' }, x: 0, y: 0 },
        { id: 'r1', kind: 'image', data: { label: '复刻图', model: 'photo', prompt: '原图' }, x: 1, y: 0 },
        { id: 'extra', kind: 'image', data: { label: '装饰', model: 'photo', prompt: '花' }, x: 2, y: 0 },
        { id: 'out', kind: 'image', data: { label: '复刻结果', model: 'photo', prompt: '换成商品' }, x: 3, y: 0 },
      ],
      edges: [
        { source: 'p1', target: 'out' },
        { source: 'r1', target: 'out' },
        { source: 'extra', target: 'out' },
      ],
    } }]
    const draft = createDraft(changes, models, () => '', { images: [] })!
    const out = draft.items.find(row => row.node === 'out')!
    const detail = { ...models[0]!, params: { image: { properties: { images: { type: 'array', maxItems: 1 } } } } }
    fitDraftReferences(out, detail)
    expect(out.inputs.filter(input => !input.excluded).map(input => input.parent).sort()).toEqual(['p1', 'r1'])
    expect(out.inputs.find(input => input.parent === 'extra')?.excluded).toBe(true)
    expect(supportsDraftInputs(out, detail)).toBe(false)
  })
})
