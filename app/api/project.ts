import http from '~/api/http'
import type { ApiResponse, CanvasSummary, PageQuery, Paged, Project, ProjectComment } from '~/types/creative'

export type ProjectTrashPreview = { generated: number, upload: number }

export type ProjectPurgePreview = {
  total: number
  library: number
  in_use: number
  unused: number
  files_paused?: boolean
  canvases: number
  screenplays?: number
  revision: string
  blocked: boolean
  reason?: string
  reason_code?: string
}

export type ProjectMoveBlocker = {
  kind: 'canvas' | 'version' | 'timeline' | 'cover' | 'project'
  canvas_id?: number
  version?: number
  in_trash?: boolean
  reason: 'asset' | 'subject' | 'format' | 'task' | 'owner' | 'shared'
}

export type ProjectMovePreview = {
  movable_count: number
  retained_count: number
  replacement_count: number
  additional_bytes: number
  can_move: boolean
  revision: string
  blockers?: ProjectMoveBlocker[]
  blockers_truncated?: boolean
  can_copy_current?: boolean
  copy_blocked_reason?: 'current' | 'empty' | 'team' | 'unsupported' | 'locked' | 'limit'
}

/** 项目：API.md 2.1 */
export const projectApi = {
  /** 按当前空间列项目（EasyTV-Team 头，API.md 20.4） */
  list(query: PageQuery & { keyword?: string } = {}): Promise<ApiResponse<Paged<Project>>> {
    return http.get('/user/project', query)
  },

  movePreview(id: number, teamId: number): Promise<ApiResponse<ProjectMovePreview>> {
    return http.post(`/user/project/${id}/move-preview`, { team_id: teamId })
  },

  /** 在个人空间与团队空间之间移动（仅作者）：team_id=0 移回个人空间 */
  move(id: number, teamId: number, revision: string): Promise<ApiResponse<Project & { reason?: string }>> {
    return http.post(`/user/project/${id}/move`, { team_id: teamId, revision })
  },

  copyCurrent(id: number, teamId: number, revision: string): Promise<ApiResponse<Project & { reason?: string }>> {
    return http.post(`/user/project/${id}/move`, { team_id: teamId, revision, copy_current: true })
  },

  trash(query: PageQuery & { include_managed?: boolean } = {}): Promise<ApiResponse<Paged<Project>>> {
    return http.get('/user/project/trash', query)
  },

  create(data: { name: string, description?: string }): Promise<ApiResponse<Project>> {
    return http.post('/user/project', data)
  },

  get(id: number): Promise<ApiResponse<{ project: Project, canvases: CanvasSummary[] }>> {
    return http.get(`/user/project/${id}`)
  },

  update(id: number, data: { name?: string, description?: string, cover_url?: string }): Promise<ApiResponse<null>> {
    return http.put(`/user/project/${id}`, data)
  },

  trashPreview(id: number): Promise<ApiResponse<ProjectTrashPreview>> {
    return http.get(`/user/project/${id}/trash-preview`)
  },

  remove(id: number, trashAssets = false): Promise<ApiResponse<null>> {
    return http.delete(`/user/project/${id}${trashAssets ? '?trash_assets=true' : ''}`)
  },

  restore(id: number, canvasIds?: number[], chooseIndependent = false): Promise<ApiResponse<{
    reason?: string
    restored?: number
    independent?: boolean
    canvases?: { id: number, name: string, deleted_at: string }[]
  }>> {
    return http.post(`/user/project/${id}/restore${chooseIndependent ? '?choose_independent=true' : ''}`, canvasIds ? { canvas_ids: canvasIds } : {})
  },

  purgePreview(id: number): Promise<ApiResponse<ProjectPurgePreview>> {
    return http.get(`/user/project/${id}/purge-preview`)
  },

  /** 只有明确同意移除记录并复核清理文件时，才请求跳过文件保护期。 */
  purge(id: number, revision: string, removeUnused = false): Promise<ApiResponse<{ reason?: string, reason_code?: string }>> {
    const query = new URLSearchParams({ revision, remove_unused: String(removeUnused) })
    if (removeUnused)
      query.set('purge_files', 'true')
    return http.delete(`/user/project/${id}/purge?${query}`)
  },

  /**
   * 项目评论批注（API.md 10.10）：未解决的排在前面。
   * canvas_id / node_id 都不传就是项目级留言 + 节点批注全量。
   */
  comments(
    projectId: number,
    query: PageQuery & { canvas_id?: number, node_id?: string, only_open?: 1 } = {},
  ): Promise<ApiResponse<Paged<ProjectComment>>> {
    return http.get(`/user/project/${projectId}/comment`, query)
  },

  addComment(
    projectId: number,
    data: { content: string, canvas_id?: number, node_id?: string },
  ): Promise<ApiResponse<ProjectComment>> {
    return http.post(`/user/project/${projectId}/comment`, data)
  },

  /** 标记解决 / 重新打开：批注作者、项目所有者、团队 owner 可操作 */
  setCommentResolved(commentId: number, resolved: boolean): Promise<ApiResponse<null>> {
    return http.put(`/user/project/comment/${commentId}`, { resolved })
  },

  removeComment(commentId: number): Promise<ApiResponse<null>> {
    return http.delete(`/user/project/comment/${commentId}`)
  },
}

export default projectApi
