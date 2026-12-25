import { viralCuesFromSrt } from './canvas-viral-audio'
import { newClipId } from './timeline'
import type { ScoreMood } from './canvas-agent-score'
import { SPLIT_MIN_PART, splitTimeRanges } from './canvas-video-merge'

/** Timeline entries are snapshots. Cutting a clip never mutates its source node or file. */
export type EditClip = {
  sourceNodeId?: string
  kind: 'image' | 'video'
  transition?: { type: Transition, duration: number }
  volume?: number
  /** 配音延长画面时，保留原出点并定格该帧。 */
  freezeTail?: number
  brightness?: number
  markers?: number[]
  hidden?: boolean
  muted?: boolean
  url: string
  assetId?: number
  name: string
  duration: number
  start: number
  end: number
}

export const transitions = ['fade', 'fadeblack', 'fadewhite', 'wipeleft', 'wiperight', 'wipeup', 'wipedown'] as const
export type Transition = typeof transitions[number]
export type CaptionStyle = 'classic' | 'boxed' | 'gold'

type LayerTime = { id: string, at: number, length: number, disabled?: boolean }
export type Caption = LayerTime & { kind: 'caption', text: string, style: CaptionStyle, title?: boolean, watermark?: boolean }
export type Sound = LayerTime & {
  kind: 'sound'
  start?: number
  duration: number
  name: string
  volume: number
  source: { url: string, assetId?: number, sourceNodeId?: string } | { mood: ScoreMood, lengths: number[] }
}
export type Overlay = LayerTime & { kind: 'overlay', clip: EditClip, x: number, y: number, size: number, volume: number }
export type EditLayer = Caption | Sound | Overlay

/** A separate list for reusing source media from a cut, including direct imports. */
export function timelineMedia(clips: EditClip[], layers: EditLayer[]) {
  const items = new Map<string | number, { id?: number, type: 'image' | 'video' | 'audio', url: string, name: string, sourceNodeId?: string }>()
  function add(clip: EditClip) {
    const key = clip.assetId || clip.url
    if (!items.has(key))
      items.set(key, { id: clip.assetId, type: clip.kind, url: clip.url, name: clip.name, sourceNodeId: clip.sourceNodeId })
  }
  clips.forEach(add)
  for (const layer of layers) {
    if (layer.kind === 'overlay')
      add(layer.clip)
    if (layer.kind === 'sound' && 'url' in layer.source && !items.has(layer.source.assetId || layer.source.url))
      items.set(layer.source.assetId || layer.source.url, { id: layer.source.assetId, type: 'audio', url: layer.source.url, name: layer.name, sourceNodeId: layer.source.sourceNodeId })
  }
  return Array.from(items.values(), asset => ({ nodeId: '', asset }))
}

export function transitionDuration(clip: EditClip, next?: EditClip) {
  if (!next || !clip.transition || !transitions.includes(clip.transition.type))
    return 0
  return Math.max(0, Math.min(clip.end - clip.start, next.end - next.start, clip.transition.duration, 3))
}

export function fitLayers(layers: EditLayer[], total: number) {
  return layers.flatMap((layer): EditLayer[] => {
    const at = Math.max(0, layer.at)
    const length = Math.min(layer.length, total - at)
    if (!Number.isFinite(length) || length < 0.01)
      return []
    return [{ ...layer, at, length }]
  })
}

export function detachTimelineSource(sourceNodeId: string, clips: EditClip[] = [], layers: EditLayer[] = []) {
  const editClips = clips.filter(clip => clip.sourceNodeId !== sourceNodeId)
  const editLayers = layers.filter((layer) => {
    if (layer.kind === 'overlay')
      return layer.clip.sourceNodeId !== sourceNodeId
    if (layer.kind === 'sound' && 'url' in layer.source)
      return layer.source.sourceNodeId !== sourceNodeId
    return true
  })
  if (editClips.length === clips.length)
    return editLayers.length === layers.length ? undefined : { editLayers }
  return { editClips, editLayers: fitLayers(editLayers, arrangeClips(editClips).total) }
}

export function captionLayers(srt: string, style: CaptionStyle, total: number, offset = 0, limit = total, from = 0) {
  return fitLayers(viralCuesFromSrt(srt).map(cue => ({
    id: newClipId(), kind: 'caption', text: cue.text, style,
    at: Math.max(from, offset + cue.start), length: Math.min(limit, offset + cue.end) - Math.max(from, offset + cue.start),
  })), total)
}

