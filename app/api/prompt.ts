import http from '~/api/http'
import type { ApiResponse, PageQuery, Paged, Prompt, PromptSourceBrief } from '~/types/creative'

export type PromptDraft = Pick<Prompt, 'title' | 'tags' | 'category' | 'cover_url' | 'result_url'> & {
  content: string
  from_prompt_id?: number
}

function library(mine: boolean) {
  return mine ? '/user/prompt' : '/prompt'
}

export default {
  list(query: PageQuery & { keyword?: string, tag?: string, category?: string, source_id?: number } = {}, mine = false): Promise<ApiResponse<Paged<Prompt>>> {
    return http.get(library(mine), query)
  },

  tags(mine = false): Promise<ApiResponse<string[]>> {
    return http.get(`${library(mine)}/tags`)
  },

  sources(): Promise<ApiResponse<PromptSourceBrief[]>> {
    return http.get('/prompt/sources')
  },

  /** 仅公共库详情统计使用次数 */
  get(id: number, mine = false): Promise<ApiResponse<Prompt>> {
    return http.get(`${library(mine)}/${id}`)
  },

  save(draft: PromptDraft, id?: number): Promise<ApiResponse<Prompt>> {
    return id ? http.put(`/user/prompt/${id}`, draft) : http.post('/user/prompt', draft)
  },

  remove(id: number): Promise<ApiResponse<null>> {
    return http.delete(`/user/prompt/${id}`)
  },
}
