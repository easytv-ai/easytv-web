import type { Skill } from '~/types/creative'

/** 首页「商业广告」Tab 下的电商工具卡，点开先填表再进画布。 */
export const COMMERCE_TAG = '商业广告'

export type CommerceToolId =
  | 'viralImage'
  | 'productSet'
  | 'promoHero'
  | 'socialSell'
  | 'shopDrama'
  | 'viralVideo'
  | 'detailPage'
  | 'poster'
  | 'outfitTryon'
  | 'talkingSell'

export type CommerceField =
  | 'products'
  | 'reference'
  | 'video'
  | 'fidelity'
  | 'remakeMode'
  | 'ratio'
  | 'platform'
  | 'count'
  | 'selling'
  | 'name'
  | 'logo'
  | 'language'
  | 'country'
  | 'setItems'
  | 'pageModules'
  | 'screens'
  | 'imageType'
  | 'promoType'
  | 'look'
  | 'sceneText'
  | 'display'
  | 'modelRef'
  | 'personRef'
  | 'bgRef'
  | 'scene'
  | 'tone'
  | 'subtitle'
  | 'ethnicity'
  | 'duration'
  | 'extra'

export type ExtraShotKey = 'logo' | 'modelRef' | 'personRef' | 'bgRef'

export type CommerceNeed = 'products' | 'reference' | 'video' | 'selling' | 'name' | 'country' | 'platform' | 'setItems' | 'pageModules'

export type CommerceTool = {
  id: CommerceToolId
  slug: string
  cover: string
  chips: readonly [string, string]
  tint: string
  imageMax: number
  /** 商品图标题是否带「0/5」。社媒图文带货不显示张数。 */
  imageCount?: boolean
  fields: readonly CommerceField[]
  required: readonly CommerceNeed[]
  video?: boolean
  /** follow 选项的文案：复刻图、参考图，或复刻视频。 */
  followKind?: 'image' | 'ref' | 'video'
  copyMax?: number
  extraMax?: number
  ratios: readonly string[]
  platforms: readonly string[]
  durations?: readonly string[]
  languages?: readonly string[]
  countries?: readonly string[]
  setItems?: readonly string[]
  pageModules?: readonly string[]
  screens?: readonly string[]
  looks?: readonly string[]
  scenes?: readonly string[]
  defaultRatio: string
  defaultPlatform: string
  defaultCount?: string
  countMin?: number
  countMax?: number
  defaultFidelity?: 'style' | 'strict'
  defaultRemakeMode?: 'strict' | 'structure'
  defaultDuration?: string
  defaultLanguage?: string
  defaultCountry?: string
  defaultLook?: string
  defaultImageType?: string
  defaultPromoType?: string
  defaultSceneText?: string
  defaultDisplay?: string
  defaultScene?: string
  defaultTone?: string
  defaultSubtitle?: string
  defaultEthnicity?: string
  defaultScreens?: string
  defaultSetItems?: readonly string[]
  defaultPageModules?: readonly string[]
}

export const COMMERCE_RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9', '9:21', '1:2', '2:1'] as const
export const COMMERCE_FOLLOW_RATIOS = ['follow', ...COMMERCE_RATIOS] as const
export const COMMERCE_PROMO_RATIOS = ['follow', '1:1', '2:3', '3:4', '9:16', '9:21', '1:2'] as const
export const COMMERCE_POSTER_RATIOS = ['2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9', '9:21', '1:2', '2:1'] as const
export const COMMERCE_PLATFORMS = ['taobao', 'douyin', 'xhs', 'tiktok', 'amazon'] as const
export const COMMERCE_LANGUAGES = ['zh', 'zhHant', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'pt', 'it', 'ru', 'ar', 'hi', 'th', 'vi', 'id', 'ms', 'tr'] as const
export const COMMERCE_COUNTRIES = ['cn', 'us', 'gb', 'jp', 'kr', 'sg', 'my', 'th', 'vn', 'id', 'ca', 'au', 'de', 'fr'] as const
export const COMMERCE_SET_ITEMS = ['hero', 'detail', 'scene', 'selling', 'specs'] as const
export const COMMERCE_PAGE_MODULES = ['brand', 'points', 'detail', 'scene', 'specs'] as const
export const COMMERCE_PAGE_MODULES_DEFAULT = ['brand', 'points', 'detail', 'scene'] as const

