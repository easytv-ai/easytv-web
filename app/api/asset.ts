import http from '~/api/http'
import { trackAssetUpload } from '~/utils/asset-upload-progress'
import type { ApiResponse, Asset, AssetType, PageQuery, Paged, AssetRef, AssetLibraryCategory } from '~/types/creative'

export type AssetUploadSource = 'media' | 'avatar' | 'auxiliary' | 'cover' | 'skill_video' | 'compose'
export type AssetRetention = 'library' | 'in_use' | 'unused' | 'expiring' | 'expired'
export type AssetUploadTarget = { canvasId?: number, libraryCategory?: AssetLibraryCategory }
export type AssetSort = 'newest' | 'oldest' | 'largest' | 'smallest'

/** 资产：API.md 2.1 */
export const assetApi = {
  list(query: PageQuery & { type?: AssetType, project_id?: number, project_state?: 'deleted' | 'trashed', retention?: AssetRetention, source?: 'library' | 'generated' | 'upload', category?: AssetLibraryCategory, keyword?: string, sort?: AssetSort } = {}): Promise<ApiResponse<Paged<Asset>>> {
    return http.get('/user/asset', query)
  },

  expiring(source: 'generated' | 'upload'): Promise<ApiResponse<Paged<Asset>>> {
    return http.get('/user/asset/expiring', { source, page: 1, page_size: 1 })
  },

  get(id: number): Promise<ApiResponse<Asset>> {
    return http.get(`/user/asset/${id}`)
  },

  rename(id: number, name: string): Promise<ApiResponse<{ name: string }>> {
    return http.put(`/user/asset/${id}`, { name })
  },

  setLibrary(id: number, category: AssetLibraryCategory | '', previous: AssetLibraryCategory | ''): Promise<ApiResponse<{ library_category?: AssetLibraryCategory | '', reason?: string }>> {
    return http.put(`/user/asset/${id}/library`, { category, previous_category: previous })
  },

  /** 加工素材仅主动收录时展示。头像和内部预览不进入素材列表。 */
  upload(file: File, target?: number | AssetUploadTarget, source?: AssetUploadSource, retryKey?: string, onProgress?: (percent: number) => void): Promise<ApiResponse<Asset>> {
    const form = new FormData()
    form.append('file', file, file.name)
    if (typeof target === 'number') {
      if (target > 0) form.append('project_id', String(target))
    }
    else {
      if (target?.canvasId) form.append('canvas_id', String(target.canvasId))
      if (target?.libraryCategory) form.append('library_category', target.libraryCategory)
    }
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

  /** 仅移除指定列表的记录，不改画布节点。每批最多 100 条。 */
  remove(scope: AssetRemovalScope, ids: number[]): Promise<ApiResponse<{ removed: number[], missing: number[] }>> {
    return http.post('/user/asset/remove', { ids, scope })
  },

  refs(id: number): Promise<ApiResponse<{ refs: AssetRef[] }>> {
    return http.get(`/user/asset/${id}/refs`)
  },

  /** 跨画布粘贴时把别的空间的素材引入当前空间（API.md 36.1）：same 原样可用、copied 改指 to、missing 拒绝带入原始地址 */
  importAssets(ids: number[]): Promise<ApiResponse<AssetImportResult>> {
    return http.post('/user/asset/import', { asset_ids: ids })
  },
}

export type AssetRemovalScope = 'library' | 'generated' | 'upload'

export type AssetImportItem = { from: number, to: number, status: 'same' | 'copied' | 'missing' }
export type AssetImportResult = { items: AssetImportItem[], copied: number, missing: number }

export default assetApi
