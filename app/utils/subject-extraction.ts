import type { SubjectCandidate } from '~/api/subject'
import type { Asset, SubjectBody } from '~/types/creative'

export function reviewCandidates(items: SubjectCandidate[]) {
  return items.map(item => ({
    ...item,
    frames: [...new Set(item.frames || [])],
    selected: !item.matched_id,
    saved: false,
    error: '',
  }))
}

/** 返回序号从 1 开始，顺序来自模型或人工选择。第一张用作主体封面。 */
export function candidatePayload(item: SubjectCandidate, assets: Pick<Asset, 'id' | 'url'>[], folder: string): SubjectBody {
  return {
    name: item.name.trim(),
    look: item.look.trim(),
    kind: item.kind,
    folder: folder.trim(),
    refs: (item.frames || []).flatMap((i) => {
      const asset = assets[i - 1]
      return asset ? [{ asset_id: asset.id, url: asset.url, label: '' }] : []
    }),
  }
}

export async function sampleSubjectFrames(src: string, file?: File) {
  const { probeMediaDuration, captureVideoFrame } = await import('~/utils/canvas-video-frame')
  const { spreadDistillFrameTimes, extractSpreadFrameBlobs } = await import('~/utils/canvas-video-merge.ffmpeg')
  const duration = await probeMediaDuration(src).catch(() => 0)
  const frames: Blob[] = []
  if (duration > 0) {
    for (const time of spreadDistillFrameTimes(duration, 6)) {
      try {
        frames.push((await captureVideoFrame(src, time)).blob)
      }
      catch {
        // 浏览器不能解码或跨域受限时，用本地 FFmpeg 处理。
        break
      }
    }
  }
  if (frames.length)
    return frames
  return extractSpreadFrameBlobs(file || src, duration, 6)
}
