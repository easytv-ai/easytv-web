import { describe, expect, it } from 'vitest'
import { buildCanvasTaskInputs, canvasGenerationInputs, countUnlinkedCanvasRefs, plannedImageCount, pushCanvasRefImage } from './canvas-task-inputs'
import { canvasVideoModes, canvasVideoSelection, type CanvasRefSupport } from './canvas-reference-support'
import type { CanvasFlowNode } from './canvas-group'
import type { CanvasNodeData } from './canvas-node-kinds'

function node(data: Partial<CanvasNodeData>): { data: CanvasNodeData } {
  return { data: { kind: 'image', label: '图', ...data } as CanvasNodeData }
}

describe('pushCanvasRefImage', () => {
  it('按资产 id 和地址去重', () => {
    const items: Array<{ assetId?: number, url: string, name?: string }> = []
    const seenId = new Set<number>()
    const seenUrl = new Set<string>()
    pushCanvasRefImage(items, seenId, seenUrl, 1, 'https://a')
    pushCanvasRefImage(items, seenId, seenUrl, 1, 'https://b')
    pushCanvasRefImage(items, seenId, seenUrl, 2, 'https://a')
    pushCanvasRefImage(items, seenId, seenUrl, undefined, '')
    expect(items).toEqual([{ assetId: 1, url: 'https://a' }])
  })
})

describe('plannedImageCount', () => {
  it('合并已生成、未生成和上传参考，忽略重复连线、重复素材、文本和蒙版', () => {
    const data = node({ refItems: [{ assetId: 1, url: 'a.png' }, { assetId: 2, url: 'b.png' }], markAssetId: 9 }).data
    const upstream = [
      { id: 'a', ...node({ assetId: 1 }) },
      { id: 'b', ...node({}) },
      { id: 'b', ...node({}) },
      { id: 'c', ...node({}) },
      { id: 'd', ...node({ kind: 'text' }) },
    ] as CanvasFlowNode[]
    expect(plannedImageCount(data, upstream)).toBe(4)
    expect(plannedImageCount(data, upstream.filter(row => row.id !== 'c'))).toBe(3)
  })
})

describe('视频节点自动选择的模式与提交素材', () => {
  const upload = { assetId: 2, url: 'https://example.com/upload.png' }
  const data = node({ kind: 'video', videoMode: 't2v', refItems: [upload] }).data
  const linked = { id: 'a', ...node({ assetId: 1, content: 'https://example.com/linked.png' }) } as CanvasFlowNode
  const support: CanvasRefSupport = { known: true, roles: new Set(['first_frame', 'last_frame', 'reference_image']), maxCount: {} }
  function submit(model: CanvasRefSupport, upstream: CanvasFlowNode[]) {
    const media = [...upstream.map(item => ({ key: 'edge:' + item.id, kind: 'image' })), { key: 'upload:' + upload.url, kind: 'image' }]
    const { mode } = canvasVideoSelection({ current: 't2v', support: model, modes: canvasVideoModes({ support: model }), media })
    return { mode, inputs: canvasGenerationInputs(data, upstream, mode, model) }
  }

  it('单张上传当首帧，连线图在上传图前，第二张当尾帧', () => {
    expect(submit(support, [])).toEqual({ mode: 'fl2v', inputs: [{ asset_id: 2, role: 'first_frame' }] })
    expect(submit(support, [linked])).toEqual({ mode: 'fl2v', inputs: [
      { asset_id: 1, role: 'first_frame' }, { asset_id: 2, role: 'last_frame' },
    ] })
  })

  it('单首帧和纯参考图模型分别提交对应的角色', () => {
    expect(submit({ ...support, roles: new Set(['first_frame']) }, [])).toEqual({
      mode: 'i2v', inputs: [{ asset_id: 2, role: 'first_frame' }],
    })
    expect(submit({ ...support, roles: new Set(['reference_image']) }, [])).toEqual({
      mode: 'imageRef', inputs: [{ asset_id: 2, role: 'reference' }],
    })
  })
})

