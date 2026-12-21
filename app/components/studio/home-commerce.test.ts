import { describe, expect, it } from 'vitest'
import type { Skill } from '~/types/creative'
import {
  COMMERCE_TEMPLATES,
  COMMERCE_TOOLS,
  commerceReady,
  commerceSkillMap,
  commerceToolById,
  composeCommercePrompt,
  composeCommerceRemixPrompt,
  viralImageBrief,
  viralVideoBrief,
  productSetBrief,
  emptyCommerceForm,
  filterCommerceTemplates,
  isCommerceHome,
  isCommerceSlug,
  otherHomeSkills,
  skillSlug,
} from './home-commerce'

const skill = (id: number, slug: string, title = slug): Skill => ({
  id,
  title,
  slug,
  description: '',
  author_name: 'EasyTV',
  category: '商业广告',
  cover_url: '',
  video_url: '',
  scene: '',
  howto: '',
  output: '',
  prompt: '',
  guide: '',
  output_format: '',
  uses: 0,
  stars: 0,
  sort_order: 0,
  status: 1,
  user_id: 0,
  graph_nodes: 0,
  team_id: 0,
  shared: 0,
  created_at: 0,
  updated_at: 0,
})

const labels = {
  selling: '卖点',
  platform: '平台',
  ratio: '画幅',
  count: '数量',
  fidelity: '复刻程度',
  fidelityStyle: '参考风格',
  fidelityStrict: '高度复刻',
  remakeMode: '复刻方向',
  remakeStrict: '高度复刻',
  remakeStructure: '复刻结构',
  name: '商品名称',
  language: '语言',
  country: '国家',
  imageType: '图片类型',
  imageHero: '促销主图',
  imageBanner: '横版 Banner',
  promoType: '活动类型',
  promoDiscount: '限时优惠',
  promoLaunch: '新品上市',
  look: '视觉风格',
  lookClean: '简洁商业',
  lookPromo: '突出优惠信息',
  sceneText: '场景图文字',
  sceneTextNone: '无文字场景图',
  sceneTextOn: '带文字场景图',
  display: '展示方式',
  displayModel: '模特上身',
  displayFlat: '平铺展示',
  displayHang: '挂拍展示',
  scene: '场景',
  sceneStudio: '纯色影棚',
  sceneStreet: '街头街拍',
  sceneLifestyle: '生活场景',
  tone: '口播语气',
  toneWarm: '自然亲切',
  toneEnergetic: '热情活力',
  tonePro: '专业讲解',
  subtitle: '字幕',
  subtitleOn: '开启',
  subtitleOff: '关闭',
  ethnicity: '人种',
  duration: '时长',
  durationFollow: '跟随复刻视频',
  screens: '详情页屏数',
  setItems: '套图内容',
  pageModules: '详情页模块',
  ratioFollow: '跟随复刻图',
  extra: '补充说明',
  mediaLink: '素材链接',
  languages: { zh: '简体中文', en: 'English', ja: '日本語', ko: '한국어' },
  countries: { cn: '中国', us: '美国', jp: '日本', kr: '韩国', sea: '东南亚' },
  ethnicities: { asian: '亚洲人' },
  setItem: { hero: '商品主图', detail: '细节特写', scene: '使用场景', selling: '卖点说明', specs: '规格参数' },
  pageModule: { brand: '品牌介绍', points: '核心卖点', detail: '细节展示', scene: '使用场景', specs: '规格参数' },
}

