import { computed, onScopeDispose, ref, shallowReactive } from 'vue'
import { useCanvasAssetSource } from '~/composables/useCanvasAssetSource'
import { isMediaUrl, resolveMediaUrl } from '~/utils/media'
import type { Asset } from '~/types/creative'
import type { RemakeDraft, RemakeOptions } from '~/utils/remake-source'

type Source = {
  file: File
  preview: string
  asset?: Asset
  pending?: Promise<Asset>
}

type Pictures = RemakeOptions['pictures']

/** File 和预览 URL 只在当前工作区持有。原片与参考图各自后台上传，均不控制拉片的启动。 */
export function useCanvasRemakeUpload(t: (key: string) => string, canvasId?: () => number) {
  const canvasSource = useCanvasAssetSource(canvasId)
  const sources = shallowReactive(new Map<string, Source>())
  const transfers = ref(0)
  const pictureError = ref('')
  const pictureBusy = ref(false)
  const uploading = computed(() => transfers.value > 0 || pictureBusy.value)
  let retryPictures: (() => Promise<void>) | undefined

  function attach(key: string, file: File) {
    const old = sources.get(key)
    if (old)
      URL.revokeObjectURL(old.preview)
    sources.set(key, { file, preview: URL.createObjectURL(file) })
  }

  function clear() {
    for (const item of sources.values())
      URL.revokeObjectURL(item.preview)
    sources.clear()
    retryPictures = undefined
    pictureError.value = ''
    pictureBusy.value = false
  }
  onScopeDispose(clear)

  async function upload(file: File, kind: 'video' | 'image') {
    const res = await canvasSource.upload(file)
    if (!res?.success || !res.data?.id || res.data.type !== kind || !isMediaUrl(res.data.url))
      throw new Error(res?.message || t('上传失败，请稍后重试'))
    return res.data
  }

  function ensureVideo(key: string) {
    const item = sources.get(key)
    if (!item)
      return
    if (item.asset)
      return Promise.resolve(item.asset)
    if (!item.pending) {
      transfers.value++
      item.pending = upload(item.file, 'video').then(asset => (item.asset = asset)).finally(() => {
        transfers.value--
        item.pending = undefined
      })
    }
    return item.pending
  }

  function startPictures(media: RemakeDraft['media'], ready: (pictures: Pictures) => void) {
    const run = async () => {
      if (pictureBusy.value)
        return
      pictureBusy.value = true
      pictureError.value = ''
      await Promise.allSettled((['role', 'scene'] as const).map(async (key) => {
        const source = media[key]
        if (!source)
          return
        try {
          const asset = 'id' in source ? source : await upload(source, 'image')
          if (retryPictures !== run)
            return
          media[key] = asset
          ready({ [key]: { assetId: asset.id, assetName: asset.name, url: resolveMediaUrl(asset.url) } })
        }
        catch (error) {
          if (retryPictures === run)
            pictureError.value = error instanceof Error ? error.message : t('上传失败，请稍后重试')
        }
      }))
      if (retryPictures === run) {
        pictureBusy.value = false
        if (!pictureError.value)
          retryPictures = undefined
      }
    }
    retryPictures = run
    void run()
  }

  return {
    attach, ensureVideo, startPictures, pictureBusy, pictureError, clear, uploading,
    preview: (key: string) => sources.get(key)?.preview || '',
    retry: () => retryPictures?.(),
  }
}