describe('buildCanvasTaskInputs', () => {
  it('图片节点参考图走 image，并带上风格 / 蒙版', () => {
    const inputs = buildCanvasTaskInputs(
      node({ styleAssetId: 9, markAssetId: 8 }),
      '',
      [{ assetId: 1, url: 'https://a' }],
      [],
    )
    expect(inputs).toEqual([
      { asset_id: 1, role: 'image' },
      { asset_id: 9, role: 'style' },
      { asset_id: 8, role: 'mask' },
    ])
  })

  it('视频 i2v 只把第一张当首帧', () => {
    const inputs = buildCanvasTaskInputs(
      node({ kind: 'video' }),
      'i2v',
      [{ assetId: 1, url: 'https://a' }, { assetId: 2, url: 'https://b' }],
      [],
    )
    expect(inputs).toEqual([{ asset_id: 1, role: 'first_frame' }])
  })

  it('普通视频超过两张连线图时，尾帧与画布显示的第二张一致', () => {
    const refs = [1, 2, 3].map(assetId => ({ assetId, url: String(assetId) }))
    expect(buildCanvasTaskInputs(node({ kind: 'video' }), 'fl2v', refs, [])).toEqual([
      { asset_id: 1, role: 'first_frame' }, { asset_id: 2, role: 'last_frame' },
    ])
  })

  it('预演视频把首尾帧之外的控制图按参考带上', () => {
    const inputs = buildCanvasTaskInputs(
      node({ kind: 'video', previewSubmit: 'first-last-prompt' }),
      'fl2v',
      [
        { assetId: 1, url: 'https://a' },
        { assetId: 2, url: 'https://b' },
        { assetId: 3, url: 'https://depth' },
      ],
      [],
    )
    expect(inputs).toEqual([
      { asset_id: 1, role: 'first_frame' },
      { asset_id: 2, role: 'last_frame' },
      { asset_id: 3, role: 'reference' },
    ])
  })

  it('同一张角色图不重复进 inputs', () => {
    const inputs = buildCanvasTaskInputs(
      node({ castAssetId: 1, setAssetId: 2 }),
      '',
      [{ assetId: 1, url: 'https://cast' }, { assetId: 2, url: 'https://set' }, { assetId: 3, url: 'https://sword' }],
      [],
    )
    expect(inputs).toEqual([
      { asset_id: 1, role: 'character' },
      { asset_id: 2, role: 'scene' },
      { asset_id: 3, role: 'image' },
    ])
  })

  it('提示词里的标记裁图跟正文一起交，不占首尾帧', () => {
    const mark = {
      id: 'm1',
      name: '白帧',
      sourceNodeId: 'a',
      box: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
      assetId: 7,
      url: 'https://crop',
    }
    const inputs = buildCanvasTaskInputs(
      node({
        kind: 'video',
        prompt: '{{mark:m1}}从白帧过渡',
        markElements: [mark, { ...mark, id: 'm2', assetId: 8 }],
      }),
      'fl2v',
      [{ assetId: 1, url: 'https://a' }, { assetId: 2, url: 'https://b' }],
      [],
    )
    expect(inputs).toEqual([
      { asset_id: 1, role: 'first_frame' },
      { asset_id: 2, role: 'last_frame' },
      { asset_id: 7, role: 'reference' },
    ])
  })

  it('图片节点把标记裁图当作参考图', () => {
    const inputs = buildCanvasTaskInputs(
      node({
        prompt: '{{mark:m1}}蛋糕',
        markElements: [{
          id: 'm1',
          name: '蛋糕',
          sourceNodeId: 'a',
          box: { x: 0, y: 0, w: 0.4, h: 0.4 },
          assetId: 4,
          url: 'https://cake',
        }],
      }),
      '',
      [{ assetId: 1, url: 'https://a' }],
      [],
    )
    expect(inputs).toEqual([
      { asset_id: 1, role: 'image' },
      { asset_id: 4, role: 'image' },
    ])
  })

  it('视频全能参考把视频 / 音频单独挂角色', () => {
    const inputs = buildCanvasTaskInputs(
      node({ kind: 'video' }),
      '',
      [{ assetId: 1, url: 'https://a' }],
      [
        { assetId: 3, url: 'https://v', kind: 'video' },
        { assetId: 4, url: 'https://m', kind: 'audio' },
      ],
    )
    expect(inputs).toEqual([
      { asset_id: 1, role: 'reference' },
      { asset_id: 3, role: 'reference_video' },
      { asset_id: 4, role: 'reference_audio' },
    ])
  })
})

describe('countUnlinkedCanvasRefs', () => {
  it('只统计有地址没有资产 id 的参考', () => {
    expect(countUnlinkedCanvasRefs(node({
      lastUrl: 'https://x',
      prompt: '{{mark:m1}}',
      markElements: [{
        id: 'm1',
        name: '标记 1',
        sourceNodeId: 'a',
        box: { x: 0, y: 0, w: 0.2, h: 0.2 },
        url: 'https://crop',
      }],
    }), [
      { url: 'https://a' },
      { assetId: 1, url: 'https://b' },
    ])).toBe(3)
  })
})
