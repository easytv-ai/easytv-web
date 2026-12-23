import { describe, expect, it } from 'vitest'
import { assetDaysLeft, formatAssetDuration, formatAssetSize } from './asset-format'

describe('asset metadata', () => {
  it('counts calendar days in local time even when the next day is minutes away', () => {
    const now = new Date(2026, 11, 31, 23, 58)
    const days = (date: Date) => assetDaysLeft(date.getTime() / 1000, now)
    expect(days(new Date(2026, 11, 31, 23, 59))).toBe(0)
    expect(days(new Date(2027, 0, 1, 0, 1))).toBe(1)
    expect(days(new Date(2027, 0, 3, 12))).toBe(3)
  })

  it('omits unknown values on older assets', () => {
    for (const missing of [0, -1, Number.NaN, Infinity]) {
      expect(formatAssetDuration(missing)).toBe('')
      expect(formatAssetSize(missing)).toBe('')
    }
  })

  it('uses compact sizes with meaningful precision', () => {
    expect(formatAssetSize(512)).toBe('512 B')
    expect(formatAssetSize(1024)).toBe('1 KB')
    expect(formatAssetSize(1.5 * 1024 ** 2)).toBe('1.5 MB')
    expect(formatAssetSize(2 * 1024 ** 3)).toBe('2 GB')
  })

  it('rounds before formatting seconds, minutes and hours', () => {
    expect(formatAssetDuration(0.1)).toBe('0:01')
    expect(formatAssetDuration(8)).toBe('0:08')
    expect(formatAssetDuration(59.9)).toBe('1:00')
    expect(formatAssetDuration(3785)).toBe('1:03:05')
  })
})
