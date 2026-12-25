import { describe, expect, it } from 'vitest'
import { detachTimelineSource, frameMarks, previewRuns, roughCut, stepTimeline, timelineClock } from './canvas-timeline'
import { arrangeClips, captionLayers, cutClip, fitLayers, layerRows, rulerMarks, sceneArgs, sceneTimes, scorePlan, shotStats, timelineArgs, timelineMedia, transitionDuration, trimClip, type EditClip, type EditLayer } from './canvas-timeline'
import { renderScore } from './canvas-agent-score'
import { sanitizeGraphForSave } from './canvas-graph-save'
import { canvasNodeTitle, canvasStageSize } from './canvas-node-kinds'
import { canvasGenerateTaskType } from './canvas-generate-plan'

const clip: EditClip = {
  name: 'A', assetId: 3, kind: 'video', url: '/upload/a.mp4', duration: 10, start: 2, end: 7,
}

describe('画布智能剪辑', () => {
  it('断开第二条线移除其所有分段，保留同文件的其他节点和直接导入片段', () => {
    const first = { ...clip, sourceNodeId: 'a', volume: 0.5 }
    const second = { ...clip, sourceNodeId: 'b' }
    const third = { ...clip, sourceNodeId: 'c', start: 4, muted: true }
    const parts = cutClip(second, [2])!
    const layers: EditLayer[] = [
      { kind: 'overlay', id: 'o', at: 0, length: 1, x: 0, y: 0, size: 0.5, clip: second, volume: 0 },
      { kind: 'sound', id: 's', at: 0, length: 2, duration: 5, name: 'B', source: second, volume: 1 },
      { kind: 'caption', id: 't', at: 7, length: 3, text: '标题', style: 'classic' },
    ]
    expect(detachTimelineSource('b', [first, ...parts, third], layers)).toEqual({
      editClips: [first, third],
      editLayers: [{ ...layers[2], length: 1 }],
    })
    expect(detachTimelineSource('b', [second, clip])?.editClips).toEqual([clip])
    expect(detachTimelineSource('b', [first, third])).toBeUndefined()
  })

  it('仅断开音频时保留主轨，断开最后一个画面时清空时间线', () => {
    const main = { ...clip, sourceNodeId: 'a' }
    const layers: EditLayer[] = [
      { kind: 'sound', id: 's', at: 0, length: 2, duration: 5, name: 'B', source: { url: '/upload/b.mp3', sourceNodeId: 'b' }, volume: 1 },
    ]
    expect(detachTimelineSource('b', [main], layers)).toEqual({ editLayers: [] })
    expect(detachTimelineSource('a', [main], layers)).toEqual({ editClips: [], editLayers: [] })
  })

  it('按 30 fps 逐帧定位并保留切点，避免百分秒舍入导致回退一帧', () => {
    const track = arrangeClips([clip])
    let at = 0
    for (let i = 1; i <= 31; i++) {
      at = stepTimeline(track, at, 1)
      expect(at).toBe(i / 30)
    }
    expect(timelineClock(at, true)).toBe('00:01:01')
    expect(timelineClock(60 - 1 / 30, true)).toBe('00:59:29')
    const parts = cutClip(clip, [at])!
    expect(parts[0]!.end).toBe(clip.start + at)
    expect(parts[1]!.start).toBe(parts[0]!.end)
    expect(stepTimeline(track, at, -1)).toBe(1)
    expect(stepTimeline(track, 0, -1)).toBe(0)
    expect(stepTimeline(track, track.total, 1)).toBe(track.total)
    expect(cutClip({ ...clip, end: 2.6 }, [0.3])).toHaveLength(2)
  })

  it('按剪辑点跳转，支持非整帧的素材边界和首尾', () => {
    const track = arrangeClips([{ ...clip, end: 3.22 }, clip])
    const cut = track.items[0]!.until
    expect(stepTimeline(track, 0, 1, true)).toBe(cut)
    expect(stepTimeline(track, cut, 1, true)).toBe(track.total)
    expect(stepTimeline(track, track.total, -1, true)).toBe(cut)
    expect(stepTimeline(track, cut, -1, true)).toBe(0)
    expect(stepTimeline(track, cut, 1)).toBe(37 / 30)
    expect(stepTimeline(track, cut, -1)).toBe(36 / 30)
  })

  it('连续分割不换播放器，预加载跳过连续段直达下个素材', () => {
    const parts = cutClip(clip, [1, 2])!
    const next = { ...clip, url: '/upload/b.mp4', start: 7, end: 10 }
    const runs = previewRuns([...parts, next])
    expect(runs.map(run => run.after)).toEqual([3, 3, 3, 4])
    expect(runs[0]!.key).toBe(runs[2]!.key)
    expect(runs[2]!.key).not.toBe(runs[3]!.key)
  })

  it('跳剪、重复片段、图片和显式转场都需要独立准备下一帧', () => {
    const next = { ...clip, start: 7, end: 10 }
    for (const pair of [
      [clip, { ...next, start: 7.2 }],
      [clip, clip],
      [clip, { ...next, kind: 'image' }],
      [{ ...clip, transition: { type: 'fade', duration: 0.5 } }, next],
    ] satisfies EditClip[][]) {
      const runs = previewRuns(pair)
      expect(runs[0]!.after).toBe(1)
      expect(runs[0]!.key).not.toBe(runs[1]!.key)
    }
  })

  it('按输出帧率生成刻度，粗剪保持素材入点并按镜头居中截取', () => {
    expect(frameMarks(2, 1140).slice(0, 4)).toEqual([0, 5 / 30, 10 / 30, 0.5])
    expect(frameMarks(30, 1100)).toEqual(rulerMarks(30, 1100))
    expect(roughCut(clip, [4]).map(c => [c.start, c.end])).toEqual([[2.5, 5.5], [6, 7]])
    expect(roughCut(clip, [])).toMatchObject([{ start: 3, end: 6 }])
  })

  it('导出应用调色、静音、隐藏、文字位置和分离音频入点', () => {
    const args = timelineArgs([
      { clip: { ...clip, brightness: 1.2, muted: true }, file: 'a.mp4', audio: true },
      { clip: { ...clip, hidden: true }, file: 'b.mp4', audio: false },
    ], [
      { layer: { kind: 'caption', id: 't', title: true, style: 'classic', text: 'Title', at: 0, length: 2 }, file: 't.png', audio: false },
      { layer: { kind: 'sound', id: 's', name: 'sound', at: 0, length: 5, duration: 5, volume: 1, start: 2, source: { url: clip.url } }, file: 's.mp4', audio: true },
    ]).join(' ')
    expect(args).toContain('lutrgb=r=val*1.2')
    expect(args).toContain('drawbox=color=black:t=fill')
    expect(args).not.toContain('[0:a:0]')
    expect(args).toContain('overlay=0:226')
    expect(args).toContain('-ss 2 -i s.mp4')
  })

  it('时间轴素材只引用已剪入的源文件，重复裁剪不重复列出，也不冒充画布节点', () => {
    const parts = cutClip(clip, [2])!
    const items = timelineMedia(parts, [
      { kind: 'overlay', id: 'o', at: 0, length: 1, x: 0, y: 0, size: 0.5, clip, volume: 0 },
      { kind: 'sound', id: 's', at: 0, length: 1, duration: 3, name: 'B', source: { url: '/upload/b.mp3', assetId: 4 }, volume: 1 },
      { kind: 'sound', id: 'm', at: 0, length: 1, duration: 1, name: 'C', source: scorePlan(parts), volume: 1 },
    ])
    expect(items.map(item => [item.nodeId, item.asset.id])).toEqual([['', 3], ['', 4]])
    expect(parts.map(part => [part.start, part.end])).toEqual([[2, 4], [4, 7]])
    expect(timelineMedia([], [])).toEqual([])
  })

  it('暗场、画面剧变和手动风格优先级', () => {
    const frames = new Uint8ClampedArray(2 * 8 * 8 * 4)
    const dark = shotStats(frames, 2)
    expect(scorePlan([clip], undefined, [dark]).mood).toBe('cinema')
    for (let y = 0; y < 8; y++)
      frames.fill(255, 64 * y + 32, 64 * y + 64)
    const change = shotStats(frames, 2)
    expect(change.motion).toBeCloseTo(1)
    expect(scorePlan([clip], undefined, [change]).mood).toBe('pulse')
    expect(scorePlan([clip], 'calm', [change]).mood).toBe('calm')
  })

  it('将原视频字幕对齐剪辑区间，自动给重叠的字幕分轨', () => {
    const layers = captionLayers('1\n00:00:01,000 --> 00:00:03,000\nA\n\n2\n00:00:02,500 --> 00:00:06,000\nB', 'gold', 12, 3, 8, 5)
    expect(layers.map(item => [item.at, item.length])).toEqual([[5, 1], [5.5, 2.5]])
    expect(layerRows(layers, 12)).toHaveLength(2)
    expect(fitLayers(layers, 5.5)).toMatchObject([{ at: 5, length: 0.5 }])
    expect(fitLayers(layers, 3)).toHaveLength(0)
  })

  it('转场时长不超过相邻素材，分割后只在最后一段保留', () => {
    const a: EditClip = { ...clip, transition: { type: 'wipeleft', duration: 2 } }
    expect(transitionDuration(a)).toBe(0)
    expect(transitionDuration(a, { ...clip, end: 2.5 })).toBe(0.5)
    expect(cutClip(a, [1])?.map(part => part.transition)).toEqual([undefined, a.transition])
  })

  it('多轨导出保留原音、延迟混音、字幕生效区间和视频接缝', () => {
    const sound: EditLayer = { kind: 'sound', id: 's', at: 1.25, length: 3, duration: 4, volume: 0.35, source: { url: 'music.wav' }, name: 'audio' }
    const caption: EditLayer = { kind: 'caption', id: 'c', at: 3, length: 2, text: '测试', style: 'boxed' }
    const args = timelineArgs([
      { clip: { ...clip, transition: { type: 'fade', duration: 0.5 } }, file: 'a.mp4', audio: true },
      { clip, file: 'b.mp4', audio: false },
    ], [
      { layer: sound, file: 'music.wav', audio: true },
      { layer: caption, file: 'title.png', audio: false },
    ])
    const filter = args[args.indexOf('-filter_complex') + 1]
    expect(filter).toContain('xfade=transition=fade:duration=0.5000:offset=4.5000')
    expect(filter).toContain('volume=0.35,adelay=1250|1250')
    expect(filter).toContain('amix=inputs=2')
    expect(filter).toContain('gte(t,3.0000)*lt(t,5.0000)')
    expect(args).toContain('10.0000')
  })

  it('配乐按实际切点和节奏生成，导出保持采样长度', async () => {
    const plan = scorePlan([{ ...clip, end: 3.25 }, { ...clip, end: 3.6 }])
    expect(plan.mood).toBe('pulse')
    const wave = renderScore(plan.lengths, plan.mood)!
    expect(wave.size).toBe(44 + 2 * 24000 * 2.85)
    const calm = renderScore(plan.lengths, 'calm')!
    expect(new Int16Array(await wave.arrayBuffer(), 44)[3000]).not.toBe(new Int16Array(await calm.arrayBuffer(), 44)[3000])
    expect(renderScore([181])).toBeNull()
  })
  it('独立预览节点，保存时保留素材和入出点，不进入生成流程', () => {
    expect(canvasNodeTitle('timeline', 2, () => '剪辑预览')).toBe('剪辑预览 2')
    expect(canvasStageSize('timeline')).toMatchObject({ w: 480, h: 270 })
    expect(canvasGenerateTaskType('timeline')).toBeNull()
    const editLayers: EditLayer[] = [
      { kind: 'sound', id: 'm', source: scorePlan([clip]), name: 'calm', at: 0, length: 5, duration: 5, volume: 0.4 },
      { kind: 'caption', id: 't', text: '字幕', at: 1, length: 1, style: 'classic' },
    ]
    const graph = sanitizeGraphForSave({ nodes: [{ id: 'timeline-2', data: { kind: 'timeline', editClips: [clip], editLayers } }] })
    expect(graph.nodes[0]?.data).toMatchObject({ editClips: [clip], editLayers })
  })

  it('用选中区间的相对切点拆分，跳过过短的头尾和重复切点', () => {
    const parts = cutClip(clip, [0.1, 1, 1.1, 2.5, 4.9])!
    expect(parts.map(c => [c.start, c.end])).toEqual([[2, 3], [3, 4.5], [4.5, 7]])
    const track = arrangeClips(parts.reverse())
    expect(track.items.map(c => c.offset)).toEqual([0, 2.5, 4])
    expect(track.total).toBe(5)
    expect(cutClip(clip, [])).toBeUndefined()
    expect(clip.start).toBe(2)
  })

  it('拖拽裁剪受源视频和最短时长限制，图片可以延长', () => {
    expect(trimClip(clip, 'start', -2).start).toBe(0)
    expect(trimClip(clip, 'start', 8).start).toBeCloseTo(6.7)
    expect(trimClip(clip, 'end', 0).end).toBeCloseTo(2.3)
    expect(trimClip(clip, 'end', 22).end).toBe(10)
    const image: EditClip = { ...clip, kind: 'image', start: 0, end: 3, duration: 3 }
    expect(trimClip(image, 'start', -1)).toMatchObject({ start: 0, end: 4, duration: 4 })
    expect(trimClip(image, 'end', 12)).toMatchObject({ start: 0, end: 12, duration: 12 })
    expect(clip).toMatchObject({ start: 2, end: 7 })
  })

  it('时间轴按整秒定位，缩放后刻度更精细', () => {
    expect(rulerMarks(0, 1000)).toEqual([0, 1])
    expect(rulerMarks(9.2, 1014)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(rulerMarks(23, 1014)[1]).toBe(2)
    expect(rulerMarks(23, 2028)[1]).toBe(1)
  })

  it('只取 showinfo 的实际镜头切换时间，分析限制在当前片段', () => {
    expect(sceneTimes('[Parsed_showinfo_2 @ 12] n: 0 pts: 12 pts_time:1.25 pos: 0\nignored pts_time:10')).toEqual([1.25])
    expect(sceneArgs(clip).slice(0, 4)).toEqual(['-ss', '2', '-t', '5'])
  })

  it('混合导出图片和视频时补静音，保留原始音轨并统一画幅', () => {
    const args = timelineArgs([
      { clip, file: 'a.mp4', audio: true },
      { clip: { ...clip, kind: 'image', start: 0, end: 3 }, file: 'b.jpg', audio: false },
    ])
    expect(args.slice(1, 7)).toEqual(['-ss', '2', '-t', '5.0000', '-i', 'a.mp4'])
    const filters = args[args.indexOf('-filter_complex') + 1]
    expect(filters).toContain('[0:a:0]')
    expect(filters).toContain('anullsrc')
    expect(filters).toContain('atrim=duration=3.0000')
    expect(filters).toContain('concat=n=2:v=1:a=1')
  })
})