export const COMMERCE_TOOLS: readonly CommerceTool[] = [
  {
    id: 'viralImage',
    slug: '/viral-image',
    cover: '/images/commerce/viral-image.jpg',
    chips: ['/images/commerce/chip-viral-a.jpg', '/images/commerce/chip-viral-b.jpg'],
    tint: 'linear-gradient(180deg, #d8f3ee 0%, #f3e4c8 100%)',
    imageMax: 5,
    followKind: 'image',
    copyMax: 200,
    extraMax: 200,
    fields: ['products', 'reference', 'fidelity', 'ratio', 'selling', 'extra'],
    required: ['reference'],
    ratios: COMMERCE_FOLLOW_RATIOS,
    platforms: COMMERCE_PLATFORMS,
    defaultRatio: 'follow',
    defaultPlatform: 'taobao',
    defaultFidelity: 'style',
  },
  {
    id: 'productSet',
    slug: '/product-set',
    cover: '/images/commerce/product-set.jpg',
    chips: ['/images/commerce/chip-set-a.jpg', '/images/commerce/chip-set-b.jpg'],
    tint: 'linear-gradient(180deg, #f3ebe0 0%, #e7d5c0 100%)',
    imageMax: 5,
    followKind: 'ref',
    copyMax: 500,
    extraMax: 500,
    fields: ['products', 'name', 'selling', 'setItems', 'platform', 'ratio', 'language', 'look', 'count', 'extra'],
    required: ['products', 'name', 'setItems'],
    ratios: COMMERCE_FOLLOW_RATIOS,
    platforms: COMMERCE_PLATFORMS,
    languages: COMMERCE_LANGUAGES,
    looks: ['clean', 'promo'],
    setItems: COMMERCE_SET_ITEMS,
    defaultRatio: '1:1',
    defaultPlatform: 'taobao',
    defaultCount: '4',
    countMin: 1,
    countMax: 10,
    defaultLanguage: 'zh',
    defaultLook: 'clean',
    defaultSetItems: COMMERCE_SET_ITEMS,
  },
  {
    id: 'promoHero',
    slug: '/promo-hero',
    cover: '/images/commerce/promo-hero.jpg',
    chips: ['/images/commerce/chip-promo-a.jpg', '/images/commerce/promo-hero.jpg'],
    tint: 'linear-gradient(180deg, #f7e4cc 0%, #f0c9a8 100%)',
    imageMax: 5,
    followKind: 'ref',
    copyMax: 200,
    extraMax: 200,
    fields: ['products', 'imageType', 'platform', 'promoType', 'language', 'ratio', 'look', 'count', 'selling', 'logo', 'extra'],
    required: ['products', 'platform'],
    ratios: COMMERCE_PROMO_RATIOS,
    platforms: COMMERCE_PLATFORMS,
    languages: COMMERCE_LANGUAGES,
    looks: ['promo', 'clean'],
    defaultRatio: 'follow',
    defaultPlatform: 'taobao',
    defaultCount: '5',
    countMin: 1,
    countMax: 10,
    defaultLanguage: 'zh',
    defaultLook: 'promo',
    defaultImageType: 'hero',
    defaultPromoType: 'discount',
  },
  {
    id: 'socialSell',
    slug: '/social-sell',
    cover: '/images/commerce/social-sell.jpg',
    chips: ['/images/commerce/chip-social-a.jpg', '/images/commerce/social-sell.jpg'],
    tint: 'linear-gradient(180deg, #fff4e0 0%, #fde7c2 100%)',
    imageMax: 5,
    imageCount: false,
    copyMax: 200,
    fields: ['products', 'selling', 'ratio', 'sceneText', 'count'],
    required: ['products'],
    ratios: ['3:4', '4:3', '9:16', '1:1'],
    platforms: ['xhs', 'douyin', 'taobao'],
    defaultRatio: '3:4',
    defaultPlatform: 'xhs',
    defaultCount: '4',
    countMin: 1,
    countMax: 10,
    defaultSceneText: '',
  },
  {
    id: 'shopDrama',
    slug: '/shop-drama',
    cover: '/images/commerce/shop-drama.jpg',
    chips: ['/images/commerce/chip-drama-a.jpg', '/images/commerce/shop-drama.jpg'],
    tint: 'linear-gradient(180deg, #f6e6d2 0%, #e8c9a4 100%)',
    imageMax: 5,
    copyMax: 200,
    fields: ['products', 'selling', 'language', 'ratio', 'duration'],
    required: [],
    ratios: ['9:16', '16:9'],
    platforms: ['douyin', 'xhs', 'taobao'],
    languages: COMMERCE_LANGUAGES,
    durations: ['15', '30', '60'],
    defaultRatio: '9:16',
    defaultPlatform: 'douyin',
    defaultLanguage: 'zh',
    defaultDuration: '60',
  },
  {
    id: 'viralVideo',
    slug: '/viral-shop-video',
    cover: '/images/commerce/viral-shop-video.jpg',
    chips: ['/images/commerce/chip-video-a.jpg', '/images/commerce/viral-shop-video.jpg'],
    tint: 'linear-gradient(180deg, #f6ddd0 0%, #eec3a8 100%)',
    imageMax: 5,
    followKind: 'video',
    extraMax: 200,
    fields: ['products', 'video', 'remakeMode', 'platform', 'ratio', 'duration', 'subtitle', 'personRef', 'bgRef', 'ethnicity', 'language', 'count', 'extra'],
    required: ['video'],
    video: true,
    ratios: COMMERCE_FOLLOW_RATIOS,
    platforms: COMMERCE_PLATFORMS,
    languages: COMMERCE_LANGUAGES,
    durations: ['follow', '5', '10', '15', '30', '60', '120', '300'],
    defaultRatio: 'follow',
    defaultPlatform: 'douyin',
    defaultDuration: 'follow',
    defaultRemakeMode: 'strict',
    defaultLanguage: 'zh',
    defaultSubtitle: 'off',
    defaultEthnicity: 'asian',
    defaultCount: '1',
    countMin: 1,
    countMax: 10,
  },
  {
    id: 'detailPage',
    slug: '/detail-page',
    cover: '/images/commerce/detail-page.jpg',
    chips: ['/images/commerce/chip-detail-a.jpg', '/images/commerce/detail-page.jpg'],
    tint: 'linear-gradient(180deg, #eee8de 0%, #ddd3c4 100%)',
    imageMax: 5,
    copyMax: 1000,
    extraMax: 500,
    fields: ['products', 'name', 'logo', 'selling', 'platform', 'country', 'language', 'ratio', 'pageModules', 'screens', 'extra'],
    required: ['products', 'name', 'selling', 'country', 'pageModules'],
    ratios: COMMERCE_RATIOS,
    platforms: COMMERCE_PLATFORMS,
    languages: COMMERCE_LANGUAGES,
    countries: COMMERCE_COUNTRIES,
    pageModules: COMMERCE_PAGE_MODULES,
    defaultRatio: '9:16',
    defaultPlatform: 'taobao',
    defaultLanguage: 'zh',
    defaultCountry: 'cn',
    defaultScreens: '5',
    countMin: 1,
    countMax: 10,
    defaultPageModules: COMMERCE_PAGE_MODULES_DEFAULT,
  },
  {
    id: 'poster',
    slug: '/campaign-poster',
    cover: '/images/commerce/campaign-poster.jpg',
    chips: ['/images/commerce/chip-poster-a.jpg', '/images/commerce/campaign-poster.jpg'],
    tint: 'linear-gradient(180deg, #fbe8d8 0%, #f3cfc0 100%)',
    imageMax: 5,
    copyMax: 200,
    extraMax: 200,
    fields: ['products', 'selling', 'platform', 'language', 'ratio', 'count', 'extra'],
    required: ['products'],
    ratios: COMMERCE_POSTER_RATIOS,
    platforms: COMMERCE_PLATFORMS,
    languages: COMMERCE_LANGUAGES,
    defaultRatio: '3:4',
    defaultPlatform: 'taobao',
    defaultCount: '4',
    countMin: 1,
    countMax: 10,
    defaultLanguage: 'zh',
  },
  {
    id: 'outfitTryon',
    slug: '/outfit-tryon',
    cover: '/images/commerce/outfit-tryon.jpg',
    chips: ['/images/commerce/chip-outfit-a.jpg', '/images/commerce/outfit-tryon.jpg'],
    tint: 'linear-gradient(180deg, #eee4f8 0%, #ddd0ee 100%)',
    imageMax: 5,
    followKind: 'ref',
    copyMax: 500,
    extraMax: 500,
    fields: ['products', 'modelRef', 'display', 'scene', 'ratio', 'platform', 'country', 'selling', 'count', 'extra'],
    required: ['products', 'country'],
    ratios: COMMERCE_FOLLOW_RATIOS,
    platforms: COMMERCE_PLATFORMS,
    countries: COMMERCE_COUNTRIES,
    scenes: ['studio', 'street', 'lifestyle'],
    defaultRatio: '3:4',
    defaultPlatform: 'taobao',
    defaultCount: '4',
    countMin: 1,
    countMax: 10,
    defaultCountry: 'cn',
    defaultDisplay: 'model',
    defaultScene: 'studio',
  },
  {
    id: 'talkingSell',
    slug: '/talking-sell',
    cover: '/images/commerce/talking-sell.jpg',
    chips: ['/images/commerce/chip-talk-a.jpg', '/images/commerce/talking-sell.jpg'],
    tint: 'linear-gradient(180deg, #eaf4ee 0%, #d7e8dc 100%)',
    imageMax: 5,
    followKind: 'ref',
    copyMax: 2000,
    extraMax: 500,
    fields: ['products', 'personRef', 'selling', 'platform', 'ratio', 'language', 'tone', 'duration', 'subtitle', 'count', 'extra'],
    required: ['products', 'selling'],
    ratios: COMMERCE_FOLLOW_RATIOS,
    platforms: COMMERCE_PLATFORMS,
    languages: COMMERCE_LANGUAGES,
    durations: ['5', '10', '15', '30', '45'],
    defaultRatio: '9:16',
    defaultPlatform: 'douyin',
    defaultDuration: '15',
    defaultLanguage: 'zh',
    defaultTone: 'warm',
    defaultSubtitle: 'on',
    defaultCount: '1',
    countMin: 1,
    countMax: 10,
  },
]

