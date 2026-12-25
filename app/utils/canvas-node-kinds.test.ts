import { describe, expect, it } from 'vitest'
import {
  appendFxPrompt,
  appendStylePrompt,
  fxPresetPrompt,
  CANVAS_STAGE_SIZE,
  canvasCommentNodeHint,
  canvasNodeShownName,
  canvasFitMediaSize,
  canvasPublicMediaSize,
  canvasRatioSize,
  canvasMediaSizeClose,
  textCardHeight,
  cloneContentNodeData,
  videoPlayerCrop,
  isCanvasSourceAsset,
  isQuietImageResult,
  isRetakeInProgress,
  settledRetakePatch,
  CAMERA_MOVE_VIDEO,
  cameraIdsInPrompt,
  cameraMoveMotionPreview,
  cameraMoveVideoUrl,
  pickHdUpscaleModel,
  expandCameraTokens,
  insertCameraToken,
  stripCameraTokens,
  type CanvasNodeData,
} from './canvas-node-kinds'

describe('textCardHeight', () => {
  it('空内容保持默认高度', () => {
    expect(textCardHeight('', 320)).toBe(CANVAS_STAGE_SIZE.text.h)
    expect(textCardHeight('   ', 252)).toBe(CANVAS_STAGE_SIZE.text.h)
  })

  it('一段反推说明比默认卡片高，但不超过上限', () => {
    const text = '一位年轻的东亚女性，面容清秀端庄，神情平静而略带古典的忧郁，直视镜头。她披着略偏蓬松的栗杏盘发，发丝卷曲堆绕在头顶。一侧垂下一条粗长的波浪发辫搭在胸前，发间点缀着小巧精致的发饰。她特意穿着一件象牙色的蕾丝立领长裙。'
    const height = textCardHeight(text, 252, 16)
    expect(height).toBeGreaterThan(CANVAS_STAGE_SIZE.text.h)
    expect(height).toBeLessThanOrEqual(720)
  })
})

describe('canvasFitMediaSize', () => {
  it('竖图长边对齐 320，和横图占用差不多', () => {
    expect(canvasFitMediaSize(1024, 1792)).toEqual({ w: 183, h: 320 })
  })

  it('横图保持宽度 320，高度随比例变矮', () => {
    expect(canvasFitMediaSize(1920, 1080)).toEqual({ w: 320, h: 180 })
  })

  it('方图是正方形卡片', () => {
    expect(canvasFitMediaSize(1024, 1024)).toEqual({ w: 320, h: 320 })
  })

  it('9:16 长边对齐 320', () => {
    expect(canvasFitMediaSize(1080, 1920)).toEqual({ w: 180, h: 320 })
  })

  it('对话落图按画幅占位，和生成后的卡片同尺寸', () => {
    expect(canvasRatioSize('9:16')).toEqual({ w: 180, h: 320 })
    expect(canvasRatioSize('16:9')).toEqual({ w: 320, h: 180 })
    expect(canvasRatioSize('2:1')).toEqual({ w: 320, h: 160 })
    expect(canvasRatioSize('1:1')).toEqual({ w: 320, h: 320 })
    expect(canvasRatioSize()).toEqual({ w: CANVAS_STAGE_SIZE.image.w, h: CANVAS_STAGE_SIZE.image.h })
  })

  it('极宽图抬最短边，避免扁成一条', () => {
    expect(canvasFitMediaSize(2048, 512)).toEqual({ w: 640, h: 160 })
  })

  it('缺尺寸时回落到空图片节点', () => {
    expect(canvasFitMediaSize(0, 100)).toEqual({ w: CANVAS_STAGE_SIZE.image.w, h: CANVAS_STAGE_SIZE.image.h })
    expect(canvasFitMediaSize(100, 0)).toEqual({ w: CANVAS_STAGE_SIZE.image.w, h: CANVAS_STAGE_SIZE.image.h })
  })

  it('公开画布按 9:16 画成竖卡，不退回空节点的 16:9', () => {
    expect(canvasPublicMediaSize({ kind: 'image', params: { ratio: '9:16' } }, { w: 320, h: 180 })).toEqual({ w: 180, h: 320 })
    expect(canvasPublicMediaSize({ kind: 'video', params: { ratio: '9:16' } })).toEqual({ w: 180, h: 320 })
    expect(canvasPublicMediaSize({ kind: 'image' }, { w: 180, h: 320 })).toEqual({ w: 180, h: 320 })
    expect(canvasPublicMediaSize({ kind: 'video', cropRect: { width: 1080, height: 1920 } })).toEqual({ w: 180, h: 320 })
  })

  it('接近的卡片尺寸视为没变', () => {
    expect(canvasMediaSizeClose({ w: 320, h: 560 }, { w: 321, h: 559 })).toBe(true)
    expect(canvasMediaSizeClose({ w: 320, h: 560 }, { w: 320, h: 180 })).toBe(false)
  })
})

