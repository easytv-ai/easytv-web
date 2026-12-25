import { expect, it, vi } from 'vitest'
import { createWatchProgress } from './watch-progress'

function ranges(...parts: [number, number][]): TimeRanges {
  return {
    length: parts.length,
    start: i => parts[i]![0],
    end: i => parts[i]![1],
  }
}

it('按实际区间统计，拖到片尾不算完播，重复播放只计一次', () => {
  const report = vi.fn()
  const sample = createWatchProgress(report)
  sample(ranges([0, 2]), 20, false)
  expect(report).not.toHaveBeenCalled()
  sample(ranges([0, 2], [19, 20]), 20, false)
  sample(ranges([0, 2], [19, 20]), 20, false)
  expect(report.mock.calls).toEqual([['work_play']])
  sample(ranges([0, 18], [19, 20]), 20, false)
  sample(ranges([0, 20]), 20, false)
  expect(report.mock.calls).toEqual([['work_play'], ['work_finish']])
})

it('短片按比例，隐藏标签页和时长未知时不累计', () => {
  const report = vi.fn()
  const sample = createWatchProgress(report)
  sample(ranges([0, 1]), Number.NaN, false)
  sample(ranges([0, 1]), 2, false)
  sample(ranges([0, 1]), 2, true)
  sample(ranges([0, 2]), 2, false)
  expect(report.mock.calls).toEqual([['work_play']])
})
