import http from '~/api/http'
import { fileHeaderBase64, putDirectParts, DIRECT_UPLOAD_THRESHOLD } from '~/utils/asset-direct-upload'
import { multipartMime, uploadMultipart, VIDEO_COMPLETE_TIMEOUT } from '~/api/asset-multipart'
import { trackAssetUpload } from '~/utils/asset-upload-progress'
import { canvasMediaKindFromFile } from '~/utils/canvas-drop-files'
import type { ApiResponse, Asset, AssetType, PageQuery, Paged, AssetRef, AssetLibraryCategory } from '~/types/creative'

export type AssetUploadSource = 'upload' | 'media' | 'avatar' | 'auxiliary' | 'cover' | 'skill_video' | 'compose'
export type AssetRetention = 'library' | 'in_use' | 'unused' | 'expiring' | 'expired'
export type AssetRetentionPolicy = {
  enabled: boolean
  generated_days: number
  compose_days: number
  upload_days: number
  notice_days: number
}
export type AssetUploadTarget = { canvasId?: number, projectId?: number, libraryCategory?: AssetLibraryCategory }
export type AssetSort = 'newest' | 'oldest' | 'largest' | 'smallest'
export type AssetQuery = PageQuery & {
  group_versions?: 1
  versions_of?: number
  alias_ids?: string
  type?: AssetType
  project_id?: number
  project_state?: 'trashed'
  retention?: AssetRetention
  source?: 'library' | 'generated' | 'upload'
  category?: AssetLibraryCategory
  keyword?: string
  sort?: AssetSort
}
export const cleanupFilters = ['unassigned', 'archived', 'unused', 'unused_project'] as const
export type CleanupFilter = typeof cleanupFilters[number]
export type CleanupDays = Pick<AssetRetentionPolicy, 'generated_days' | 'upload_days' | 'compose_days'>
export type CleanupItem = Pick<Asset, 'id' | 'name' | 'type' | 'source' | 'size' | 'created_at' | 'cover_url'> & {
  url?: string
  filters: CleanupFilter[]
  project_id?: number
  origin_project_name?: string
  project_state?: 'active' | 'archived' | 'unassigned'
}
export type FileCleanupResult = { queued_ids?: number[], kept_ids?: number[], files_paused?: boolean }
type AssetRemovalResult = FileCleanupResult & { removed: number[], missing: number[] }

/** 资产：API.md 2.1 */
export const assetApi = {
  names(ids: number[]) {
    return http.post('/user/asset/names', { ids }) as Promise<ApiResponse<import('~/utils/canvas-media-name').NamedMedia[]>>
  },

  previewCleanup(beforeId: number): Promise<ApiResponse<{ items: CleanupItem[], next_before_id: number, retention_policy?: CleanupDays }>> {
    return http.get('/user/asset/cleanup-preview', { filters: cleanupFilters.join(','), before_id: beforeId })
  },

  cleanup(filters: CleanupFilter[], ids: number[]): Promise<ApiResponse<AssetRemovalResult>> {
    return http.post('/user/asset/cleanup', { filters, ids, purge_files: true })
  },

  list(query: AssetQuery = {}): Promise<ApiResponse<Paged<Asset>>> {
    return http.get('/user/asset', query)
  },

  expiring(source: 'generated' | 'upload'): Promise<ApiResponse<Paged<Asset> & { retention_policy?: AssetRetentionPolicy }>> {
    return http.get('/user/asset/expiring', { source, page: 1, page_size: 1 })
  },

  get(id: number): Promise<ApiResponse<Asset>> {
    return http.get(`/user/asset/${id}`)
  },

  rename(id: number, name: string): Promise<ApiResponse<{ name: string }>> {
    return http.put(`/user/asset/${id}`, { name })
  },

  setLibrary(id: number, category: AssetLibraryCategory | '', previous: AssetLibraryCategory | '', purgeFiles = false): Promise<ApiResponse<FileCleanupResult & { library_category?: AssetLibraryCategory | '', reason?: string }>> {
    return http.put(`/user/asset/${id}/library`, {
      category,
      previous_category: previous,
      ...(purgeFiles && category === '' && previous !== '' ? { purge_files: true } : {}),
    })
  },

  /** 加工素材仅主动收录时展示。头像和内部预览不进入素材列表。 */
  upload(file: File, target?: number | AssetUploadTarget, source?: AssetUploadSource, retryKey?: string, onProgress?: (percent: number) => void, signal?: AbortSignal, publish?: { onFinalize: () => void }): Promise<ApiResponse<Asset>> {
    const form = new FormData()
    form.append('file', file, file.name)
    if (typeof target === 'number') {
      if (target > 0) form.append('project_id', String(target))
    }
    else {
      if (target?.canvasId) form.append('canvas_id', String(target.canvasId))
      else if (target?.projectId) form.append('project_id', String(target.projectId))
      if (target?.libraryCategory) form.append('library_category', target.libraryCategory)
    }
    if (source)
      form.append('source', source)
    // 同一逻辑请求可以复用键，重新选择同一文件或并发上传均分配新键。
    const key = retryKey || crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
    const sendForm = (onProgress?: (percent: number) => void) => http.upload('/user/asset/upload', form, onProgress, { 'Idempotency-Key': key })
    const fallback = (onProgress?: (percent: number) => void) => publish || file.size >= DIRECT_UPLOAD_THRESHOLD
      ? uploadDirect(file, target, source, key, onProgress, publish?.onFinalize).then((res) => {
          if (res && !res.success && (res.data as { reason?: string } | undefined)?.reason === 'direct_unavailable')
            return sendForm(onProgress)
          return res
        })
      : sendForm(onProgress)
    const send = (progress?: (percent: number) => void) => {
      const standard = () => fallback(progress)
      const mime = multipartMime(file, source, Boolean(publish))
      return mime && typeof XMLHttpRequest !== 'undefined'
        ? uploadMultipart(file, mime, form, key, standard, progress, signal, publish?.onFinalize)
        : standard()
    }
    // 已在调用方展示进度的上传不再弹全局提示，仍按原来的素材类型入库。
    if (onProgress)
      return send(onProgress)
    // 裁切、抽帧等后台任务有自己的进度提示。
    return source || typeof XMLHttpRequest === 'undefined'
      ? send()
      : trackAssetUpload(file.name, send)
  },

  /** 移除指定列表的记录，同时请求复核可清理的独占文件。每批最多 100 条。 */
  remove(scope: AssetRemovalScope, ids: number[], purgeIds: number[]): Promise<ApiResponse<AssetRemovalResult>> {
    return http.post('/user/asset/remove', { ids, scope, purge_files: true, purge_ids: purgeIds })
  },

  refs(id: number): Promise<ApiResponse<{ refs: AssetRef[] }>> {
    return http.get(`/user/asset/${id}/refs`)
  },

  /** 跨画布粘贴时把别的空间的素材引入当前空间（API.md 36.1）：same 原样可用、copied 改指 to、missing 拒绝带入原始地址 */
  importAssets(ids: number[], canvasId: number): Promise<ApiResponse<AssetImportResult>> {
    return http.post('/user/asset/import', { asset_ids: ids, atomic: true, canvas_id: canvasId })
  },

  hold(ids: number[], canvasId: number): Promise<ApiResponse<{ missing: number[] }>> {
    return http.post('/user/asset/hold', { ids, canvas_id: canvasId })
  },
}

