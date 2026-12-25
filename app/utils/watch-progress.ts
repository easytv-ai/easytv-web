/** 使用实际播放区间，拖动进度条、重复播放同一段都无法凑出完播。 */
export function createWatchProgress(report: (name: 'work_play' | 'work_finish') => void) {
  let previous = 0
  let watched = 0
  let played = false
  let finished = false
  let wasHidden = false

  return (ranges: TimeRanges, duration: number, hidden: boolean) => {
    if (finished || !Number.isFinite(duration) || duration <= 0)
      return
    let seconds = 0
    for (let i = 0; i < ranges.length; i++)
      seconds += ranges.end(i) - ranges.start(i)
    if (!hidden && !wasHidden)
      watched += Math.max(0, seconds - previous)
    wasHidden = hidden
    previous = seconds
    if (!played && watched >= Math.min(3, duration / 2)) {
      played = true
      report('work_play')
    }
    if (watched >= duration * 0.9) {
      finished = true
      report('work_finish')
    }
  }
}