export function layerRows(layers: EditLayer[], total: number) {
  const rows: EditLayer[][] = []
  const fitted = fitLayers(layers, total).sort((a, b) => a.at - b.at)
  for (const kind of ['caption', 'overlay', 'sound']) {
    for (const layer of fitted.filter(item => item.kind === kind)) {
      const row = rows.find(items => items[0]?.kind === kind && items.at(-1)!.at + items.at(-1)!.length <= layer.at + 0.001)
      if (row) row.push(layer)
      else rows.push([layer])
    }
  }
  return rows
}

export type ShotStats = { light: number, motion: number }

// Each thumbnail is downscaled to an 8 x 8 block. Compare corresponding pixels between frames.
export function shotStats(pixels: Uint8ClampedArray, frames: number): ShotStats {
  let light = 0
  let change = 0
  const luminance: number[] = []
  for (let i = 0; i < pixels.length; i += 4) {
    const value = (pixels[i]! * 0.299 + pixels[i + 1]! * 0.587 + pixels[i + 2]! * 0.114) / 255
    light += value
    if ((i / 4) % (frames * 8) >= 8)
      change += Math.abs(value - luminance[luminance.length - 8]!)
    luminance.push(value)
  }
  return { light: light / luminance.length, motion: frames > 1 ? change / ((frames - 1) * 64) : 0 }
}

export function scorePlan(clips: EditClip[], mood?: ScoreMood, stats: ShotStats[] = []) {
  const { items, total } = arrangeClips(clips)
  const lengths = items.map(item => item.length)
  const average = total / Math.max(items.length, 1)
  const motion = stats.reduce((sum, s) => sum + s.motion, 0) / Math.max(stats.length, 1)
  const light = stats.length ? stats.reduce((sum, s) => sum + s.light, 0) / stats.length : 0.5
  const brisk = average < 3 || motion > 0.17
  return { lengths, mood: mood ?? (brisk ? 'pulse' : light < 0.3 || average > 6 ? 'cinema' : 'calm') } as const
}

// Same rasterization for browser preview and export, including CJK and multiline captions.
export function drawCaption(canvas: HTMLCanvasElement, caption: Caption) {
  canvas.width = 1280
  canvas.height = 200
  const ctx = canvas.getContext('2d')!
  if (caption.watermark) {
    ctx.font = '28px sans-serif'
    ctx.textAlign = 'right'
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    ctx.fillRect(1244 - ctx.measureText(caption.text).width, 143, ctx.measureText(caption.text).width + 16, 46)
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.fillText(caption.text, 1252, 176)
    return
  }
  ctx.font = 'bold 42px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const lines = caption.text.split('\n').flatMap(line => line.match(/.{1,25}/gu) ?? []).slice(0, 3)
  lines.forEach((line, i) => {
    const y = 134 - (lines.length - 1 - i) * 52
    if (caption.style === 'boxed') {
      ctx.fillStyle = 'rgba(0,0,0,.7)'
      const width = Math.min(1160, ctx.measureText(line).width) + 34
      ctx.fillRect(640 - width / 2, y - 26, width, 52)
    }
    ctx.strokeStyle = '#111'
    ctx.lineWidth = 5
    ctx.strokeText(line, 640, y, 1160)
    ctx.fillStyle = caption.style === 'gold' ? '#ffda60' : '#fff'
    ctx.fillText(line, 640, y, 1160)
  })
}

export function arrangeClips(clips: EditClip[]) {
  let total = 0
  const items = clips.map((clip, index) => {
    const offset = total
    const length = clip.end - clip.start
    total += length
    return { clip, index, offset, length, until: total }
  })
  return { items, total }
}

// Continuous cuts share a decoder. A transition needs a separate, paused
// incoming frame even when the two ranges touch in the same source.
export function previewRuns(clips: EditClip[]) {
  const runs: { key: string, after: number }[] = []
  for (const [index, clip] of clips.entries()) {
    const prev = clips[index - 1]
    const continuous = prev?.kind === 'video' && clip.kind === 'video' && prev.url === clip.url
      && Math.abs(prev.end - clip.start) < 0.001 && !transitionDuration(prev, clip)
    const run = continuous ? runs[index - 1]! : { key: `${index}:${clip.start}:${clip.url}`, after: index }
    run.after = index + 1
    runs.push(run)
  }
  return runs
}

export function trimClip(clip: EditClip, edge: 'start' | 'end', value: number): EditClip {
  if (!Number.isFinite(value) || clip.end - clip.start < SPLIT_MIN_PART - 0.001)
    return clip
  if (clip.kind === 'image') {
    const end = Math.max(SPLIT_MIN_PART, edge === 'end' ? value : clip.end - value)
    return { ...clip, end, duration: end }
  }
  const limit = edge === 'start'
    ? Math.max(0, Math.min(value, clip.end - SPLIT_MIN_PART))
    : Math.min(clip.duration, Math.max(value, clip.start + SPLIT_MIN_PART))
  return { ...clip, [edge]: limit }
}

