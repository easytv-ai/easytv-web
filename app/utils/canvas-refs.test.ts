import { describe, expect, it } from 'vitest'
import type { CanvasFlowNode } from './canvas-group'
import {
  canvasAssetNodeKind,
  canvasAttachThumbKind,
  canvasConnectedRefs,
  canvasAssetIsImage,
  canvasMediaKindOfUrl,
  canvasNodeLibraryAsset,
  canvasRefAcceptFor,
  canvasFrameThumbs,
  canvasSyncRefFields,
  canvasUploadedRefList,
  nodeHasUploadedImage,
  taskFirstFrameAssetId,
} from './canvas-refs'

describe('canvasNodeLibraryAsset', () => {
  function node(data: Record<string, unknown> = {}): CanvasFlowNode {
    return {
      id: 'result',
      position: { x: 0, y: 0 },
      data: {
        kind: 'image', label: '', prompt: '', mode: 'idle', content: '/upload/result.png',
        taskId: 40, refAssetId: 41, lastAssetId: 42, assetId: 43, ...data,
      },
    }
  }

  it.each(['image', 'video', 'audio'])('只取当前 %s 产物的 ID 和地址，兼容老画布数字字符串', (kind) => {
    const url = 'https://example.test/current?version=2'
    const selected = node({ kind, assetId: '84', content: url, taskStatus: 'succeeded' })
    expect(canvasNodeLibraryAsset([selected], 'result')).toEqual({ id: 84, url })
    expect(canvasNodeLibraryAsset([node()], 'result')).toEqual({ id: 43, url: '/upload/result.png' })
  })

  it('拒绝多选、选择已变化和非媒体节点', () => {
    expect(canvasNodeLibraryAsset([], 'result')).toBeNull()
    expect(canvasNodeLibraryAsset([node(), node()], 'result')).toBeNull()
    expect(canvasNodeLibraryAsset([node()], 'another')).toBeNull()
    for (const kind of ['group', 'text', 'director', 'panorama', 'character', 'edit'])
      expect(canvasNodeLibraryAsset([node({ kind })], 'result')).toBeNull()
  })

  it('不使用参考素材、临时预览、未完成任务或不可靠的资产 ID', () => {
    for (const assetId of [undefined, 0, -2, 3.5, '4e3', true, Number.MAX_SAFE_INTEGER + 1])
      expect(canvasNodeLibraryAsset([node({ assetId })], 'result')).toBeNull()
    for (const content of ['', '文字', 'blob:preview', 'data:image/png;base64,AA=='])
      expect(canvasNodeLibraryAsset([node({ content })], 'result')).toBeNull()
    for (const taskStatus of ['pending', 'running'])
      expect(canvasNodeLibraryAsset([node({ taskStatus })], 'result')).toBeNull()
  })
})

describe('canvasRefAcceptFor', () => {
  it('按节点类型收参考', () => {
    expect(canvasRefAcceptFor('audio')).toEqual(['audio'])
    expect(canvasRefAcceptFor('video')).toEqual(['image', 'video', 'audio'])
    expect(canvasRefAcceptFor('director')).toEqual(['image', 'video', 'audio'])
    expect(canvasRefAcceptFor('image')).toEqual(['image'])
  })
})

describe('canvasMediaKindOfUrl / canvasAttachThumbKind', () => {
  it('按扩展名区分图片视频音频', () => {
    expect(canvasMediaKindOfUrl('https://a/x.mp4?t=1')).toBe('video')
    expect(canvasMediaKindOfUrl('https://a/x.mp4?x-oss-process=video/snapshot,t_1000,f_jpg')).toBe('image')
    expect(canvasMediaKindOfUrl('https://a/x.wav')).toBe('audio')
    expect(canvasMediaKindOfUrl('https://a/x.png')).toBe('image')
    expect(canvasAssetIsImage({ type: 'other', mime: 'image/jpeg', url: 'https://a/last.jpg' })).toBe(true)
    expect(canvasAssetIsImage({ type: 'video', url: 'https://a/shot.mp4' })).toBe(false)
    expect(canvasAssetIsImage({ type: 'image', url: 'https://a/shot.mp4?x-oss-process=video/snapshot,t_1,f_jpg' })).toBe(true)
    expect(canvasAttachThumbKind('voice', 'https://a/x.png')).toBe('audio')
    expect(canvasAttachThumbKind('ref', 'https://a/x.webm')).toBe('video')
  })
})

