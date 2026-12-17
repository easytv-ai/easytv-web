import http from '~/api/http'
import { trackAssetUpload } from '~/utils/asset-upload-progress'
import { submitAI } from '~/api/ai-operation'
import type { ApiResponse, PageQuery, Paged, Skill } from '~/types/creative'

export type MySkillPayload = {
  title?: string
  description?: string
  category?: string
  cover_url?: string
  /** 旧提示词模板，可空。新技能把正文写在 guide */
  prompt?: string
  /** 技能指令（Markdown）。文本任务会拼在用户需求前面 */
  guide?: string
  output_format?: string
  /** 示例视频地址 */
  video_url?: string
  /** 从画布存为 Skill：以该画布为模板；传 0 清除 */
  canvas_id?: number
  scene?: string
  howto?: string
  output?: string
  /** 共享给当前所在团队（API.md 10.10）；不在团队时后端返回 success=false 与提示文案 */
  shared?: boolean
}

/** 蒸馏 / 导入返回的预填，还不落库 */
export type SkillDraft = {
  title: string
  description: string
  category?: string
  guide: string
  cover_url?: string
  video_url?: string
}

/** 技能模板：公开 + 用户侧收藏 / 私有 Skill（API.md 1.6 / 2.1 / 2.2） */
export const skillApi = {
  /** 官方 + 已上架的社区技能，带登录态时附 favorited；source 可筛官方 / 社区（API.md 8.3） */
  list(query: PageQuery & { category?: string, keyword?: string, source?: 'official' | 'community' } = {}): Promise<ApiResponse<Paged<Skill>>> {
    return http.get('/skill', query)
  },

  /** 详情，使用次数 +1 */
  get(id: number): Promise<ApiResponse<Skill>> {
    return http.get(`/skill/${id}`)
  },

  /** 收藏 / 取消收藏（切换） */
  favorite(id: number): Promise<ApiResponse<{ favorited: boolean, stars: number }>> {
    return http.post(`/user/skill/${id}/favorite`)
  },

  favorites(query: PageQuery & { category?: string, keyword?: string } = {}): Promise<ApiResponse<Paged<Skill>>> {
    return http.get('/user/skill/favorites', query)
  },

  mine(query: PageQuery & { category?: string, keyword?: string } = {}): Promise<ApiResponse<Paged<Skill>>> {
    return http.get('/user/skill', query)
  },

  /** 我的 Skill 详情（含画布模板），官方技能也可读 */
  mineDetail(id: number): Promise<ApiResponse<Skill>> {
    return http.get(`/user/skill/${id}`)
  },

  create(data: MySkillPayload & { title: string }): Promise<ApiResponse<Skill>> {
    return http.post('/user/skill', data)
  },

  /** 从参考视频蒸馏草稿，不落库（API.md POST /user/skill/distill）。frameIds 由浏览器 ffmpeg 抽帧后上传。 */
  distill(assetIds: number[], frameIds: number[] = []): Promise<ApiResponse<SkillDraft>> {
    return submitAI('/user/skill/distill', { asset_ids: assetIds, frame_ids: frameIds }, 600_000)
  },

  /** 从 SKILL.md / ZIP 导入草稿，不落库（API.md POST /user/skill/import） */
  importPackage(file: File): Promise<ApiResponse<SkillDraft>> {
    const form = new FormData()
    form.append('file', file, file.name)
    return trackAssetUpload(file.name, progress => http.upload('/user/skill/import', form, progress))
  },

  update(id: number, data: MySkillPayload): Promise<ApiResponse<null>> {
    return http.put(`/user/skill/${id}`, data)
  },

  remove(id: number): Promise<ApiResponse<null>> {
    return http.delete(`/user/skill/${id}`)
  },

  /** 提交上架（API.md 8.3）：私有 / 驳回可提交，需有标题、技能指令、封面 */
  submit(id: number): Promise<ApiResponse<null>> {
    return http.post(`/user/skill/${id}/submit`)
  },

  /** 撤回：已上架 / 待审 → 私有 */
  withdraw(id: number): Promise<ApiResponse<null>> {
    return http.post(`/user/skill/${id}/withdraw`)
  },
}

export default skillApi
