import { captionLayers, type Caption, type EditClip } from './canvas-timeline'
import type { ComposeOptions, ComposeSource } from './canvas-compose'
import { probeMediaDuration } from './canvas-video-frame'
import { MergeVideoError, type MergeVideoProgress } from './canvas-video-merge'
import { renderTimeline, mixBgmBlobs, splitAvBlobs } from './canvas-video-merge.ffmpeg'
import { resolveMediaUrl } from './media'

function srtClock(seconds: number) {
  return new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23).replace('.', ',')
}

async function delivery(master: Blob, track: Blob, captions: Caption[], clips: EditClip[]) {
  const { zipSync } = await import('three/addons/libs/fflate.module.js')
  const srt = captions.map((c, i) => [
    i + 1, srtClock(c.at) + ' --> ' + srtClock(c.at + c.length), c.text,
  ].join('\n')).join('\n\n')
  const manifest = clips.map(({ assetId, name, start, end }) => ({ assetId, name, start, end }))
  const encoder = new TextEncoder()
  const zip = zipSync({
    'master.mp4': new Uint8Array(await master.arrayBuffer()),
    'dialogue.m4a': new Uint8Array(await track.arrayBuffer()),
    'subtitles.srt': encoder.encode(srt),
    'manifest.json': encoder.encode(JSON.stringify(manifest, null, 2)),
  }, { level: 0 })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([new Uint8Array(zip)], { type: 'application/zip' }))
  link.download = 'delivery.zip'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

export async function composeInBrowser(
  ordered: ComposeSource[], options: ComposeOptions, bgm: string, srt: string,
  report: (progress: MergeVideoProgress) => void,
) {
  const [long, short] = options.preview ? [854, 480] : options.resolution === '1080p' ? [1920, 1080] : [1280, 720]
  const size = { width: options.aspect === '16:9' ? long : short, height: options.aspect === '9:16' ? long : short }
  const clips: EditClip[] = []
  const lines: Caption[] = []
  let total = 0
  for (const [i, item] of ordered.entries()) {
    const url = resolveMediaUrl(item.url)
    const duration = await probeMediaDuration(url) || item.duration
    if (!(duration > 0))
      throw new MergeVideoError('read', i + 1)
    const start = Math.min(Math.max(0, item.trimIn || 0), Math.max(0, duration - 0.3))
    const end = Math.min(duration, (item.trimOut || 0) > start ? item.trimOut! : duration)
    clips.push({ kind: 'video', url, name: item.label, assetId: item.assetId, start, end, duration, muted: !options.voice })
    if (item.line?.trim())
      lines.push({ id: item.id, kind: 'caption', style: 'classic', text: item.line.trim(), at: total, length: end - start })
    total += end - start
  }
  const captions = options.subtitleNodeId
    ? captionLayers(srt, 'classic', total).filter((layer): layer is Caption => layer.kind === 'caption')
    : lines
  const pack = options.package && !options.preview
  const burn = options.subtitles && captions.length > 0
  const stages = 1 + Number(pack && burn) + Number(pack) + Number(Boolean(bgm))
  let stage = 0
  const progress = (p: MergeVideoProgress) => report({
    ...p, job: 'merge', progress: Math.round((stage * 100 + p.progress) / stages),
  })
  const mix = async (video: Blob) => {
    if (!bgm) return video
    const url = URL.createObjectURL(video)
    try {
      return await mixBgmBlobs(url, resolveMediaUrl(bgm), total, options.bgmVolume, progress)
    }
    finally {
      URL.revokeObjectURL(url)
    }
  }
  const rendered = await renderTimeline(clips, progress, burn && !pack ? captions : [], size)
  stage++
  if (!pack) return mix(rendered)
  const url = URL.createObjectURL(rendered)
  try {
    const { audio } = await splitAvBlobs(url, progress)
    stage++
    const master = await mix(rendered)
    if (bgm) stage++
    let final = master
    if (burn) {
      const masterUrl = URL.createObjectURL(master)
      try {
        final = await renderTimeline([{ kind: 'video', url: masterUrl, name: 'master', start: 0, end: total, duration: total }], progress, captions, size)
      }
      finally {
        URL.revokeObjectURL(masterUrl)
      }
    }
    await delivery(master, audio, captions, clips)
    return final
  }
  finally {
    URL.revokeObjectURL(url)
  }
}
