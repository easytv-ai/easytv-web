import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Subject } from '~/types/creative'
import { subjectCanvasQuery, subjectPatch, subjectRefs, subjectUse, takeSubjectEntry } from './subject-canvas'
import { stashChatEntry, takeChatEntry } from './chat-entry'

const image = (id: number) => ({ asset_id: id, label: String(id), url: `/images/${id}` })
const row = {
  id: 8, name: '唯安', version: 3, refs: [image(1), image(2), image(3)],
  looks: [{ name: '职场', refs: [image(5), image(6), image(7)] }, { name: '周末', refs: [] }],
} as Subject

describe('从主体库和首页引用主体', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key),
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('进入新画布或已有画布时各消费一次，地址不携带姓名或造型', () => {
    const a = subjectCanvasQuery(row, 'image')
    const b = subjectCanvasQuery(row, 'video', 16, '职场')
    expect(a.id).toBeUndefined()
    expect(b).toEqual({ from: 'subject', entry: expect.any(String), id: '16' })
    expect(takeSubjectEntry(b.entry, 16)).toMatchObject({ id: 8, version: 3, lookName: '职场', kind: 'video' })
    expect(takeSubjectEntry(a.entry, 0)).toMatchObject({ id: 8, version: 3, kind: 'image' })
    expect(takeSubjectEntry(b.entry, 16)).toBeNull()
  })

  it('拒绝过期或被改到另一个画布的凭证', () => {
    vi.useFakeTimers()
    expect(takeSubjectEntry(subjectCanvasQuery(row, 'video', 19).entry, 18)).toBeNull()
    const ticket = subjectCanvasQuery(row, 'image')
    vi.advanceTimersByTime(301000)
    expect(takeSubjectEntry(ticket.entry, 0)).toBeNull()
  })

  it('聊天传递同名主体时仍按 ID 绑定和锁版本，未选择造型的用默认值', () => {
    const subjects = [subjectUse(row, '职场'), subjectUse({ ...row, id: 12, version: 2 })]
    const key = stashChatEntry({ prompt: '上班路上', subjects, skill: null, agentAuto: true, model: '', styleName: '', stylePrompt: '', attachments: [] })
    const draft = takeChatEntry(key)
    expect(draft?.autoSend).toBeFalsy()
    for (const kind of ['image', 'video']) {
      expect(subjectPatch(kind, draft?.subjects)).toEqual({
        subjectIds: [8, 12], subjectVersions: { 8: 3, 12: 2 }, subjectLooks: { 8: '职场' },
      })
    }
    expect(subjectPatch('audio', subjects)).toEqual({})
    expect(subjectPatch('image', [])).toEqual({})
  })

  it('优先用造型前两张，只有描述或未选造型时显示默认图', () => {
    expect(subjectRefs(row, '职场')).toEqual([image(5), image(6)])
    expect(subjectRefs(row, '周末')).toEqual([image(1), image(2)])
    expect(subjectRefs(row)).toEqual([image(1), image(2)])
  })
})
