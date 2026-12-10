import { promptReverseFrameRanges, samplePromptReverseTimes } from '~/utils/canvas-video-frame'

/** 普通对话里给导演看的参考视频帧。和爆款拉片共用抽帧，但只为看懂画面，不写分镜。 */
export type VideoGlanceFrame = {
  assetId: number
  startSec: number
  endSec: number
}

export type VideoGlance = {
  imageIds: number[]
  frames: VideoGlanceFrame[]
  note: string
}

const GLANCE_FRAMES = 4

export function videoGlanceNote(name: string, duration: number, frames: Array<{ startSec: number, endSec: number }>) {
  const title = name.trim() || '参考视频'
  const seconds = Math.max(0, Math.round(duration))
  const lines = frames.map((frame, index) => `${index + 1}. ${frame.startSec}–${frame.endSec} 秒`)
  return `【参考视频关键帧】下面的图片按时间顺序截自「${title}」（约 ${seconds} 秒），这是抽样，不是完整分镜：\n${lines.join('\n')}\n按这些帧说画面，不要编造没看到的镜头。要整段拆镜，走爆款拉片复刻。`
}

/**
 * 把一条视频抽成最多 4 张关键帧并上传。抽不到就返回 null，调用方不要假装看过。
 * capture / upload 由调用方注入，方便测试，也方便走现成的截帧和资产上传。
 */
export async function glanceVideo(input: {
  src: string
  name?: string
  maxFrames?: number
  durationOf: () => Promise<number>
  capture: (src: string, timeSec: number) => Promise<{ blob: Blob }>
  upload: (file: File, index: number) => Promise<number | 0>
}): Promise<VideoGlance | null> {
  const src = input.src.trim()
  if (!src)
    return null
  const duration = Math.max(0, Number(await input.durationOf()) || 0)
  const maxFrames = Math.min(GLANCE_FRAMES, Math.max(1, input.maxFrames || GLANCE_FRAMES))
  const times = duration > 0 ? samplePromptReverseTimes(duration, maxFrames) : [0]
  const ranges = promptReverseFrameRanges(times.slice(0, maxFrames), duration)
  const frames: VideoGlanceFrame[] = []
  for (const range of ranges) {
    try {
      const snapped = await input.capture(src, range.timeSec)
      const file = new File([snapped.blob], `glance-frame-${range.index}.jpg`, { type: 'image/jpeg' })
      const assetId = Number(await input.upload(file, range.index)) || 0
      if (assetId > 0)
        frames.push({ assetId, startSec: range.startSec, endSec: range.endSec })
    }
    catch {
      // 某一帧跨域失败就跳过，剩下的帧仍给导演看
    }
    if (frames.length >= maxFrames)
      break
  }
  if (!frames.length)
    return null
  return {
    imageIds: frames.map(frame => frame.assetId),
    frames,
    note: videoGlanceNote(input.name || '', duration, frames),
  }
}