async function uploadDirect(
  file: File,
  target: number | AssetUploadTarget | undefined,
  source: AssetUploadSource | undefined,
  retryKey: string,
  onProgress?: (percent: number) => void,
  onFinalize?: () => void,
): Promise<ApiResponse<Asset>> {
  const body: Record<string, unknown> = {
    filename: file.name,
    size: file.size,
    mime: file.type,
    header: await fileHeaderBase64(file),
  }
  if (typeof target === 'number') {
    if (target > 0)
      body.project_id = target
  }
  else {
    if (target?.canvasId)
      body.canvas_id = target.canvasId
    else if (target?.projectId)
      body.project_id = target.projectId
    if (target?.libraryCategory)
      body.library_category = target.libraryCategory
  }
  if (source)
    body.source = source
  const init = await http.post('/user/asset/upload/init', body, { 'Idempotency-Key': retryKey })
  if (!init?.success)
    return init
  if (init.data?.asset?.id)
    return { success: true, data: init.data.asset }
  const ticket = String(init.data?.ticket || '')
  const parts = Array.isArray(init.data?.parts) ? init.data.parts : []
  const partSize = Number(init.data?.part_size) || 0
  if (!ticket || !parts.length)
    return { success: false, message: '直传凭证无效' }
  try {
    await putDirectParts(file, partSize, parts, onProgress)
    onFinalize?.()
    const options = canvasMediaKindFromFile(file) === 'video' ? { timeout: VIDEO_COMPLETE_TIMEOUT } : undefined
    const done = await http.post('/user/asset/upload/complete', { ticket }, undefined, undefined, options)
    if (done?.success)
      onProgress?.(100)
    return done
  }
  catch (error) {
    await http.post('/user/asset/upload/abort', { ticket }).catch(() => null)
    const err = error as { name?: string, message?: string }
    const timedOut = err?.name === 'TimeoutError' || /timeout|超时/i.test(err?.message || '')
    return {
      success: false,
      transportError: timedOut ? 'timeout' : 'network',
      message: timedOut ? '请求超时，请稍后重试' : (err?.message || '网络错误'),
    } as ApiResponse<Asset>
  }
}

export type AssetRemovalScope = 'library' | 'generated' | 'upload'

export type AssetImportItem = { from: number, to: number, status: 'same' | 'copied' | 'missing' }
export type AssetImportResult = { items: AssetImportItem[], copied: number, missing: number }

export default assetApi
