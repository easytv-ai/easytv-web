import { describe, expect, it } from 'vitest'
import { cloneContentNodeData, type CanvasNodeData } from './canvas-node-kinds'
import { sanitizeGraphForSave } from './canvas-graph-save'
import { canvasTaskPatch } from './canvas-task-apply'
import {
  computeStaleMap,
  generationSnapshot,
  hashSignature,
  inputSnapshotOf,
  makeInputSnapshot,
  outputSignature,
  staleReason,
} from './canvas-upstream'

const imageNode = (overrides: Record<string, any> = {}) => ({
  id: 'i1',
  data: { kind: 'image', model: 'qwen-image-2.0', prompt: '一只橘猫', content: 'https://cdn/a.png', assetId: 7, taskId: 91, ...overrides },
})

describe('outputSignature', () => {
  it('没有产物给空串', () => {
    expect(outputSignature({ kind: 'image' })).toBe('')
    expect(outputSignature(null)).toBe('')
  })

  it('按素材 ID 比较，同一素材的地址、样式和标签不影响输入', () => {
    const base = outputSignature(imageNode().data)
    expect(base).not.toBe('')
    expect(outputSignature(imageNode({ label: '改个名' }).data)).toBe(base)
    expect(outputSignature(imageNode({ position: { x: 9 } }).data)).toBe(base)
    expect(outputSignature(imageNode({ content: 'https://cdn/b.png' }).data)).toBe(base)
    expect(outputSignature(imageNode({ assetId: 8 }).data)).not.toBe(base)
  })

  it('hashSignature 稳定且区分不同文本', () => {
    expect(hashSignature('abc')).toBe(hashSignature('abc'))
    expect(hashSignature('abc')).not.toBe(hashSignature('abd'))
  })
})

describe('输入快照', () => {
  it('拍下模型 / 提示词 / 上游签名，并能读回来', () => {
    const snap = makeInputSnapshot({
      model: 'Kling-2.5',
      prompt: '风把衣角吹起',
      upstream: [{ id: 'i1', data: imageNode().data }],
      at: 1791000000,
    })
    expect(snap.upstream).toHaveLength(1)
    expect(snap.upstream[0]!.sig).toBe(outputSignature(imageNode().data))
    const back = inputSnapshotOf({ inputSnapshot: snap })
    expect(back?.model).toBe('Kling-2.5')
    expect(back?.prompt).toBe('风把衣角吹起')
  })

  it('形状不对就当没有快照', () => {
    expect(inputSnapshotOf({ inputSnapshot: { model: 1 } })).toBeNull()
    expect(inputSnapshotOf({ inputSnapshot: 'x' })).toBeNull()
    expect(inputSnapshotOf({})).toBeNull()
    expect(inputSnapshotOf(null)).toBeNull()
  })
})

