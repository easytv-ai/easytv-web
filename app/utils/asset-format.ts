/** 按用户所在时区的日历日计算，避免跨午夜或夏令时导致「明天」显示错误。 */
export function assetDaysLeft(expiresAt: number, now: Date) {
  const deadline = new Date(expiresAt * 1000)
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  return (day(deadline) - day(now)) / 86400000
}

/** 旧素材可能还没回填体积和时长，未知值留空。 */
export function formatAssetSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0)
    return ''
  if (bytes < 1024)
    return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${Number(value.toFixed(1))} ${units[unit]}`
}

export function formatAssetDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0)
    return ''
  const total = Math.max(1, Math.round(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const pad = (value: number) => String(value).padStart(2, '0')
  const prefix = hours ? `${hours}:${pad(minutes)}` : String(minutes)
  return `${prefix}:${pad(total % 60)}`
}