describe('首页电商工具卡', () => {
  it('识别十个电商工具 slug', () => {
    expect(isCommerceSlug('/campaign-poster')).toBe(true)
    expect(isCommerceSlug('viral-image')).toBe(true)
    expect(isCommerceSlug('/story-tvc')).toBe(false)
    expect(skillSlug('outfit-tryon')).toBe('/outfit-tryon')
    expect(COMMERCE_TOOLS).toHaveLength(10)
    expect(COMMERCE_TOOLS.every(item => item.cover.startsWith('/images/commerce/'))).toBe(true)
    expect(new Set(COMMERCE_TOOLS.map(item => item.fields.join(','))).size).toBe(10)
    expect(COMMERCE_TOOLS.every(item => item.fields.includes('ratio'))).toBe(true)
    expect(COMMERCE_TOOLS.filter(item => !item.fields.includes('extra')).map(item => item.id)).toEqual(['socialSell', 'shopDrama'])
    expect(COMMERCE_TOOLS.find(item => item.id === 'detailPage')?.fields).toEqual(expect.arrayContaining(['name', 'logo', 'country', 'language', 'pageModules', 'screens']))
    expect(COMMERCE_TOOLS.find(item => item.id === 'productSet')?.fields).toEqual(['products', 'name', 'selling', 'setItems', 'platform', 'ratio', 'language', 'look', 'count', 'extra'])
    expect(COMMERCE_TOOLS.find(item => item.id === 'viralVideo')?.fields).toEqual(expect.arrayContaining(['remakeMode', 'subtitle', 'personRef', 'ethnicity']))
    expect(COMMERCE_TOOLS.find(item => item.id === 'talkingSell')?.fields).toContain('tone')
  })

  it('商业广告胶囊去掉这十个，其它分类原样截取', () => {
    const items = [
      skill(1, '/campaign-poster', '营销海报'),
      skill(2, '/story-tvc', '剧情TVC广告片'),
      skill(3, '/beauty-still', '高端美妆商业摄影'),
    ]
    expect(otherHomeSkills(items, '商业广告').map(item => item.title)).toEqual(['剧情TVC广告片', '高端美妆商业摄影'])
    expect(otherHomeSkills(items, '电影美学').map(item => item.id)).toEqual([1, 2, 3])
    expect(isCommerceHome('商业广告')).toBe(true)
  })

  it('按 slug 对齐官方技能，重复 slug 只留第一条', () => {
    const map = commerceSkillMap([
      skill(9, '/poster'),
      skill(4, '/campaign-poster', '营销海报'),
      skill(5, 'campaign-poster', '重复'),
    ])
    expect(map.get('/campaign-poster')?.id).toBe(4)
    expect(map.size).toBe(1)
  })

  it('把表单收成进画布的需求', () => {
    const tool = COMMERCE_TOOLS.find(item => item.id === 'detailPage')!
    const form = { ...emptyCommerceForm(tool), name: '白桃气泡水', extra: '不要水印' }
    expect(composeCommercePrompt('A+ / 详情页', tool, form, labels, '淘宝／天猫')).toBe([
      'A+ / 详情页',
      '商品名称：白桃气泡水',
      '详情页模块：品牌介绍、核心卖点、细节展示、使用场景',
      '平台：淘宝／天猫',
      '国家：中国',
      '语言：简体中文',
      '画幅：9:16',
      '详情页屏数：5',
      '补充说明：不要水印',
    ].join('\n'))
  })

  it('必填对齐：爆款图只卡复刻图，口播文案和详情页名称要填', () => {
    const viral = COMMERCE_TOOLS.find(item => item.id === 'viralImage')!
    const form = emptyCommerceForm(viral)
    expect(commerceReady(viral, form, { products: 0, hasReference: false, hasVideo: false })).toBe(false)
    expect(commerceReady(viral, form, { products: 0, hasReference: true, hasVideo: false })).toBe(true)
    const strict = composeCommercePrompt('爆款图复刻', viral, { ...form, fidelity: 'strict', ratio: 'follow' }, labels, '淘宝')
    expect(strict).toContain('复刻程度：高度复刻')
    expect(strict).not.toContain('按复刻图直接出图')
    expect(viralImageBrief(1, true)).toBe('图片顺序（从 1 开始，和附带图片一致）：\n1. 商品图\n2. 复刻图')
    expect(productSetBrief(2)).toBe('图片顺序（从 1 开始，和附带图片一致）：\n1. 商品图\n2. 商品图')
    const videoBrief = viralVideoBrief({ products: 1, people: 1, backgrounds: 1 })
    expect(videoBrief).toContain('1. 商品图：要替换进成片的商品')
    expect(videoBrief).toContain('2. 指定模特：出镜的人')
    expect(videoBrief).toContain('3. 指定背景：场景')
    expect(videoBrief).not.toContain('不要再问')
    expect(videoBrief).not.toContain('第一张')
    const talk = COMMERCE_TOOLS.find(item => item.id === 'talkingSell')!
    expect(commerceReady(talk, emptyCommerceForm(talk), { products: 1, hasReference: false, hasVideo: false })).toBe(false)
    const detail = commerceToolById('detailPage')!
    expect(emptyCommerceForm(detail).screens).toBe('5')
    expect(emptyCommerceForm(detail).pageModules).not.toContain('specs')
    expect(emptyCommerceForm(commerceToolById('productSet')!).count).toBe('4')
    const set = commerceToolById('productSet')!
    expect(commerceReady(set, emptyCommerceForm(set), { products: 1, hasReference: false, hasVideo: false })).toBe(false)
    expect(commerceReady(set, { ...emptyCommerceForm(set), name: '白桃气泡水' }, { products: 1, hasReference: false, hasVideo: false })).toBe(true)
    expect(composeCommercePrompt('商品套图', set, { ...emptyCommerceForm(set), name: '白桃气泡水' }, labels, '淘宝／天猫')).toContain('商品名称：白桃气泡水')
    expect(commerceToolById('viralVideo')?.durations).toEqual(expect.arrayContaining(['120', '300']))
  })

  it('表单模板按分类和标题筛选，做同款收成进画布的需求', () => {
    expect(COMMERCE_TEMPLATES.length).toBeGreaterThanOrEqual(12)
    expect(new Set(COMMERCE_TEMPLATES.map(item => item.id)).size).toBe(COMMERCE_TEMPLATES.length)
    expect(COMMERCE_TEMPLATES.every(item => commerceToolById(item.toolId))).toBe(true)
    expect(filterCommerceTemplates(COMMERCE_TEMPLATES, 'poster', '').every(item => item.category === 'poster')).toBe(true)
    expect(filterCommerceTemplates(COMMERCE_TEMPLATES, 'all', '口红', { lipstickUgc: '逼真UGC口红测评' }).map(item => item.id)).toEqual(['lipstickUgc'])
    expect(composeCommerceRemixPrompt('微缩场景巨型商品落下', '请按微缩海滩构图，让商品从空中落下。', '3:4', '请把模板中的商品换成用户上传的商品。')).toBe([
      '微缩场景巨型商品落下',
      '请按微缩海滩构图，让商品从空中落下。',
      '画面比例：3:4',
      '请把模板中的商品换成用户上传的商品。',
    ].join('\n'))
  })
})
