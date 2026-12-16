import { describe, expect, it } from 'vitest'
import type { Subject } from '~/types/creative'
import { restoredSubject, subjectDraft, subjectPayload } from './subject-detail'

const source: Subject = {
  id: 1, kind: 'character', user_id: 1, team_id: 0, shared: 0, uses: 2, mine: true, created_at: 1,
  name: '林夕', look: '短发', prompt: '短发少女',
  folder: '样片', tags: ['主演'], voice_asset_id: 30, voice_url: 'voice.wav',
  cover_asset_id: 11, cover_url: 'front.jpg',
  refs: [{ asset_id: 11, url: 'front.jpg', label: '正面' }, { asset_id: 12, url: 'side.jpg', label: '侧面' }],
  looks: [{ name: '冬装', look: '红围巾', refs: [{ asset_id: 13, url: 'winter.jpg', label: '正面' }] }],
}

describe('主体详情', () => {
  it('编辑每个造型时都不修改原数据，默认造型的首图为封面', () => {
    const form = subjectDraft(source, 'prop')
    form.looks[0]!.refs.reverse()
    form.looks[1]!.refs[0]!.label = '全身'
    const body = subjectPayload(form)
    expect(body.cover_asset_id).toBe(12)
    expect(body.refs?.map(row => row.asset_id)).toEqual([12, 11])
    expect(body.looks?.[0]?.refs[0]?.label).toBe('全身')
    expect(source.refs[0]?.asset_id).toBe(11)
    expect(source.looks?.[0]?.refs[0]?.label).toBe('正面')
    expect(body).not.toHaveProperty('shared')
  })

  it('兼容仅有封面的记录，允许清空全部图片', () => {
    const draft = subjectDraft({ ...source, refs: [] }, 'character')
    expect(draft.looks[0]?.refs[0]?.asset_id).toBe(11)
    draft.looks[0]!.refs = []
    expect(subjectPayload(draft)).toMatchObject({ cover_asset_id: 0, refs: [] })
  })

  it('导入后切换类型会清除非角色音色，标签兼容中英文分隔符且去重', () => {
    const form = subjectDraft(source, 'character')
    form.kind = 'scene'
    form.tags = ' 主演、夏季,  主演 ，春天,,'
    expect(subjectPayload(form)).toMatchObject({ tags: ['主演', '夏季', '春天'], kind: 'scene', voice_asset_id: 0 })
  })

  it('旧版未记录的字段保留原值，已记录的空值会恢复', () => {
    const older = { ...source, name: '林', folder: '', tags: undefined, voice_asset_id: 0, looks: undefined }
    expect(restoredSubject(older, source)).toMatchObject({
      name: '林', folder: '样片', tags: ['主演'], looks: source.looks, voice_asset_id: 30,
    })
    const cleared = { ...older, folder: '', tags: [], voice_asset_id: 0, looks: [] }
    expect(restoredSubject(cleared, source)).toMatchObject({ folder: '', tags: [], voice_asset_id: 0, looks: [] })
  })
})