export function rulerMarks(total: number, width: number) {
  const seconds = total || 1
  const minStep = seconds * 72 / Math.max(72, width)
  const unit = Math.pow(10, Math.max(0, Math.floor(Math.log10(minStep))))
  const step = ([1, 2, 5, 10].find(n => n * unit >= minStep) ?? 10) * unit
  return Array.from({ length: Math.floor(seconds / step) + 1 }, (_, i) => i * step)
}

const FPS = 30

export function timelineClock(seconds: number, frames = false) {
  const count = Math.max(0, Math.floor(seconds * FPS + 1e-7))
  const whole = Math.floor(count / FPS)
  const parts = [Math.floor(whole / 60), whole % 60]
  if (frames) parts.push(count % FPS)
  return parts.map(n => String(n).padStart(2, '0')).join(':')
}

export function stepTimeline(track: ReturnType<typeof arrangeClips>, time: number, direction: -1 | 1, byCut = false) {
  if (byCut) {
    if (direction < 0)
      return track.items.findLast(item => item.offset < time - 1e-7)?.offset ?? 0
    return track.items.find(item => item.until > time + 1e-7)?.until ?? track.total
  }
  const frame = direction < 0 ? Math.ceil(time * FPS - 1e-7) - 1 : Math.floor(time * FPS + 1e-7) + 1
  return Math.max(0, Math.min(track.total, frame / FPS))
}

// Keep frame ticks aligned to the 30 fps output as the timeline zoom changes.
export function frameMarks(seconds: number, width: number) {
  const step = [1, 2, 5, 10, 15].find(frames => width * frames >= seconds * FPS * 60)
  if (!step) return rulerMarks(seconds, width)
  return Array.from({ length: Math.floor(seconds * FPS / step) + 1 }, (_, i) => i * step / FPS)
}

export function roughCut(clip: EditClip, cuts: number[]) {
  return (cutClip(clip, cuts) ?? [clip]).map((part) => {
    const trim = Math.max(0, (part.end - part.start - 3) / 2)
    return { ...part, start: part.start + trim, end: part.end - trim }
  })
}

export function clipLight(clip: EditClip) {
  return Number.isFinite(clip.brightness) ? Math.max(0.5, Math.min(1.5, clip.brightness!)) : 1
}

export function cutClip(clip: EditClip, seconds: number[]) {
  const length = clip.end - clip.start
  const ranges = splitTimeRanges(seconds, length)
  return ranges?.map(({ start, end }) => ({
    ...clip,
    transition: end === length ? clip.transition : undefined,
    start: clip.start + start,
    end: end === length ? clip.end : clip.start + end,
  }))
}

export function sceneTimes(log: string) {
  return Array.from(log.matchAll(/showinfo[^\n]*?\bpts_time:\s*([\d.]+)/g), match => Number(match[1]))
}

export function sceneArgs(clip: EditClip) {
  return [
    '-ss', String(clip.start), '-t', String(clip.end - clip.start), '-i', 'scene.mp4',
    '-an', '-vf', 'scale=320:-2,select=gt(scene\\,0.32),showinfo', '-f', 'null', '-',
  ]
}

export type RenderLayer = { layer: EditLayer, file: string, audio: boolean }