export const COMMERCE_SLUGS = new Set(COMMERCE_TOOLS.map(item => item.slug))

export const COMMERCE_TEMPLATE_FILTERS = ['all', 'drama', 'ugc', 'showcase', 'promo', 'set', 'poster'] as const
export type CommerceTemplateFilter = typeof COMMERCE_TEMPLATE_FILTERS[number]
export type CommerceTemplateCategory = Exclude<CommerceTemplateFilter, 'all'>

export type CommerceTemplate = {
  id: string
  toolId: CommerceToolId
  category: CommerceTemplateCategory
  cover: string
  product: string
  ratio: string
}

/** 商业广告首页「表单模板」：点「做同款」换商品、沿用模板构图。 */
export const COMMERCE_TEMPLATES: readonly CommerceTemplate[] = [
  { id: 'giantDrop', toolId: 'viralVideo', category: 'promo', cover: '/images/commerce/promo-hero.jpg', product: '/images/commerce/chip-promo-a.jpg', ratio: '3:4' },
  { id: 'hangerShow', toolId: 'outfitTryon', category: 'showcase', cover: '/images/commerce/outfit-tryon.jpg', product: '/images/commerce/chip-outfit-a.jpg', ratio: '3:4' },
  { id: 'hairMist', toolId: 'talkingSell', category: 'ugc', cover: '/images/commerce/talking-sell.jpg', product: '/images/commerce/chip-talk-a.jpg', ratio: '9:16' },
  { id: 'snackDrama', toolId: 'shopDrama', category: 'drama', cover: '/images/commerce/shop-drama.jpg', product: '/images/commerce/chip-drama-a.jpg', ratio: '9:16' },
  { id: 'kitchenWave', toolId: 'shopDrama', category: 'drama', cover: '/images/commerce/viral-shop-video.jpg', product: '/images/commerce/chip-video-a.jpg', ratio: '9:16' },
  { id: 'incenseNight', toolId: 'socialSell', category: 'ugc', cover: '/images/commerce/social-sell.jpg', product: '/images/commerce/chip-social-a.jpg', ratio: '3:4' },
  { id: 'alienSale', toolId: 'poster', category: 'poster', cover: '/images/commerce/campaign-poster.jpg', product: '/images/commerce/chip-poster-a.jpg', ratio: '3:4' },
  { id: 'pourCoffee', toolId: 'viralImage', category: 'showcase', cover: '/images/commerce/viral-image.jpg', product: '/images/commerce/chip-viral-a.jpg', ratio: '3:4' },
  { id: 'catKeys', toolId: 'productSet', category: 'set', cover: '/images/commerce/product-set.jpg', product: '/images/commerce/chip-set-a.jpg', ratio: '3:4' },
  { id: 'lipstickUgc', toolId: 'talkingSell', category: 'ugc', cover: '/images/commerce/talking-sell.jpg', product: '/images/commerce/chip-talk-a.jpg', ratio: '9:16' },
  { id: 'detailLong', toolId: 'detailPage', category: 'set', cover: '/images/commerce/detail-page.jpg', product: '/images/commerce/chip-detail-a.jpg', ratio: '9:16' },
  { id: 'sunCare', toolId: 'socialSell', category: 'ugc', cover: '/images/commerce/social-sell.jpg', product: '/images/commerce/chip-social-a.jpg', ratio: '3:4' },
  { id: 'cityTravel', toolId: 'viralImage', category: 'showcase', cover: '/images/commerce/viral-image.jpg', product: '/images/commerce/chip-viral-b.jpg', ratio: '3:4' },
  { id: 'promoBurst', toolId: 'promoHero', category: 'promo', cover: '/images/commerce/promo-hero.jpg', product: '/images/commerce/chip-promo-a.jpg', ratio: '1:1' },
  { id: 'liveVlog', toolId: 'talkingSell', category: 'ugc', cover: '/images/commerce/talking-sell.jpg', product: '/images/commerce/chip-talk-a.jpg', ratio: '9:16' },
  { id: 'redPlaid', toolId: 'poster', category: 'poster', cover: '/images/commerce/campaign-poster.jpg', product: '/images/commerce/chip-poster-a.jpg', ratio: '3:4' },
]

