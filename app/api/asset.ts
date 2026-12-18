import http from '~/api/http'
import { trackAssetUpload } from '~/utils/asset-upload-progress'
import type { ApiResponse, Asset, AssetType, PageQuery, Paged, AssetRef, AssetLibraryCategory } from '~/types/creative'

export type AssetUploadSource = 'media' | 'avatar' | 'auxiliary' | 'cover' | 'skill_video' | 'compose'
export type AssetSort = 'newest' | 'oldest' | 'largest' | 'smallest'

/** 资产：API.md 2.1 */
export const assetApi = {
  list(query: PageQuery & { type?: AssetType, project_id?: number, source?: 'library' | 'generated' | 'upload', category?: AssetLibraryCategory, keyword?: string, favorite?: 1, sort?: AssetSort } = {}): Promise<ApiResponse<Paged<Asset>>> {
    return http.get('/user/asset', query)
  },

  get(id: number): Promise<ApiResponse<Asset>> {
    return http.get(`/user/asset/${id}`)
  },

  rename(id: number, name: string): Promise<ApiResponse<{ name: string }>> {
    return http.put(`/user/asset/${id}`, { name })
  },

  favorite(id: number): Promise<ApiResponse<{ favorited: boolean }>> {
    return http.post(`/user/asset/${id}/favorite`)
  },

  setLibrary(id: number, category: AssetLibraryCategory | '', previous: AssetLibraryCategory | ''): Promise<ApiResponse<{ library_category?: AssetLibraryCategory | '', reason?: string }>> {
    return http.put(`/user/asset/${id}/library`, { category, previous_category: previous })
  },

  /** 加工素材仅主动收录时展示。头像和内部预览不进入素材列表。 */
  upload(file: File, projectId?: number, source?: AssetUploadSource, retryKey?: string, onProgress?: (percent: number) => void): Promise<ApiResponse<Asset>> {
    const form = new FormData()
    form.append('file', file, file.name)
    if (projectId)
      form.append('project_id', String(projectId))
    if (source)
      form.append('source', source)
    // 同一逻辑请求可以复用键，重新选择同一文件或并发上传均分配新键。
    const key = retryKey || crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
    const send = (onProgress?: (percent: number) => void) => http.upload('/user/asset/upload', form, onProgress, { 'Idempotency-Key': key })
    // 已在调用方展示进度的上传不再弹全局提示，仍按原来的素材类型入库。
    if (onProgress)
      return send(onProgress)
    // 裁切、抽帧等后台任务有自己的进度提示。
    return source || typeof XMLHttpRequest === 'undefined'
      ? send()
      : trackAssetUpload(file.name, send)
  },

  storageSummary(): Promise<ApiResponse<AssetStorageSummary>> {
    return http.get('/user/asset/storage-summary')
  },

  /** 仅移除指定列表的记录，不改画布节点。每批最多 100 条。 */
  remove(scope: AssetRemovalScope, ids: number[]): Promise<ApiResponse<{ removed: number[], missing: number[] }>> {
    return http.post('/user/asset/remove', { ids, scope })
  },

  refs(id: number): Promise<ApiResponse<{ refs: AssetRef[] }>> {
    return http.get(`/user/asset/${id}/refs`)
  },

  /** 跨画布粘贴时把别的空间的素材引入当前空间（API.md 36.1）：same 原样可用、copied 改指 to、missing 去掉 id 只留地址 */
  importAssets(ids: number[]): Promise<ApiResponse<AssetImportResult>> {
    return http.post('/user/asset/import', { asset_ids: ids })
  },
}

export type AssetStorageSummary = {
  billable_bytes?: number
  project_bytes?: number
  auxiliary_bytes?: number
  legacy_bytes: number
  tracked_bytes: number
  unresolved_count: number
  protected_count: number
}

export type AssetRemovalScope = 'library' | 'generated' | 'upload'

export type AssetImportItem = { from: number, to: number, status: 'same' | 'copied' | 'missing' }
export type AssetImportResult = { items: AssetImportItem[], copied: number, missing: number }

export default assetApi
