import { reactive, shallowReactive } from 'vue'

// 每次上传独立跟踪，允许同名文件并发上传。只保留展示信息，不持有 File。
export const activeAssetUploads = shallowReactive(new Map<symbol, { name: string, percent: number }>())

export async function trackAssetUpload<T>(name: string, send: (progress: (percent: number) => void) => Promise<T>) {
  const id = Symbol()
  const upload = reactive({ name, percent: 0 })
  // 小文件快速完成时避免提示闪烁。
  const timer = setTimeout(() => activeAssetUploads.set(id, upload), 350)
  try {
    return await send((percent) => { upload.percent = percent })
  }
  finally {
    clearTimeout(timer)
    activeAssetUploads.delete(id)
  }
}
