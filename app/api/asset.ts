import http from '~/api/http'
import { trackAssetUpload } from '~/utils/asset-upload-progress'
import type { ApiResponse, Asset, AssetType, PageQuery, Paged, AssetRef } from '~/types/creative'

export type AssetSort = 'newest' | 'oldest' | 'largest' | 'smallest'

/** 资产：API.md 2.1 */
export const assetApi = {
  list(query: PageQuery & { type?: AssetType, project_id?: number, source?: string, keyword?: string, favorite?: 1, sort?: AssetSort } = {}): Promise<ApiResponse<Paged<Asset>>> {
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

  /** multipart 上传，字段 file；可选 project_id。source=media 是裁切、抽帧、蒙版，不进资产列表 */
  upload(file: File, projectId?: number, source?: 'media'): Promise<ApiResponse<Asset>> {
    const form = new FormData()
    form.append('file', file, file.name)
    if (projectId)
      form.append('project_id', String(projectId))
    if (source)
      form.append('source', source)
    const send = (onProgress?: (percent: number) => void) => http.upload('/user/asset/upload', form, onProgress)
    // 裁切、抽帧等后台任务有自己的进度提示。
    return source === 'media' || typeof XMLHttpRequest === 'undefined'
      ? send()
      : trackAssetUpload(file.name, send)
  },

  /** 仍被画布 / 主体 / 作品 / 时间线引用时不删，返回 success=false 且 data={ reason:'in_use', refs }；确认后 force=true 再删（API.md 14.1） */
  remove(id: number, force = false): Promise<ApiResponse<null | { reason?: string, refs?: AssetRef[] }>> {
    return http.delete(`/user/asset/${id}${force ? '?force=1' : ''}`)
  },

  /** 多选进回收站。一次最多 100 条；未引用的在 trashed，正在使用的在 in_use，不是本人的在 missing */
  trashMany(ids: number[], force = false): Promise<ApiResponse<AssetTrashBatch>> {
    return http.post('/user/asset/delete', { ids, force })
  },

  refs(id: number): Promise<ApiResponse<{ refs: AssetRef[] }>> {
    return http.get(`/user/asset/${id}/refs`)
  },

  trash(query: PageQuery & { source?: string } = {}): Promise<ApiResponse<Paged<Asset & { deleted_at: string }>>> {
    return http.get('/user/asset/trash', query)
  },

  restore(id: number): Promise<ApiResponse<null>> {
    return http.post(`/user/asset/${id}/restore`)
  },

  /** 彻底删除回收站中的资产，文件一并清掉，不可恢复 */
  purge(id: number): Promise<ApiResponse<null>> {
    return http.delete(`/user/asset/${id}/purge`)
  },

  /** 跨画布粘贴时把别的空间的素材引入当前空间（API.md 36.1）：same 原样可用、copied 改指 to、missing 去掉 id 只留地址 */
  importAssets(ids: number[]): Promise<ApiResponse<AssetImportResult>> {
    return http.post('/user/asset/import', { asset_ids: ids })
  },
}

export type AssetTrashHit = { id: number, name: string, refs?: AssetRef[] }
export type AssetTrashBatch = { trashed: number[], in_use: AssetTrashHit[], missing: number[] }

export type AssetImportItem = { from: number, to: number, status: 'same' | 'copied' | 'missing' }
export type AssetImportResult = { items: AssetImportItem[], copied: number, missing: number }

export default assetApi
