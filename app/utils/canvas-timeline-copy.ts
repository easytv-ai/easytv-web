import { clipLight, transitionDuration, type EditClip, type EditLayer } from './canvas-timeline'

/** 仅完整原片可以直接拼接。任意时间点的裁切都需要精确到帧。 */
export function canCopyTimelineVideo(clips: EditClip[], layers: EditLayer[]) {
  return clips.length > 0 && layers.every(layer => layer.kind === 'sound')
    && clips.every((clip, i) => clip.kind === 'video' && clip.start === 0 && clip.end === clip.duration
      && clip.duration > 0 && !clip.freezeTail && !clip.hidden && clipLight(clip) === 1
      && !transitionDuration(clip, clips[i + 1]))
}

// ffprobe 返回的时间、帧数是字符串。只接受已确认与剪辑器输出规格一致的流。
export type TimelineStream = {
  codec_type: string
  codec_name: string
  codec_tag_string?: string
  extradata?: string
  time_base?: string
  start_time?: string
  duration?: string
  width?: number
  height?: number
  pix_fmt?: string
  field_order?: string
  sample_aspect_ratio?: string
  side_data_list?: unknown[]
  r_frame_rate?: string
  avg_frame_rate?: string
  nb_frames?: string
  sample_rate?: string
  channel_layout?: string
}

function matchesVideo(video: TimelineStream, duration: number) {
  return video.codec_type === 'video' && video.codec_name === 'h264' && video.codec_tag_string === 'avc1'
    && video.width === 1280 && video.height === 720 && video.pix_fmt === 'yuv420p'
    && video.field_order === 'progressive' && !video.side_data_list?.length
    && (!video.sample_aspect_ratio || video.sample_aspect_ratio === '1:1')
    && video.r_frame_rate === '30/1' && video.avg_frame_rate === '30/1'
    && Number(video.start_time) === 0 && Math.abs(Number(video.duration) - duration) < 0.0011
    && Number(video.nb_frames) === Math.round(duration * 30)
}

function matchesAudio(audio: TimelineStream | undefined, duration: number, tolerance: number) {
  return audio?.codec_type === 'audio' && audio.codec_name === 'aac'
    && audio.sample_rate === '44100' && audio.channel_layout === 'stereo'
    && Number(audio.start_time) === 0 && Math.abs(Number(audio.duration) - duration) <= tolerance
}

export type CopyInput = { clip: EditClip, file: string, streams?: TimelineStream[] }

export function timelineCopyPlan(inputs: CopyInput[], hasSoundLayers: boolean) {
  const [first, originalAudio] = inputs[0]?.streams ?? []
  if (!first?.extradata || !first.time_base)
    return
  let copyAudio = !hasSoundLayers && Boolean(originalAudio?.extradata && originalAudio.time_base)
  let frames = 0
  let duration = 0
  const lines: string[] = []
  for (const { clip, file, streams } of inputs) {
    if (!streams || streams.length > 2) return
    const [video, audio] = streams
    if (!video || !matchesVideo(video, clip.duration) || video.time_base !== first.time_base
      || video.extradata !== first.extradata || (audio && audio.codec_type !== 'audio'))
      return
    copyAudio &&= !clip.muted && (clip.volume ?? 1) === 1 && matchesAudio(audio, clip.duration, 0.001)
      && audio?.extradata === originalAudio?.extradata && audio?.time_base === originalAudio?.time_base
    frames += Number(video.nb_frames)
    duration += clip.duration
    if (Math.abs(frames / 30 - duration) > 1 / 60) return
    // 文件名由虚拟文件系统生成。显式使用视频时长，避免音轨尾部的补齐改变下一个切点。
    lines.push('file ' + file, 'duration ' + video.duration)
  }
  return { frames, copyAudio, list: lines.join('\n') + '\n' }
}

export function validTimelineCopy(streams: TimelineStream[], frames: number) {
  const [video, audio] = streams
  return !!video && matchesVideo(video, frames / 30) && matchesAudio(audio, frames / 30, 1 / 30)
}
