import http from '~/api/http'
import { submitAI } from '~/api/ai-operation'
import type { ApiResponse, PageQuery, Paged, Subject, SubjectBody, SubjectGenerateResult, SubjectKind, SubjectSyncResult } from '~/types/creative'

export type SubjectQuote = { model: string, points: number }
export type SubjectViewQuote = SubjectQuote & {
  options: string[]
  views: string[]
  can_reference: boolean
  view_points: Record<string, number>
}
export type SubjectCandidate = { name: string, kind: SubjectKind, look: string, frames?: number[], matched_id?: number }
export type SubjectSort = 'updated' | 'newest' | 'uses' | 'name'

/** 主体库（角色 / 场景 / 道具）：API.md 10.2 */
export const subjectApi = {
  /** 我的 + 团队共享的主体 */
  list(query: PageQuery & { kind?: SubjectKind, keyword?: string, folder?: string, tag?: string, favorite?: 1, sort?: SubjectSort } = {}): Promise<ApiResponse<Paged<Subject>>> {
    return http.get('/user/subject', query)
  },

  get(id: number): Promise<ApiResponse<Subject>> {
    return http.get(`/user/subject/${id}`)
  },

  filters(): Promise<ApiResponse<{ folders: string[], tags: string[] }>> {
    return http.get('/user/subject/filters')
  },

  favorite(id: number, favorited: boolean): Promise<ApiResponse<{ favorited: boolean }>> {
    return http.put(`/user/subject/${id}/favorite`, { favorited })
  },

  describeQuote(script = false): Promise<ApiResponse<SubjectQuote>> {
    return http.get('/user/subject/analysis-quote', { mode: script ? 'script' : 'image' })
  },

  describe(body: { asset_id: number, kind: SubjectKind, expected_points: number, model: string }): Promise<ApiResponse<{ look: string }>> {
    return submitAI('/user/subject/describe', body)
  },

  extract(body: { script?: string, frame_ids?: number[], expected_points: number, model: string }): Promise<ApiResponse<{ items: SubjectCandidate[] }>> {
    return submitAI('/user/subject/extract', body)
  },

  create(body: SubjectBody): Promise<ApiResponse<Subject>> {
    return http.post('/user/subject', body)
  },

  update(id: number, body: Partial<SubjectBody>): Promise<ApiResponse<Subject>> {
    return http.put(`/user/subject/${id}`, body)
  },

  /** 软删 */
  remove(id: number): Promise<ApiResponse<null>> {
    return http.delete(`/user/subject/${id}`)
  },

  quote(id: number, views?: string[], model?: string): Promise<ApiResponse<SubjectViewQuote>> {
    return http.post(`/user/subject/${id}/quote`, { views, model })
  },

  generate(id: number, body: { model: string, views: string[], expected_points: number, request_id: string }): Promise<ApiResponse<SubjectGenerateResult>> {
    return http.post(`/user/subject/${id}/generate`, body)
  },

  generation(id: number): Promise<ApiResponse<SubjectGenerateResult>> {
    return http.get(`/user/subject/${id}/generation`)
  },

  /** 三视图任务全部结束后调用，把结果写回主体 refs */
  sync(id: number, taskIds: number[]): Promise<ApiResponse<SubjectSyncResult>> {
    return http.post(`/user/subject/${id}/sync`, { task_ids: taskIds })
  },

  /** 版本快照（新的在前，API.md 14.2） */
  versions(id: number): Promise<ApiResponse<{ version: number, versions: Array<Subject & { subject_id: number }> }>> {
    return http.get(`/user/subject/${id}/versions`)
  },

  /** 用已有图片资产直接建主体 */
  fromAsset(body: { asset_id: number, kind: SubjectKind, name?: string, look?: string }): Promise<ApiResponse<Subject>> {
    return http.post('/user/subject/from-asset', body)
  },
}

export default subjectApi