export function commerceToolById(id: CommerceToolId) {
  return COMMERCE_TOOLS.find(item => item.id === id)
}

export function filterCommerceTemplates(
  items: readonly CommerceTemplate[],
  category: CommerceTemplateFilter,
  query: string,
  titles: Record<string, string> = {},
) {
  const q = query.trim().toLowerCase()
  return items.filter((item) => {
    if (category !== 'all' && item.category !== category)
      return false
    if (!q)
      return true
    const title = (titles[item.id] || item.id).toLowerCase()
    return title.includes(q) || item.id.toLowerCase().includes(q)
  })
}

export function composeCommerceRemixPrompt(title: string, idea: string, ratio: string, replaceHint: string) {
  return [title, idea.trim(), ratio && `画面比例：${ratio}`, replaceHint.trim()].filter(Boolean).join('\n')
}

export function extraShotMax(field: ExtraShotKey) {
  return field === 'logo' ? 5 : 1
}

export function isExtraShotField(field: CommerceField): field is ExtraShotKey {
  return field === 'logo' || field === 'modelRef' || field === 'personRef' || field === 'bgRef'
}

export function skillSlug(slug: string | undefined) {
  const raw = String(slug || '').trim()
  if (!raw)
    return ''
  return raw.startsWith('/') ? raw : `/${raw}`
}

