import type { Skill } from '~/types/creative'

export type SkillVersions = Pick<Skill, 'review_status' | 'is_published' | 'has_draft' | 'published_version_id' | 'pending_version_id'>

/** 缺少独立的线上状态时按旧接口处理，防止直接覆盖旧版待审或上架内容。 */
export function skillVersions(skill?: SkillVersions | null) {
  // 历史通用下架可能仍有 review_status=2，但实际上没有可用的线上版。
  const status = skill?.review_status === 2 && skill.is_published === false ? 0 : skill?.review_status ?? 0
  const versioned = typeof skill?.is_published === 'boolean'
  const published = skill?.is_published ?? status === 2
  const pending = status === 1
  const hasDraft = !!skill?.has_draft
  const canRemove = !published && !pending
  return {
    status,
    published,
    pending,
    hasDraft,
    canRemove,
    canEdit: versioned || canRemove,
    canSubmit: !pending && (status !== 2 || (versioned && hasDraft)),
    saveAsDraft: versioned && (published || pending),
  }
}