describe('canvasFrameThumbs', () => {
  it('首尾帧槽跳过连进来的视频，用末帧图片当首帧', () => {
    const thumbs = [
      { key: 'edge:1', url: 'https://a/shot.mp4', kind: 'video' as const },
      { key: 'upload:https://a/frame.jpg', url: 'https://a/frame.jpg', kind: 'image' as const },
    ]
    const slots = canvasFrameThumbs(thumbs, 'fl2v')
    expect(slots.first?.url).toBe('https://a/frame.jpg')
    expect(slots.last).toBeNull()
  })

  it('两张图分别落在首帧和尾帧', () => {
    const thumbs = [
      { key: 'upload:https://a/a.jpg', url: 'https://a/a.jpg', kind: 'image' as const },
      { key: 'last', url: 'https://a/b.jpg', kind: 'image' as const },
    ]
    const slots = canvasFrameThumbs(thumbs, 'fl2v')
    expect(slots.first?.url).toBe('https://a/a.jpg')
    expect(slots.last?.url).toBe('https://a/b.jpg')
  })
})

describe('taskFirstFrameAssetId', () => {
  it('只认 first_frame', () => {
    expect(taskFirstFrameAssetId([
      { asset_id: 661, role: 'reference_video' },
      { asset_id: 680, role: 'first_frame' },
    ])).toBe(680)
    expect(taskFirstFrameAssetId([{ asset_id: 661, role: 'reference_video' }])).toBe(0)
  })

  it('节点上已经有图就不再覆盖', () => {
    expect(nodeHasUploadedImage({ refUrl: 'https://a/frame.jpg', refAssetId: 680 })).toBe(true)
    expect(nodeHasUploadedImage({ refUrl: '' })).toBe(false)
  })
})

describe('canvasUploadedRefList / canvasSyncRefFields', () => {
  it('优先 refItems，否则回落到单张 refUrl', () => {
    expect(canvasUploadedRefList({ refItems: [{ assetId: 1, url: ' https://a ' }] })).toEqual([{ assetId: 1, url: 'https://a' }])
    expect(canvasUploadedRefList({ refUrl: 'https://b', refAssetId: 2 })).toEqual([{ assetId: 2, url: 'https://b' }])
    expect(canvasUploadedRefList(null)).toEqual([])
  })

  it('写回字段以第一张为准', () => {
    expect(canvasSyncRefFields([{ assetId: 3, url: 'https://c' }, { url: 'https://d' }])).toEqual({
      refItems: [{ assetId: 3, url: 'https://c' }, { url: 'https://d' }],
      refUrl: 'https://c',
      refAssetId: 3,
    })
  })
})

describe('canvasConnectedRefs', () => {
  const peers: Record<string, { id: string, kind: string, assetId: number, url: string }> = {
    img: { id: 'img', kind: 'image', assetId: 1, url: 'https://a/cat.png' },
    vid: { id: 'vid', kind: 'video', assetId: 5, url: 'https://a/clip.mp4' },
    aud: { id: 'aud', kind: 'audio', assetId: 8, url: 'https://a/bgm.mp3' },
    txt: { id: 'txt', kind: 'text', assetId: 0, url: '一只猫' },
    sheet: { id: 'sheet', kind: 'image', assetId: 9, url: 'https://a/sheet.png' },
    out: { id: 'out', kind: 'image', assetId: 2, url: 'https://a/out.png' },
  }

  it('视频节点把连进来的视频算进参考，图片节点不算', () => {
    const edges = [
      { id: 'e1', source: 'vid', target: 'out' },
      { id: 'e2', source: 'img', target: 'out' },
      { id: 'e3', source: 'aud', target: 'out' },
      { id: 'e4', source: 'txt', target: 'out' },
    ]
    const onVideo = canvasConnectedRefs('out', 'video', edges, id => peers[id] || null)
    expect(onVideo.map(item => item.kind)).toEqual(['video', 'image', 'audio'])
    expect(onVideo[0]).toMatchObject({ id: 'vid', edgeId: 'e1', assetId: 5, kind: 'video' })
    expect(canvasConnectedRefs('out', 'image', edges, id => peers[id] || null).map(item => item.id)).toEqual(['img'])
  })

  it('从当前节点连出去的下游图片不算参考', () => {
    const edges = [
      { id: 'in', source: 'img', target: 'out' },
      { id: 'down', source: 'out', target: 'sheet' },
    ]
    expect(canvasConnectedRefs('out', 'image', edges, id => peers[id] || null).map(item => item.id)).toEqual(['img'])
    expect(canvasConnectedRefs('sheet', 'image', edges, id => peers[id] || null).map(item => item.id)).toEqual(['out'])
  })
})

describe('canvasAssetNodeKind', () => {
  it('只把图片视频音频落成节点', () => {
    expect(canvasAssetNodeKind({ type: 'image' })).toBe('image')
    expect(canvasAssetNodeKind({ type: 'folder' })).toBeNull()
  })
})
