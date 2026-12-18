import { describe, expect, it } from 'vitest'
import { needsLegacyPublishConfirmation, workVisibility, workVisibilityFields } from './work-visibility'

describe('作品公开范围', () => {
  it('仅对重新上架且仍可能公开画布的无快照作品要求作者确认', () => {
    const work = { status: 2 as const, show_process: true, canvas_id: 7, open_source: 0 as const }
    expect(needsLegacyPublishConfirmation(work)).toBe(true)
    expect(needsLegacyPublishConfirmation({ ...work, canvas_id: 0, show_process: false, open_source: 1, source_canvas_id: 9 })).toBe(true)
    expect(needsLegacyPublishConfirmation({ ...work, snapshot_id: 4 })).toBe(false)
    expect(needsLegacyPublishConfirmation({ ...work, show_process: false })).toBe(false)
    expect(needsLegacyPublishConfirmation({ ...work, status: 1 })).toBe(false)
  })

  it.each([
    ['video', false, 0, undefined],
    ['process', true, 0, undefined],
    ['clone', true, 1, 17],
  ] as const)('%s 对应唯一的过程与复用权限组合', (mode, showProcess, openSource, source) => {
    const fields = workVisibilityFields(mode, 17)
    expect(fields).toEqual({ show_process: showProcess, open_source: openSource, source_canvas_id: source })
    expect(workVisibility(fields)).toBe(mode)
  })

  it.each(['video', 'process', 'clone'] as const)('%s 无画布时只展示成片', (mode) => {
    expect(workVisibilityFields(mode)).toEqual({ show_process: false, open_source: 0, source_canvas_id: undefined })
  })

  it('旧作品只有来源画布时可关闭做同款，不能单独公开过程', () => {
    expect(workVisibility({ show_process: true, open_source: 0, canvas_id: 0 })).toBe('video')
    expect(workVisibilityFields('process', 0, 22).show_process).toBe(false)
    expect(workVisibilityFields('clone', 0, 22)).toEqual({ show_process: true, open_source: 1, source_canvas_id: 22 })
    expect(workVisibilityFields('video', 0, 22)).toStrictEqual({ show_process: false, open_source: 0 })
  })

  it('历史作品兼容独立的过程与做同款开关', () => {
    expect(workVisibility({ show_process: false })).toBe('video')
    expect(workVisibility({ show_process: true })).toBe('process')
    expect(workVisibility({ show_process: false, open_source: 1 })).toBe('clone')
  })
})
