import http from '~/api/http'
import type { ApiResponse, PageQuery, Paged, Style } from '~/types/creative'

/** 风格库（API.md 34）：匿名可看，套用时记一次（需登录） */
export default {
  list(query: PageQuery & { keyword?: string, tag?: string, category?: string, kind?: 'image' | 'video', model?: string } = {}): Promise<ApiResponse<Paged<Style>>> {
    return http.get('/style', query)
  },

  categories(): Promise<ApiResponse<string[]>> {
    return http.get('/style/categories')
  },

  /** 套用一次 uses +1（官方上架、已收录、本人私有风格都可） */
  use(id: number): Promise<ApiResponse<{ id: number, uses: number }>> {
    return http.post(`/style/${id}/use`, {})
  },

  /** 最近套用（需登录），按使用时间倒序，最多 50 条 */
  recent(kind?: 'image' | 'video'): Promise<ApiResponse<Style[]>> {
    return http.get('/user/style/recent', kind ? { kind } : {})
  },

  /** 我的收藏（需登录），按收藏时间倒序 */
  favorites(kind?: 'image' | 'video'): Promise<ApiResponse<Style[]>> {
    return http.get('/user/style/favorites', kind ? { kind } : {})
  },

  /** 收藏或取消，返回最新状态 */
  favorite(id: number): Promise<ApiResponse<{ favorited: boolean }>> {
    return http.post(`/user/style/${id}/favorite`, {})
  },
  mine(query: PageQuery & { keyword?: string, kind?: 'image' | 'video' } = {}): Promise<ApiResponse<Paged<Style>>> {
    return http.get('/user/style', query)
  },

  create(data: MyStylePayload & { name: string, prompt: string }): Promise<ApiResponse<Style>> {
    return http.post('/user/style', data)
  },

  /** 仅本人；已收录的风格改动后自动回到待审核 */
  update(id: number, data: MyStylePayload): Promise<ApiResponse<Style | null>> {
    return http.put(`/user/style/${id}`, data)
  },

  remove(id: number): Promise<ApiResponse<null>> {
    return http.delete(`/user/style/${id}`)
  },

  /** 投稿进官方风格库：status 1 → 3，需要封面 */
  submit(id: number): Promise<ApiResponse<Style | null>> {
    return http.post(`/user/style/${id}/submit`, {})
  },

  /** 撤回投稿 / 撤下已收录：3 或 4 → 1 */
  withdraw(id: number): Promise<ApiResponse<Style | null>> {
    return http.post(`/user/style/${id}/withdraw`, {})
  },
}

/** POST / PUT /user/style 的 body；PUT 时字段可选，只更新传了的 */
export type MyStylePayload = {
  name?: string
  prompt?: string
  cover_url?: string
  negative?: string
  tags?: string[]
  category?: string
  kinds?: Array<'image' | 'video'>
  models?: string[]
  ref_urls?: string[]
  source_asset_id?: number
}