describe('cloneContentNodeData', () => {
  it('复制参考图和主体，并清掉进行中的任务', () => {
    const refs = [{ assetId: 8, url: 'https://cdn/a.png' }]
    const src: CanvasNodeData = {
      kind: 'video',
      label: '视频节点 1',
      content: 'https://cdn/out.mp4',
      prompt: '一只柴犬',
      mode: 'idle',
      refItems: refs,
      refAssetId: 8,
      refUrl: 'https://cdn/a.png',
      subjectIds: [3, 5],
      cameraMove: 'push',
      taskId: 99,
      taskStatus: 'running',
      taskProgress: 40,
      taskError: '',
    }
    const copy = cloneContentNodeData(src, { label: '视频节点 1 副本' })
    expect(copy.refItems).toEqual(refs)
    expect(copy.refItems).not.toBe(refs)
    expect(copy.refUrl).toBe('https://cdn/a.png')
    expect(copy.subjectIds).toEqual([3, 5])
    expect(copy.subjectIds).not.toBe(src.subjectIds)
    expect(copy.prompt).toBe('一只柴犬')
    expect(copy.content).toBe('https://cdn/out.mp4')
    expect(copy.label).toBe('视频节点 1 副本')
    expect(copy.taskId).toBeUndefined()
    expect(copy.taskStatus).toBe('')
    copy.refItems![0]!.url = 'mutated'
    expect(src.refItems![0]!.url).toBe('https://cdn/a.png')
  })

  it('副本可以覆盖 locked：锁定节点复制后解开', () => {
    const src: CanvasNodeData = {
      kind: 'image',
      label: '定妆',
      content: '',
      prompt: '红衣',
      mode: 'idle',
      locked: true,
    }
    expect(cloneContentNodeData(src).locked).toBe(true)
    expect(cloneContentNodeData(src, { locked: false }).locked).toBe(false)
  })
})

describe('cameraMoveVideoUrl', () => {
  it('固定镜头用占位视频，不再套动作', () => {
    expect(cameraMoveVideoUrl('static')).toBe(CAMERA_MOVE_VIDEO)
    expect(cameraMoveMotionPreview('static')).toBe('')
  })

  it('还没有独立片子的运镜回退固定镜头，并标出对应动作', () => {
    expect(cameraMoveVideoUrl('orbit')).toBe(CAMERA_MOVE_VIDEO)
    expect(cameraMoveMotionPreview('orbit')).toBe('orbit')
    expect(cameraMoveVideoUrl('push')).toBe(CAMERA_MOVE_VIDEO)
    expect(cameraMoveMotionPreview('push')).toBe('dolly-in')
  })

  it('未知运镜不套动作', () => {
    expect(cameraMoveVideoUrl('nope')).toBe(CAMERA_MOVE_VIDEO)
    expect(cameraMoveMotionPreview('nope')).toBe('')
    expect(cameraMoveVideoUrl()).toBe(CAMERA_MOVE_VIDEO)
    expect(cameraMoveMotionPreview()).toBe('')
  })
})

describe('pickHdUpscaleModel', () => {
  it('面板选中的模型还在清单里就用它', () => {
    expect(pickHdUpscaleModel({ model: 'topaz-2' }, ['auto-upscale', 'topaz-2'])).toBe('topaz-2')
  })

  it('没选或已下线的模型回落到清单第一条', () => {
    expect(pickHdUpscaleModel({ model: '' }, ['auto-upscale', 'topaz-2'])).toBe('auto-upscale')
    expect(pickHdUpscaleModel({ model: 'gone' }, ['auto-upscale'])).toBe('auto-upscale')
    expect(pickHdUpscaleModel(null, [])).toBe('')
  })
})