export function isCommerceSlug(slug: string | undefined) {
  return COMMERCE_SLUGS.has(skillSlug(slug))
}

export function isCommerceHome(tag: string) {
  return tag === COMMERCE_TAG
}

export function hasCommerceField(tool: CommerceTool, field: CommerceField) {
  return tool.fields.includes(field)
}

/** 首页技能胶囊：电商 Tab 去掉这十张工具卡，只留其余技能。 */
export function otherHomeSkills(items: Skill[], tag: string, limit = 8) {
  const list = isCommerceHome(tag) ? items.filter(item => !isCommerceSlug(item.slug)) : items
  return list.slice(0, limit)
}

export function commerceSkillMap(items: Skill[]) {
  const map = new Map<string, Skill>()
  for (const item of items) {
    const slug = skillSlug(item.slug)
    if (COMMERCE_SLUGS.has(slug) && !map.has(slug))
      map.set(slug, item)
  }
  return map
}

export type CommerceForm = {
  copy: string
  platform: string
  ratio: string
  count: string
  fidelity: 'style' | 'strict'
  remakeMode: 'strict' | 'structure'
  name: string
  language: string
  country: string
  imageType: string
  promoType: string
  look: string
  sceneText: string
  display: string
  scene: string
  tone: string
  subtitle: string
  ethnicity: string
  duration: string
  screens: string
  setItems: string[]
  pageModules: string[]
  extra: string
  mediaLink: string
}

