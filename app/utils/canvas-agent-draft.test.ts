import { describe, expect, it } from 'vitest'
import type { GenerationModel } from '~/types/creative'
import { createDraft, draftBudget, draftChanges, draftPrice, editDraft, groupAnswer, selectDraftModel, supportsDraftInputs } from './canvas-agent-draft'
import { normalizeAgentAsk, type AssistChange } from './canvas-assist'
import { savedChatRows } from './canvas-chat-text-run'

const models = [
  { model: 'photo', type: 'image', priced: true },
  { model: 'v', type: 'video', priced: true, resolutions: ['480P', '720P', '1080P'], durations: [5, 10] },
  { model: 'hd', type: 'video', priced: true, resolutions: ['1080P'], durations: [5] },
] as GenerationModel[]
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
})
