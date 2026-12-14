/**
 * 作品投放地区（对照 OiiOii 的 region，存在 work.lang）。
 * 看片时按当前界面映射到一个地区；发布时默认这个地区，作者可以改。
 * 简体和繁体都是中国区。对不上的界面也看中国区。
 * 该地区没有成片时列表为空，不用别的地区来填。
 */
export const WORK_REGIONS = [
  { code: 'zh', name: '中国' },
  { code: 'en', name: 'English' },
  { code: 'ja', name: '日本語' },
  { code: 'fr', name: 'Français' },
  { code: 'vi', name: 'Tiếng Việt' },
  { code: 'ru', name: 'Русский' },
] as const

export type WorkRegionCode = (typeof WORK_REGIONS)[number]['code']

const REGION_CODES = new Set<string>(WORK_REGIONS.map(item => item.code))

const LOCALE_REGION: Record<string, WorkRegionCode> = {
  'zh': 'zh',
  'zh-tw': 'zh',
  'en': 'en',
  'ja': 'ja',
  'fr': 'fr',
  'vi': 'vi',
  'ru': 'ru',
}

/** 当前界面要看的投放地区。 */
export function workFeedLang(locale: string): WorkRegionCode {
  const code = locale.trim().toLowerCase()
  return LOCALE_REGION[code] ?? 'zh'
}

/** 发布弹窗里选中的地区；不认识的值回到中国区。 */
export function workRegionCode(code: string): WorkRegionCode {
  const value = code.trim().toLowerCase()
  return REGION_CODES.has(value) ? value as WorkRegionCode : 'zh'
}