export function emptyCommerceForm(tool: CommerceTool): CommerceForm {
  return {
    copy: '',
    platform: tool.defaultPlatform,
    ratio: tool.defaultRatio,
    count: tool.defaultCount || '',
    fidelity: tool.defaultFidelity || 'style',
    remakeMode: tool.defaultRemakeMode || 'strict',
    name: '',
    language: tool.defaultLanguage || 'zh',
    country: tool.defaultCountry || 'cn',
    imageType: tool.defaultImageType || 'hero',
    promoType: tool.defaultPromoType || 'discount',
    look: tool.defaultLook || 'clean',
    sceneText: tool.defaultSceneText ?? 'none',
    display: tool.defaultDisplay || 'model',
    scene: tool.defaultScene || '',
    tone: tool.defaultTone || 'warm',
    subtitle: tool.defaultSubtitle || 'off',
    ethnicity: tool.defaultEthnicity || 'asian',
    duration: tool.defaultDuration || '',
    screens: tool.defaultScreens || '',
    setItems: [...(tool.defaultSetItems || [])],
    pageModules: [...(tool.defaultPageModules || [])],
    extra: '',
    mediaLink: '',
  }
}

export type CommercePromptLabels = {
  selling: string
  platform: string
  ratio: string
  count: string
  fidelity: string
  fidelityStyle: string
  fidelityStrict: string
  remakeMode: string
  remakeStrict: string
  remakeStructure: string
  name: string
  language: string
  country: string
  imageType: string
  imageHero: string
  imageBanner: string
  promoType: string
  promoDiscount: string
  promoLaunch: string
  look: string
  lookClean: string
  lookPromo: string
  sceneText: string
  sceneTextNone: string
  sceneTextOn: string
  display: string
  displayModel: string
  displayFlat: string
  displayHang: string
  scene: string
  sceneStudio: string
  sceneStreet: string
  sceneLifestyle: string
  tone: string
  toneWarm: string
  toneEnergetic: string
  tonePro: string
  subtitle: string
  subtitleOn: string
  subtitleOff: string
  ethnicity: string
  duration: string
  durationFollow: string
  screens: string
  setItems: string
  pageModules: string
  ratioFollow: string
  extra: string
  mediaLink: string
  languages: Record<string, string>
  countries: Record<string, string>
  ethnicities: Record<string, string>
  setItem: Record<string, string>
  pageModule: Record<string, string>
}

