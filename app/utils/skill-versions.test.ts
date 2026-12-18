import { describe, expect, it } from 'vitest'
import { skillVersions } from './skill-versions'

describe('技能版本权限', () => {
  it('旧服务待审和上架时禁止编辑删除', () => {
    for (const review_status of [1, 2] as const)
      expect(skillVersions({ review_status })).toMatchObject({ canEdit: false, canSubmit: false, canRemove: false })
  })

  it('待审核时可另存草稿，不能重新送审或删除', () => {
    for (const is_published of [false, true])
      expect(skillVersions({ review_status: 1, is_published })).toMatchObject({ canEdit: true, saveAsDraft: true, canSubmit: false, canRemove: false, published: is_published })
  })

  it('区分在架、修改后和被驳回的版本，不允许直接删除线上版本', () => {
    expect(skillVersions({ review_status: 2, is_published: true })).toMatchObject({ canSubmit: false, saveAsDraft: true })
    expect(skillVersions({ review_status: 2, is_published: false })).toMatchObject({ status: 0, canSubmit: true, canRemove: true, canEdit: true, saveAsDraft: false })
    expect(skillVersions({ review_status: 2, is_published: true, has_draft: true })).toMatchObject({ canSubmit: true, canRemove: false })
    expect(skillVersions({ review_status: 3, is_published: true })).toMatchObject({ canSubmit: true, canRemove: false, saveAsDraft: true })
    expect(skillVersions({ review_status: 3, is_published: false })).toMatchObject({ canSubmit: true, canRemove: true })
    expect(skillVersions()).toMatchObject({ canSubmit: true, canEdit: true })
  })
})