describe('staleReason', () => {
  /** 快照记的是"当时的上游"（snapUpstream），当前上游（upstream）是另一回事，两者不同才算过期 */
  const withSnap = (
    data: Record<string, any>,
    upstream: Array<{ id: string, data?: any }> = [],
    snapUpstream: Array<{ id: string, data?: any }> = upstream,
  ) => ({
    id: 'v1',
    data: {
      kind: 'video',
      model: 'Kling-2.5',
      prompt: '风把衣角吹起',
      content: 'https://cdn/v.mp4',
      inputSnapshot: makeInputSnapshot({ model: 'Kling-2.5', prompt: '风把衣角吹起', upstream: snapUpstream }),
      ...data,
    },
    upstream,
  })

  it('没有产物 / 没有快照 / 文本节点都不标', () => {
    expect(staleReason({ id: 'v1', data: { kind: 'video', content: '', inputSnapshot: makeInputSnapshot({ upstream: [] }) }, upstream: [] })).toBeNull()
    expect(staleReason({ id: 'v1', data: { kind: 'video', content: 'https://cdn/v.mp4' }, upstream: [] })).toBeNull()
    expect(staleReason({ id: 't1', data: { kind: 'text', content: '改了文案', inputSnapshot: makeInputSnapshot({ prompt: '原文', upstream: [] }) }, upstream: [] })).toBeNull()
  })

  it('提示词或模型改了就标 input', () => {
    expect(staleReason(withSnap({ prompt: '换个动作' }))).toBe('input')
    expect(staleReason(withSnap({ model: 'Kling-3.0' }))).toBe('input')
  })

  it('上游产物变了、或连线增删了，标 upstream', () => {
    const upstream = [{ id: 'i1', data: imageNode().data }]
    expect(staleReason(withSnap({}, upstream))).toBeNull()
    // 上游重新生成（内容变了）
    const regenerated = [{ id: 'i1', data: imageNode({ content: 'https://cdn/a2.png', assetId: 8 }).data }]
    expect(staleReason(withSnap({}, regenerated, upstream))).toBe('upstream')
    // 上游被撤掉了
    expect(staleReason(withSnap({}, [], upstream))).toBe('upstream')
    // 多接了一个上游
    const two = [...upstream, { id: 'i2', data: imageNode({ assetId: 8 }).data }]
    expect(staleReason(withSnap({}, two, upstream))).toBe('upstream')
  })
})

