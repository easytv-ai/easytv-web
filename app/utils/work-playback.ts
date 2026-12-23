import type { Work } from '~/types/creative'

type Playback = Pick<Work, 'preview_url' | 'hls_url' | 'playback_status' | 'video_url'>

/** 仅旧版作品允许回退到原视频。转码中的作品在预览就绪前仅显示封面。 */
export function workPreviewUrl(work?: Playback | null): string {
  if (!work)
    return ''
  return work.preview_url || (work.playback_status || work.hls_url ? '' : work.video_url)
}