describe('insertCameraToken', () => {
  it('没给光标时插到文末', () => {
    expect(insertCameraToken('黄昏沙漠', 'static').prompt).toBe('黄昏沙漠{{cam:static}}')
  })

  it('插到指定光标', () => {
    expect(insertCameraToken('黄昏沙漠公路', 'follow', 2).prompt).toBe('黄昏{{cam:follow}}沙漠公路')
  })

  it('光标在开头就放最前面', () => {
    expect(insertCameraToken('黄昏沙漠', 'tilt-up', 0).prompt).toBe('{{cam:tilt-up}}黄昏沙漠')
  })
})

describe('camera token parse', () => {
  it('按出现顺序读出运镜，允许重复', () => {
    expect(cameraIdsInPrompt('{{cam:static}}黄昏{{cam:follow}}，{{cam:follow}}')).toEqual(['static', 'follow', 'follow'])
  })

  it('生成时把标签展开成运镜文案', () => {
    expect(expandCameraTokens('{{cam:static}}黄昏')).toBe('固定镜头，机位保持稳定黄昏')
  })

  it('去掉全部运镜标签', () => {
    expect(stripCameraTokens('{{cam:static}}黄昏{{cam:follow}}')).toBe('黄昏')
  })
})

describe('appendFxPrompt', () => {
  it('特效展开成文案接在提示词末尾，没选就原样', () => {
    expect(appendFxPrompt('海边日出', 'film')).toBe(`海边日出\n\n${fxPresetPrompt('film')}`)
    expect(appendFxPrompt('海边日出', '')).toBe('海边日出')
    expect(appendFxPrompt('', 'rain')).toBe(fxPresetPrompt('rain'))
  })

  it('已经写过同样的话或 id 未知时不重复、不报错', () => {
    const once = appendFxPrompt('海边日出', 'glow')
    expect(appendFxPrompt(once, 'glow')).toBe(once)
    expect(appendFxPrompt('海边日出', 'nope')).toBe('海边日出')
  })
})

describe('appendStylePrompt', () => {
  const film = { id: 1, name: '电影胶片', prompt: '35mm 胶片颗粒，宽银幕构图', negative: '过曝' }

  it('风格片段接在提示词末尾，没选就原样', () => {
    expect(appendStylePrompt('海边日出', film)).toBe(`海边日出\n\n${film.prompt}\n\n不要：${film.negative}`)
    expect(appendStylePrompt('海边日出', undefined)).toBe('海边日出')
    expect(appendStylePrompt('', film)).toBe(`${film.prompt}\n\n不要：${film.negative}`)
  })

  it('已经写过同样的话或片段为空时不重复、不报错', () => {
    const once = appendStylePrompt('海边日出', film)
    expect(appendStylePrompt(once, film)).toBe(once)
    expect(appendStylePrompt('海边日出', { id: 2, name: '空', prompt: '  ' })).toBe('海边日出')
  })

  it('复制节点时一并复制风格预设，且不共享引用', () => {
    const cloned = cloneContentNodeData({ kind: 'image', prompt: 'x', stylePreset: film } as any)
    expect(cloned.stylePreset).toEqual(film)
    expect(cloned.stylePreset).not.toBe(film)
  })
})

describe('canvasCommentNodeHint', () => {
  const nodes = [
    { id: 'text-1', position: { x: 0, y: 40 }, data: { kind: 'text' as const, content: '后写的一段', label: '', prompt: '' } },
    { id: 'text-3', position: { x: 0, y: 0 }, data: { kind: 'text' as const, content: '一只橘猫在雨夜的东京街头寻找回家的路：霓虹倒影、湿漉漉的柏油路。', label: '', prompt: '' } },
  ]

  it('标题跟卡片编号走，摘要取正文开头，对不上节点时返回空', () => {
    expect(canvasCommentNodeHint(nodes, 'text-3')).toEqual({
      title: '文本1',
      excerpt: '一只橘猫在雨夜的东京街头寻找回家的路：霓虹倒影、湿漉漉的柏油路。',
    })
    expect(canvasCommentNodeHint(nodes, 'text-1')?.title).toBe('文本2')
    expect(canvasCommentNodeHint(nodes, 'missing')).toBeNull()
  })

  it('长摘要保留清理后的全文供悬停查看', () => {
    const text = '夜雨中的街道'.repeat(10)
    const node = { id: 'long', position: { x: 0, y: 0 }, data: { kind: 'text', content: `<p>${text}</p>` } }
    expect(canvasCommentNodeHint([node], node.id)).toMatchObject({
      excerpt: `${text.slice(0, 42)}…`,
      fullText: text,
    })
  })

  it('图片地址不当摘要，有标签时用标签名', () => {
    const image = [{
      id: 'image-2',
      position: { x: 0, y: 0 },
      data: { kind: 'image' as const, content: 'https://tv-oss.easyapi.com/a.png', prompt: '雨夜橘猫', label: '', tag: '打光' },
    }]
    expect(canvasCommentNodeHint(image, 'image-2')).toEqual({ title: '打光', excerpt: '雨夜橘猫' })
  })
})

