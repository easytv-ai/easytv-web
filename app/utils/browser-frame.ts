import assetApi from '~/api/asset'
import { resolveMediaUrl } from './media'
import { captureVideoFrame } from './canvas-video-frame'
import { fitVideoFrame } from './canvas-image-edit'

/** 连续分镜从视频实际结尾取帧。需要适配尺寸时只上传一次，原图已符合规格就复用。 */
export async function browserFrameAsset(
  assetId: number, target: { width: number, height: number } | null, canvasId: number | undefined, valid: () => boolean,
) {
  if (!assetId || !valid()) return 0
  const source = await assetApi.get(assetId)
  if (!valid() || !source?.success || !source.data?.url) return 0
  const asset = source.data
  let frame: Blob | null = null
  let url = resolveMediaUrl(asset.url)
  if (asset.type === 'video' || asset.mime?.startsWith('video/') || /\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(url)) {
    const captured = await captureVideoFrame(url, Infinity)
    if (!valid()) return 0
    frame = captured.blob
    if (target?.width && target.height && (captured.width !== target.width || captured.height !== target.height)) {
      url = URL.createObjectURL(frame)
      try {
        frame = await fitVideoFrame(url, target.width, target.height)
      }
      finally {
        URL.revokeObjectURL(url)
      }
    }
  }
  else if (target?.width && target.height && (asset.width !== target.width || asset.height !== target.height)) {
    frame = await fitVideoFrame(url, target.width, target.height)
  }
  if (!valid()) return 0
  if (!frame) return assetId
  const file = new File([frame], 'first-frame.jpg', { type: 'image/jpeg' })
  const uploaded = await assetApi.upload(file, { canvasId }, 'media')
  return valid() && uploaded?.success ? uploaded.data?.id || 0 : 0
}
