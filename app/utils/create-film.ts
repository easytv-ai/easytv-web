import type { TimelineInputs } from '~/types/creative'
import { captionLayers, type EditClip, type EditLayer } from './canvas-timeline'
import { probeMediaDuration } from './canvas-video-frame'
import { MergeVideoError, type MergeVideoProgress } from './canvas-video-merge'
import { mergeVideoBlobs, mixBgmBlobs, renderTimeline } from './canvas-video-merge.ffmpeg'
import { resolveMediaUrl } from './media'
import { clipDurationWithVoice, TIMELINE_MIN_SEGMENT } from './timeline'

type Progress = (progress: MergeVideoProgress) => void

function size(aspect: string | undefined, preview: boolean) {
  const [long, short] = preview ? [854, 480] : [1280, 720]
  return { width: aspect === '9:16' || aspect === '1:1' ? short : long, height: aspect === '9:16' ? long : short }
}

function watermark(length: number): EditLayer {
  return { id: 'watermark', kind: 'caption', watermark: true, style: 'classic', at: 0, length, text: 'EasyTV.ai' }
}

export async function renderStudioFilm(
  sources: { url: string, seconds: number, id: string }[], aspect: string | undefined, mark: boolean, report: Progress,
) {
  if (!mark)
    return mergeVideoBlobs(sources.map(item => item.url), report)
  const clips: EditClip[] = []
  let total = 0
  for (const source of sources) {
    const duration = await probeMediaDuration(source.url) || source.seconds
    if (!(duration > 0)) throw new MergeVideoError('read', clips.length + 1)
    clips.push({ kind: 'video', name: source.id, url: source.url, duration, start: 0, end: duration })
    total += duration
  }
  return renderTimeline(clips, report, [watermark(total)], size(aspect, false))
}

// 按时间线快照排好每一段。配音过长只延长定格，不能把出点之后的画面带回来。
export async function studioTracks(input: TimelineInputs) {
  const clips: EditClip[] = []
  const layers: EditLayer[] = []
  const durations = new Map<string, number>()
  async function measure(url: string) {
    if (!durations.has(url)) durations.set(url, await probeMediaDuration(url))
    return durations.get(url)!
  }
  let total = 0
  for (const [i, item] of input.clips.entries()) {
    const url = resolveMediaUrl(item.url)
    const duration = await measure(url) || item.duration
    if (!(duration > 0)) throw new MergeVideoError('read', i + 1)
    const start = item.in && item.in > 0 && item.in < duration - TIMELINE_MIN_SEGMENT ? item.in : 0
    const end = item.out && item.out > start + TIMELINE_MIN_SEGMENT ? Math.min(duration, item.out) : duration
    const voice = resolveMediaUrl(item.voice_url)
    const voiceSeconds = voice ? await measure(voice) : 0
    const length = clipDurationWithVoice(end - start, voiceSeconds)
    const name = item.clip_id || item.node_id
    clips.push({
      kind: 'video', name, assetId: item.asset_id, url, duration, start, end: start + length,
      volume: item.orig_volume ?? 1, freezeTail: Math.max(0, length - (end - start)),
    })
    if (voice && item.voice_volume !== 0) {
      layers.push({
        id: 'voice-' + i, name, kind: 'sound', at: total + 0.15, length: length - 0.15,
        volume: item.voice_volume ?? 1, duration: voiceSeconds || length, source: { url: voice, assetId: item.voice_asset_id },
      })
    }
    if (input.timeline.subtitles && !input.subtitle_text) {
      const inset = Math.min(0.2, length / 10)
      const cues = item.cues?.length ? item.cues : [{ start: inset, dur: length - 2 * inset, text: item.text }]
      for (const [j, cue] of cues.entries()) {
        if (!cue.text?.trim() || cue.start >= length || cue.dur <= 0) continue
        layers.push({
          id: 'line-' + i + '-' + j, kind: 'caption', style: 'classic', text: cue.text,
          at: total + cue.start, length: Math.min(length - cue.start, cue.dur),
        })
      }
    }
    total += length
  }
  if (input.timeline.subtitles && input.subtitle_text)
    layers.push(...captionLayers(input.subtitle_text, 'classic', total))
  if (input.watermark) layers.push(watermark(total))
  return { clips, layers, total }
}

export async function renderStudioPreview(input: TimelineInputs, report: Progress) {
  const { clips, layers, total } = await studioTracks(input)
  const mix = input.bgm_url && input.timeline.bgm_volume > 0
  const rendered = await renderTimeline(clips, p => report({ ...p, progress: mix ? Math.round(p.progress * 0.85) : p.progress }), layers, size(input.timeline.aspect, true))
  if (!mix) return rendered
  const url = URL.createObjectURL(rendered)
  try {
    return await mixBgmBlobs(url, resolveMediaUrl(input.bgm_url), total, input.timeline.bgm_volume,
      p => report({ ...p, progress: 85 + Math.round(p.progress * 0.15) }))
  }
  finally {
    URL.revokeObjectURL(url)
  }
}