function named(map: Record<string, string> | undefined, key: string) {
  return map?.[key] || key
}

function namedList(map: Record<string, string> | undefined, values: string[]) {
  return values.map(value => named(map, value)).filter(Boolean).join('、')
}

/** 把表单收成进画布的那句需求。label 由调用方按当前语言传入。 */
export function composeCommercePrompt(
  title: string,
  tool: CommerceTool,
  form: CommerceForm,
  labels: CommercePromptLabels,
  platformLabel: string,
) {
  const ratioText = form.ratio === 'follow' ? labels.ratioFollow : form.ratio
  const fidelityText = form.fidelity === 'strict' ? labels.fidelityStrict : labels.fidelityStyle
  const remakeText = form.remakeMode === 'structure' ? labels.remakeStructure : labels.remakeStrict
  const lookText = form.look === 'promo' ? labels.lookPromo : labels.lookClean
  const durationText = form.duration === 'follow' ? labels.durationFollow : form.duration ? `${form.duration}s` : ''
  const lines = [
    title,
    hasCommerceField(tool, 'name') && form.name.trim() && `${labels.name}：${form.name.trim()}`,
    hasCommerceField(tool, 'selling') && form.copy.trim() && `${labels.selling}：${form.copy.trim()}`,
    hasCommerceField(tool, 'imageType') && `${labels.imageType}：${form.imageType === 'banner' ? labels.imageBanner : labels.imageHero}`,
    hasCommerceField(tool, 'promoType') && `${labels.promoType}：${form.promoType === 'launch' ? labels.promoLaunch : labels.promoDiscount}`,
    hasCommerceField(tool, 'setItems') && form.setItems.length && `${labels.setItems}：${namedList(labels.setItem, form.setItems)}`,
    hasCommerceField(tool, 'pageModules') && form.pageModules.length && `${labels.pageModules}：${namedList(labels.pageModule, form.pageModules)}`,
    hasCommerceField(tool, 'platform') && form.platform && `${labels.platform}：${platformLabel || form.platform}`,
    hasCommerceField(tool, 'country') && form.country && `${labels.country}：${named(labels.countries, form.country)}`,
    hasCommerceField(tool, 'language') && form.language && `${labels.language}：${named(labels.languages, form.language)}`,
    hasCommerceField(tool, 'fidelity') && `${labels.fidelity}：${fidelityText}`,
    hasCommerceField(tool, 'remakeMode') && `${labels.remakeMode}：${remakeText}`,
    hasCommerceField(tool, 'look') && `${labels.look}：${lookText}`,
    hasCommerceField(tool, 'display') && `${labels.display}：${form.display === 'flat' ? labels.displayFlat : form.display === 'hang' ? labels.displayHang : labels.displayModel}`,
    hasCommerceField(tool, 'scene') && form.scene && `${labels.scene}：${form.scene === 'street' ? labels.sceneStreet : form.scene === 'lifestyle' ? labels.sceneLifestyle : labels.sceneStudio}`,
    hasCommerceField(tool, 'sceneText') && form.sceneText && `${labels.sceneText}：${form.sceneText === 'text' ? labels.sceneTextOn : labels.sceneTextNone}`,
    hasCommerceField(tool, 'tone') && `${labels.tone}：${form.tone === 'energetic' ? labels.toneEnergetic : form.tone === 'pro' ? labels.tonePro : labels.toneWarm}`,
    hasCommerceField(tool, 'subtitle') && `${labels.subtitle}：${form.subtitle === 'on' ? labels.subtitleOn : labels.subtitleOff}`,
    hasCommerceField(tool, 'ethnicity') && form.ethnicity && `${labels.ethnicity}：${named(labels.ethnicities, form.ethnicity)}`,
    hasCommerceField(tool, 'ratio') && form.ratio && `${labels.ratio}：${ratioText}`,
    hasCommerceField(tool, 'duration') && durationText && `${labels.duration}：${durationText}`,
    hasCommerceField(tool, 'count') && form.count.trim() && `${labels.count}：${form.count.trim()}`,
    hasCommerceField(tool, 'screens') && form.screens.trim() && `${labels.screens}：${form.screens.trim()}`,
    hasCommerceField(tool, 'extra') && form.extra.trim() && `${labels.extra}：${form.extra.trim()}`,
    hasCommerceField(tool, 'video') && form.mediaLink.trim() && `${labels.mediaLink}：${form.mediaLink.trim()}`,
  ]
  return lines.filter(Boolean).join('\n')
}