describe('settledRetakePatch', () => {
  const base = {
    tag: '片段重拍',
    content: 'https://cdn.example/out.mp4',
    retakeParams: { sourceId: 'video-1', sourceLabel: '镜4', start: 0, end: 0.8, total: 5 },
  }

  it('正在生成或还在拼接时保持重拍', () => {
    expect(isRetakeInProgress({ ...base, taskStatus: 'running' })).toBe(true)
    expect(settledRetakePatch({ ...base, taskStatus: 'running' })).toBeNull()
    expect(isRetakeInProgress({ ...base, taskStatus: 'succeeded', retakeStitch: { sourceUrl: 'https://cdn.example/src.mp4', start: 0, end: 4, duration: 5 } })).toBe(true)
    expect(isRetakeInProgress({ ...base, taskStatus: 'failed' })).toBe(true)
  })

  it('成片已经出来就摘掉重拍标记', () => {
    expect(isRetakeInProgress({ ...base, taskStatus: 'succeeded' })).toBe(false)
    expect(settledRetakePatch({ ...base, taskStatus: 'succeeded' })).toEqual({
      tag: '',
      retakeParams: undefined,
      retakeStitch: undefined,
    })
  })
})

describe('上传素材', () => {
  it('有文件、没生成过、也没提示词，当成素材', () => {
    expect(isCanvasSourceAsset({
      kind: 'image',
      content: 'https://cdn.example/up.png',
      prompt: '',
      assetId: 12,
    })).toBe(true)
  })

  it('空节点、生成结果、写了提示词的副本都不是素材', () => {
    expect(isCanvasSourceAsset({ kind: 'image', content: '', prompt: '' })).toBe(false)
    expect(isCanvasSourceAsset({
      kind: 'image',
      content: 'https://cdn.example/out.png',
      prompt: '一个人',
      taskId: 9,
      taskStatus: 'succeeded',
    })).toBe(false)
    expect(isCanvasSourceAsset({
      kind: 'video',
      content: 'https://cdn.example/out.mp4',
      prompt: '一个人走路',
    })).toBe(false)
    expect(isCanvasSourceAsset({
      kind: 'image',
      content: 'https://cdn.example/out.png',
      prompt: '',
      taskStatus: 'failed',
    })).toBe(false)
  })

  it('智能编辑的成片不带底部生成框', () => {
    expect(isQuietImageResult({
      kind: 'image',
      tag: '智能编辑',
      content: 'https://cdn.example/out.png',
      prompt: '换个发型',
      taskStatus: 'succeeded',
    })).toBe(true)
    expect(isQuietImageResult({ kind: 'image', tag: '高清', content: 'https://cdn.example/hd.png' })).toBe(false)
  })
})

describe('canvasNodeShownName', () => {
  it('改过名用角标上的字，不用内部 label', () => {
    expect(canvasNodeShownName({ kind: 'video', title: '跟随拍摄', label: '盘旋抬升' }, 2)).toBe('跟随拍摄')
  })

  it('没改名时和画布角标一样，是类型加序号', () => {
    expect(canvasNodeShownName({ kind: 'video', label: '盘旋抬升' }, 2)).toBe('视频2')
    expect(canvasNodeShownName({ kind: 'text', label: '讲稿' }, 1)).toBe('文本1')
  })
})

describe('半开能力收口', () => {
  it('ffmpeg 已经裁过的视频不再套 CSS 裁切', () => {
    const rect = { x: 0.1, y: 0.2, w: 0.5, h: 0.4, width: 320, height: 240 }
    expect(videoPlayerCrop({ cropRect: rect })).toEqual(rect)
    expect(videoPlayerCrop({ cropRect: rect, params: { videoEditOperation: 'crop' } })).toBeNull()
  })
})
