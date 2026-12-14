import { describe, expect, it } from 'vitest'
import { workFeedLang, workRegionCode } from './work-lang'

describe('workFeedLang', () => {
  it('英文、日文、法文、越南语、俄语各看各的地区', () => {
    expect(workFeedLang('en')).toBe('en')
    expect(workFeedLang('ja')).toBe('ja')
    expect(workFeedLang('fr')).toBe('fr')
    expect(workFeedLang('vi')).toBe('vi')
    expect(workFeedLang('ru')).toBe('ru')
    expect(workFeedLang('EN')).toBe('en')
  })

  it('简体和繁体都看中国区，对不上的界面也看中国区', () => {
    expect(workFeedLang('zh')).toBe('zh')
    expect(workFeedLang('zh-tw')).toBe('zh')
    expect(workFeedLang('')).toBe('zh')
    expect(workFeedLang('ko')).toBe('zh')
  })
})

describe('workRegionCode', () => {
  it('只认投放地区列表里的值', () => {
    expect(workRegionCode('ja')).toBe('ja')
    expect(workRegionCode('VI')).toBe('vi')
    expect(workRegionCode('zh-tw')).toBe('zh')
    expect(workRegionCode('')).toBe('zh')
  })
})
