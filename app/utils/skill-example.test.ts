import { describe, expect, it } from 'vitest'
import {
  fillSkillExample,
  nextSkillSlot,
  parseSkillExample,
  skillExampleAssets,
  skillExampleMirror,
  unwrapSkillExample,
} from './skill-example'

describe('skill example slots', () => {
  it('parses {{ }} blanks and keeps a complete sentence as one paste', () => {
    expect(parseSkillExample('帮我做一条开箱口播')).toEqual([])
    const slots = parseSkillExample('帮我把{{产品名}}做成口播，语气{{轻松}}')
    expect(slots.map(slot => slot.inner)).toEqual(['产品名', '轻松'])
    expect(slots[0]?.innerStart).toBe('帮我把'.length + 2)
  })

  it('treats {{空}} as a blank chip', () => {
    const [slot] = parseSkillExample('拍一条{{空}}广告')
    expect(slot?.blank).toBe(true)
    expect(slot?.display).toBe('')
  })

  it('parses [[name:default]] from try-it examples', () => {
    const slots = parseSkillExample('帮我把 [[商品:这件外套]] 做成开箱短片')
    expect(slots.map(slot => ({ name: slot.name, value: slot.value }))).toEqual([
      { name: '商品', value: '这件外套' },
    ])
    expect(unwrapSkillExample('帮我把 [[商品:这件外套]] 做成开箱短片')).toBe('帮我把 这件外套 做成开箱短片')
  })

  it('unwraps braces and drops blank tokens', () => {
    expect(unwrapSkillExample('帮我做一条{{空}}口播')).toBe('帮我做一条口播')
    expect(unwrapSkillExample('语气{{轻松}}')).toBe('语气轻松')
    expect(unwrapSkillExample('没有槽的句子')).toBe('没有槽的句子')
  })

  it('Tab cycles to the next slot and wraps', () => {
    const text = 'A{{一}}B{{二}}'
    const first = nextSkillSlot(text, -1)
    expect(first?.inner).toBe('一')
    const second = nextSkillSlot(text, first!.innerStart)
    expect(second?.inner).toBe('二')
    expect(nextSkillSlot(text, second!.innerStart)?.inner).toBe('一')
  })

  it('returns null when there is no slot, so Tab does not insert guide', () => {
    expect(nextSkillSlot('先确认商品再分镜', 0)).toBeNull()
  })

  it('fills the try-it sentence as-is and never falls back to guide', () => {
    expect(fillSkillExample('  帮我把 [[商品:这件外套]] 做成开箱  ')).toBe('帮我把 [[商品:这件外套]] 做成开箱')
    expect(fillSkillExample('')).toBe('')
    expect(fillSkillExample(null)).toBe('')
    expect(fillSkillExample(undefined)).toBe('')
  })

  it('renders slot marks for the overlay', () => {
    expect(skillExampleMirror('拍{{空}}')).toContain('canvas-chat__slot is-blank')
    expect(skillExampleMirror('a<b>{{x}}')).toContain('&lt;')
  })

  it('keeps example images with url or asset id', () => {
    expect(skillExampleAssets([{ url: '/a.png', name: '商品' }])).toEqual([{ id: undefined, asset_id: undefined, url: '/a.png', name: '商品' }])
    expect(skillExampleAssets([{ id: 9, url: '' }])).toEqual([{ id: 9, asset_id: 9, url: '', name: '' }])
    expect(skillExampleAssets([{ asset_id: 8, url: '' }])).toEqual([{ id: 8, asset_id: 8, url: '', name: '' }])
    expect(skillExampleAssets([{ url: '' }])).toEqual([])
  })
})