export function timelineArgs(inputs: { clip: EditClip, file: string, audio: boolean }[], layers: RenderLayer[] = [], size = { width: 1280, height: 720 }, copyVideoInput?: string[]) {
  const frame = size.width + ':' + size.height
  const args = ['-y']
  const filters: string[] = []
  const track = arrangeClips(inputs.map(input => input.clip))
  const joins = track.items.map(({ clip, index }) => transitionDuration(clip, inputs[index + 1]?.clip))
  const effects = joins.some(Boolean)
  const pads: string[] = []
  const audio = (i: number) => '[' + i + ':a:0]asetpts=PTS-STARTPTS,aresample=44100,aformat=channel_layouts=stereo'
  for (const [i, { clip, file, audio: audible }] of inputs.entries()) {
    const length = (clip.end - clip.start).toFixed(4)
    if (clip.kind === 'image')
      args.push('-loop', '1', '-framerate', '30')
    else
      args.push('-ss', String(clip.start))
    const tail = Math.max(0, clip.freezeTail || 0)
    args.push('-t', (clip.end - clip.start - tail).toFixed(4), '-i', file)
    // Pre-roll a still of the incoming shot. Audio and absolute layer times stay unchanged.
    const lead = joins[i - 1]
    const pad = (lead ? ',tpad=start_mode=clone:start_duration=' + lead.toFixed(4) : '')
      + (tail ? ',tpad=stop_mode=clone:stop_duration=' + tail.toFixed(4) : '')
    const light = clipLight(clip)
    const grade = clip.hidden ? ',drawbox=color=black:t=fill' : light === 1 ? '' : ',lutrgb=r=val*' + light + ':g=val*' + light + ':b=val*' + light
    if (!copyVideoInput)
      filters.push('[' + i + ':v:0]setpts=PTS-STARTPTS,fps=30,scale=' + frame + ':force_original_aspect_ratio=decrease:force_divisible_by=2,pad=' + frame + ':(ow-iw)/2:(oh-ih)/2,setsar=1' + grade + ',format=yuv420p' + pad + ',settb=AVTB[v' + i + ']')
    const sound = audible && !clip.muted ? audio(i) + ',volume=' + Number(clip.volume ?? 1) + ',apad' : 'anullsrc=r=44100:cl=stereo'
    filters.push(sound + ',atrim=duration=' + length + '[a' + i + ']')
    pads.push((effects || copyVideoInput ? '' : '[v' + i + ']') + '[a' + i + ']')
  }
  let video = 'v'
  const concat = effects || copyVideoInput ? ':v=0:a=1[a]' : ':v=1:a=1[v][a]'
  filters.push(pads.join('') + 'concat=n=' + inputs.length + concat)
  if (effects) {
    video = 'v0'
    for (let i = 1; i < inputs.length; i++) {
      const prev = track.items[i - 1]!
      const d = joins[i - 1]!
      const join = d
        ? 'xfade=transition=' + prev.clip.transition!.type + ':duration=' + d.toFixed(4) + ':offset=' + (prev.until - d).toFixed(4)
        : 'concat=n=2:v=1:a=0'
      filters.push('[' + video + '][v' + i + ']' + join + ',fps=30,settb=AVTB[j' + i + ']')
      video = 'j' + i
    }
  }
  const mix = ['[a]']
  for (const [index, { layer, file, audio: audible }] of layers.entries()) {
    const i = inputs.length + index
    const at = layer.at.toFixed(4)
    const end = (layer.at + layer.length).toFixed(4)
    if (layer.kind === 'overlay' && layer.clip.kind === 'video')
      args.push('-ss', String(layer.clip.start))
    if (layer.kind === 'sound' && layer.start)
      args.push('-ss', String(layer.start))
    args.push('-i', file)
    if (layer.kind !== 'sound') {
      const image = layer.kind === 'caption' || layer.clip.kind === 'image'
      let x = 0
      let y = layer.kind === 'caption' && layer.title ? Math.round(size.height * 226 / 720) : size.height - Math.round(size.width * 200 / 1280)
      let scale = size.width === 1280 ? '' : 'scale=' + size.width + ':-2,'
      if (layer.kind === 'overlay') {
        const width = Math.max(2, Math.round(size.width / 2 * layer.size)) * 2
        const height = Math.max(2, Math.round(size.height / 2 * layer.size)) * 2
        x = Math.round((size.width - width) * layer.x)
        y = Math.round((size.height - height) * layer.y)
        scale = 'scale=' + width + ':' + height + ':force_original_aspect_ratio=decrease:force_divisible_by=2,pad=' + width + ':' + height + ':(ow-iw)/2:(oh-ih)/2,'
      }
      const shift = image ? '' : '+' + at + '/TB'
      filters.push('[' + i + ':v:0]' + scale + 'setpts=PTS-STARTPTS' + shift + '[l' + i + ']')
      filters.push('[' + video + '][l' + i + ']overlay=' + x + ':' + y + ":enable='gte(t," + at + ')*lt(t,' + end + ")'[o" + i + ']')
      video = 'o' + i
    }
    if (layer.kind !== 'caption' && audible && layer.volume > 0) {
      const delay = Math.round(layer.at * 1000)
      filters.push(audio(i) + ',atrim=duration=' + layer.length.toFixed(4) + ',volume=' + Number(layer.volume) + ',adelay=' + delay + '|' + delay + '[m' + i + ']')
      mix.push('[m' + i + ']')
    }
  }
  if (mix.length > 1)
    filters.push(mix.join('') + 'amix=inputs=' + mix.length + ':duration=first:normalize=0,alimiter=limit=0.97:level=false[mixed]')
  // 拼接流放在最后，原素材和配乐仍沿用完整渲染时的输入编号与混音规则。
  const videoMap = copyVideoInput ? (inputs.length + layers.length) + ':v:0' : '[' + video + ']'
  const encode = copyVideoInput ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast']
  return [
    ...args, ...(copyVideoInput ?? []), '-filter_complex', filters.join(';'), '-map', videoMap, '-map', mix.length > 1 ? '[mixed]' : '[a]',
    '-t', track.total.toFixed(4), ...encode, '-c:a', 'aac', '-movflags', '+faststart', 'timeline.mp4',
  ]
}