describe('实际生成输入', () => {
  const image = imageNode()
  const second = { id: 'i2', data: imageNode({ assetId: 8, content: 'https://cdn/b.png' }).data }
  const video: CanvasNodeData = {
    kind: 'video', label: '视频', mode: 'idle', prompt: '风起', model: 'Kling-2.5',
    params: { duration: 5, mode: 'i2v' }, content: 'https://cdn/v.mp4',
  }
  const support = { known: false, roles: new Set<never>(), maxCount: {} }
  const snapshot = generationSnapshot(video, [{ asset_id: 7, role: 'first_frame' }], 'i2v', support)
  const result = { ...video, inputSnapshot: snapshot }

  it('保存重开、整组复制和上游重试失败不影响相同的素材', () => {
    const graph = sanitizeGraphForSave({
      nodes: [image, { id: 'v', data: result }],
      edges: [{ source: 'i1', target: 'v' }],
    })
    const restored = JSON.parse(JSON.stringify(graph))
    expect(computeStaleMap(restored.nodes, restored.edges)).toEqual({})
    const copy = restored.nodes.map((node: { id: string, data: CanvasNodeData }) => ({
      id: node.id + '-copy', data: cloneContentNodeData(node.data),
    }))
    const edges = [{ source: 'i1-copy', target: 'v-copy' }]
    expect(computeStaleMap(copy, edges)).toEqual({})
    Object.assign(copy[0].data, canvasTaskPatch({
      id: 999, status: 'failed', type: 'image', progress: 0, result_text: '', result_url: '', result_asset_id: 0, error_msg: '',
    }, '失败'),
      { content: 'https://cdn/a.png?new=1' })
    expect(computeStaleMap(copy, edges)).toEqual({})
    copy[0].data.assetId = 99
    expect(computeStaleMap(copy, edges)).toEqual({ 'v-copy': 'upstream' })
  })

  it('旧签名也忽略任务编号、地址、节点 ID 和模型大小写', () => {
    const legacy = { model: 'kling-2.5', prompt: ' 风起 ', upstream: [{ id: 'old', sig: '7|123|25|oldhash' }] }
    const data = { ...video, inputSnapshot: legacy }
    expect(staleReason({ id: 'v', data, upstream: [image] })).toBeNull()
    expect(staleReason({ id: 'v', data, upstream: [image, second] })).toBeNull()
    expect(staleReason({ id: 'v', data, upstream: [second] })).toBe('upstream')
  })

  it('首帧模式忽略多余图片、未用文本和未入库的引用，首尾帧互换仍提示', () => {
    const unlinked = { id: 'unlinked', data: imageNode({ assetId: undefined, content: 'https://cdn/c.png' }).data }
    const extra = { id: 't', data: { kind: 'text', content: '不用这段' } }
    expect(staleReason({ id: 'v', data: result, upstream: [image, second, extra, unlinked] })).toBeNull()
    expect(staleReason({ id: 'v', data: result, upstream: [second, image] })).toBe('upstream')
    expect(staleReason({ id: 'v', data: result, upstream: [] })).toBe('upstream')
    const inputSnapshot = generationSnapshot(video, [{ asset_id: 7, role: 'first_frame' }, { asset_id: 8, role: 'last_frame' }], 'fl2v', support)
    const data = { ...video, inputSnapshot }
    expect(staleReason({ id: 'v', data, upstream: [image, second] })).toBeNull()
    expect(staleReason({ id: 'v', data, upstream: [second, image] })).toBe('upstream')
  })

  it('保留提交时模型的素材槽和数量上限，反序列化后也不受清单加载影响', () => {
    const inputSnapshot = generationSnapshot(video, [{ asset_id: 7, role: 'reference' }], 'reference', {
      known: true, roles: new Set(['reference_image']), maxCount: { reference_image: 1 },
    })
    const data = JSON.parse(JSON.stringify({ ...video, inputSnapshot }))
    const audio = { id: 'a', data: { kind: 'audio', content: 'https://cdn/a.mp3', assetId: 23 } }
    expect(staleReason({ id: 'v', data, upstream: [audio, image, second] })).toBeNull()
    expect(staleReason({ id: 'v', data, upstream: [audio, second] })).toBe('upstream')
  })

  it('只有实际生成设置变化才提示，改回后消失', () => {
    const check = (patch: Partial<CanvasNodeData>) => staleReason({ id: 'v', data: { ...result, ...patch }, upstream: [image] })
    expect(check({ prompt: ' 风起 ', model: 'kling-2.5', label: '改名', params: { ...video.params, count: 3, seed: 5 } })).toBeNull()
    expect(check({ params: { ...video.params, duration: 8 } })).toBe('input')
    expect(check({ subjectIds: [1] })).toBe('input')
    expect(check({ model: 'kling-3' })).toBe('input')
    expect(check({ prompt: '下雨' })).toBe('input')
    expect(check({ styleAssetId: 9 })).toBe('upstream')
    expect(check({})).toBeNull()
  })

  it('仅在提示词为空并采用上游文本时跟踪文本内容', () => {
    const blank = { ...video, prompt: '' }
    const inputSnapshot = generationSnapshot(blank, [], 't2v', support, '上游文本')
    const nodes = [{ id: 'v', data: { ...blank, inputSnapshot } }]
    expect(computeStaleMap(nodes, [], () => '上游文本')).toEqual({})
    expect(computeStaleMap(nodes, [], () => '改后')).toEqual({ v: 'upstream' })
  })
})

describe('computeStaleMap', () => {
  it('只把过期的节点挑出来', () => {
    const upstream = { id: 'i1', data: imageNode().data }
    const nodes = [
      upstream,
      {
        id: 'v1',
        data: {
          kind: 'video',
          model: 'Kling-2.5',
          prompt: '风把衣角吹起',
          content: 'https://cdn/v.mp4',
          inputSnapshot: makeInputSnapshot({ model: 'Kling-2.5', prompt: '风把衣角吹起', upstream: [upstream] }),
        },
      },
      {
        id: 'v2',
        data: {
          kind: 'video',
          model: 'Kling-2.5',
          prompt: '另一段',
          content: 'https://cdn/v2.mp4',
          inputSnapshot: makeInputSnapshot({ model: 'Kling-2.5', prompt: '旧的提示词', upstream: [] }),
        },
      },
    ]
    const map = computeStaleMap(nodes, [{ source: 'i1', target: 'v1' }])
    expect(map).toEqual({ v2: 'input' })
  })
})