/** 告诉 Agent 商品套图附带的都是商品图。编号和上传顺序一致，从 1 开始。 */
export function productSetBrief(productCount: number) {
  const count = Math.max(0, Math.floor(productCount))
  const lines = ['图片顺序（从 1 开始，和附带图片一致）：']
  for (let i = 1; i <= count; i++)
    lines.push(`${i}. 商品图`)
  return lines.join('\n')
}

/** 告诉 Agent 第几张是商品、哪一张是复刻图。编号和上传顺序一致，从 1 开始。 */
export function viralImageBrief(productCount: number, hasReference: boolean) {
  const count = Math.max(0, Math.floor(productCount))
  const lines = ['图片顺序（从 1 开始，和附带图片一致）：']
  for (let i = 1; i <= count; i++)
    lines.push(`${i}. 商品图`)
  if (hasReference)
    lines.push(`${count + 1}. 复刻图`)
  return lines.join('\n')
}

/** 爆款视频复刻：在用户消息里说明每张图是什么。给模型的约束写在服务端提示词里，不要出现在这里。 */
export function viralVideoBrief(counts: { products: number, people: number, backgrounds: number }) {
  const lines = ['素材说明：']
  let index = 1
  for (let i = 0; i < Math.max(0, counts.products); i++)
    lines.push(`${index++}. 商品图：要替换进成片的商品`)
  for (let i = 0; i < Math.max(0, counts.people); i++)
    lines.push(`${index++}. 指定模特：出镜的人`)
  for (let i = 0; i < Math.max(0, counts.backgrounds); i++)
    lines.push(`${index++}. 指定背景：场景`)
  lines.push('另外附了复刻视频。高度复刻时，镜头和节奏跟着这条视频，商品换成商品图；有指定模特就换人，有指定背景就换场景。')
  return lines.join('\n')
}

export function commerceReady(
  tool: CommerceTool,
  form: CommerceForm,
  counts: { products: number, hasReference: boolean, hasVideo: boolean },
) {
  for (const need of tool.required) {
    if (need === 'products' && counts.products < 1)
      return false
    if (need === 'reference' && !counts.hasReference)
      return false
    if (need === 'video' && !counts.hasVideo)
      return false
    if (need === 'selling' && !form.copy.trim())
      return false
    if (need === 'name' && !form.name.trim())
      return false
    if (need === 'country' && !form.country)
      return false
    if (need === 'platform' && !form.platform)
      return false
    if (need === 'setItems' && form.setItems.length < 1)
      return false
    if (need === 'pageModules' && form.pageModules.length < 1)
      return false
  }
  return true
}

export function togglePick(values: string[], item: string) {
  return values.includes(item) ? values.filter(value => value !== item) : [...values, item]
}
