// pnpm check:models [API 根地址]。只读匿名目录，Go 校验端只从 stdin 接收样本。
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

registerHooks({
  resolve(id, context, next) {
    if (id.startsWith('~/'))
      id = new URL('../app/' + id.slice(2) + '.ts', import.meta.url).href
    if (id.startsWith('./') && !id.endsWith('.ts'))
      id += '.ts'
    return next(id, context)
  },
})
const { canvasVideoSpec } = await import('../app/utils/canvas-video-spec.ts')
const { canvasImageFrame, canvasImageSpec } = await import('../app/utils/canvas-image-spec.ts')
const { effectiveUnitPrice, estimateImagePoints, priceFactorOf, estimateTaskPoints, smartDurationSeconds, normalizePriceImageTier } = await import('../app/utils/model-price.ts')
const base = (process.argv[2] || 'http://127.0.0.1:8383').replace(/\/$/, '')
async function read(path) {
  const res = await fetch(base + path, { headers: { 'Accept-Language': 'zh-CN' }, signal: AbortSignal.timeout(20000) })
  const body = await res.json()
  if (!res.ok || !body.data)
    throw new Error('接口读取失败 ' + path + ' HTTP ' + res.status)
  return body.data
}

const rows = []
const unavailable = []
const emptyParams = []
const warnings = []
const errors = []
function checkOrder(name, keys, factors) {
  for (let i = 1; i < keys.length; i++) {
    const lower = keys[i - 1]
    const higher = keys[i]
    if ((factors[lower] ?? 1) > (factors[higher] ?? 1))
      warnings.push(name + ' 低档倍率高于高档 ' + lower + ' > ' + higher)
  }
}
const list = await read('/generation/models')
const prices = await read('/billing/model-prices')
const billing = new Map(prices.map(p => [p.model, p]))
if (billing.size !== prices.length || new Set(list.map(m => m.model)).size !== list.length)
  errors.push('同一模型存在多条记录')
for (const key of billing.keys()) {
  if (!list.some(m => m.model === key))
    errors.push(key + ' 未出现在创作列表')
}
for (const m of list) {
  const price = billing.get(m.model)
  if (!price) {
    errors.push(m.model + ' 缺少后台定价')
    continue
  }
  for (const key of ['type', 'unit', 'points_per_unit', 'member_points_per_unit', 'promo_points_per_unit', 'promo_active', 'effective_points_per_unit', 'effective_member_points_per_unit', 'price_factors']) {
    if (!isDeepStrictEqual(price[key] ?? null, m[key] ?? null))
      errors.push(m.model + ' 后台与列表不一致 ' + key)
  }
  const d = await read('/generation/models/detail?model=' + encodeURIComponent(m.model))
  if (!d.gateway_available)
    unavailable.push(m.model)
  else if (!Object.keys(d.params || {}).length)
    emptyParams.push(m.model)
  if (!m.priced)
    errors.push(m.model + ' 未定价或无可用档位')
  for (const key of ['model', 'type', 'unit', 'priced', 'points_per_unit', 'member_points_per_unit', 'effective_points_per_unit', 'effective_member_points_per_unit', 'price_factors', 'resolutions', 'default_resolution', 'durations', 'smart_duration_seconds', 'image_input', 'input_modalities', 'abilities']) {
    const normalized = v => Array.isArray(v) ? [...v].sort() : v ?? null
    if (!isDeepStrictEqual(normalized(m[key]), normalized(d[key])))
      errors.push(m.model + ' 列表与详情不一致 ' + key)
  }
  const samples = []
  const spec = canvasVideoSpec(d)
  if (m.type === 'video') {
    const raw = canvasVideoSpec({ params: d.params })
    const effective = spec.resolutions.map(r => r.toUpperCase())
    const configured = price.resolutions.split(',').map(r => r.trim().toUpperCase()).filter(Boolean)
    if (configured.length && !isDeepStrictEqual(configured, effective))
      errors.push(m.model + ' 后台分辨率 ' + configured + '，Web 可选 ' + effective)
    if (d.default_resolution && d.default_resolution.toUpperCase() !== spec.resolutionDefault.toUpperCase())
      errors.push(m.model + ' 默认分辨率无效 ' + d.default_resolution)
    if (raw.resolutionsDeclared && !isDeepStrictEqual(raw.resolutions.map(r => r.toUpperCase()).sort(), [...effective].sort()))
      warnings.push(m.model + ' 网关分辨率 ' + raw.resolutions + '，有效 ' + spec.resolutions)
    if (raw.durationsDeclared && !isDeepStrictEqual(raw.durations, spec.durations))
      warnings.push(m.model + ' 网关时长 ' + raw.durations + '，有效 ' + spec.durations)
    const factors = d.price_factors?.resolution || {}
    const rank = r => r.endsWith('K') ? Number.parseFloat(r) * 1024 : Number.parseFloat(r)
    checkOrder(m.model, [...effective].sort((a, b) => rank(a) - rank(b)), factors)
    for (const key of effective) {
      if (Object.keys(factors).length && !factors[key])
        (d.price_factors.manual ? warnings : errors).push(m.model + ' 未单列倍率 ' + key)
    }
  }
  if (m.type === 'image') {
    const { image_output_tier: sizes = {}, image_quality: grades = {} } = d.price_factors || {}
    checkOrder(m.model, ['0.5K', '1K', '2K', '4K'].filter(k => k in sizes), sizes)
    checkOrder(m.model, ['low', 'medium', 'high', 'xhigh', 'max'].filter(k => k in grades), grades)
    const frame = canvasImageFrame(d)
    const fields = canvasImageSpec(d).fields
    const qualities = fields.find(f => f.name === 'quality')?.options || []
    if (!d.gateway_available || !fields.length || !frame.active)
      errors.push(m.model + ' 缺少可用图片详情或尺寸')
    for (const grade of Object.keys(grades)) {
      if (!qualities.includes(grade))
        errors.push(m.model + ' 缺少已定价画质 ' + grade)
    }
    const tiers = new Set()
    for (const ratio of frame.ratios) {
      const available = frame.claritiesFor?.(ratio) ?? frame.clarities
      for (const clarity of available.length ? available : ['']) {
        const size = frame.sizeFor(ratio, clarity)
        const tier = normalizePriceImageTier(size)
        tiers.add(tier)
        if (!size || (Object.keys(sizes).length && (!sizes[tier] || (clarity && clarity !== tier))))
          errors.push(m.model + ' 尺寸与计价档不匹配 ' + ratio + ' ' + clarity + ' ' + size)
        for (const quality of qualities.length ? qualities : ['']) {
          for (const member of [false, true]) {
            for (const images of d.image_input === 'none' ? [0] : [0, 1, 4])
              samples.push({ member, images, quality, clarity, size, points: estimateImagePoints(d, member, { size, clarity, quality }, images) })
          }
        }
      }
    }
    for (const tier of Object.keys(sizes)) {
      if (!tiers.has(tier))
        errors.push(m.model + ' 缺少已定价尺寸 ' + tier)
    }
    console.log(m.model, '详情', d.detail_source || 'gateway', '参数', d.params_source || 'gateway', '画布报价样本', samples.length)
  }
  for (const member of [false, true]) {
    const unit = effectiveUnitPrice(d, member)
    if (m.type === 'video') {
      const times = spec.smartDuration ? [...spec.durations, -1] : spec.durations
      for (const resolution of spec.resolutions) {
        for (const duration of times) {
          const seconds = duration === -1 ? (d.smart_duration_seconds || smartDurationSeconds(d.durations)) : duration
          for (const [images, videoSeconds, audio] of [[0, 0, false], [1, 0, false], [2, 0, false], [0, 3, false], [1, 3, true]]) {
            const factor = priceFactorOf(d.price_factors, resolution, videoSeconds > 0, seconds, videoSeconds, d.model, images, audio)
            samples.push({ member, resolution, duration, images, videoSeconds, audio, points: estimateTaskPoints(unit, m.unit, 1, seconds, factor) })
          }
        }
      }
    }
    else if (m.type === 'image') {
      const levels = Object.keys(d.price_factors?.image_output_tier || {})
      const grades = Object.keys(d.price_factors?.image_quality || {})
      for (const clarity of levels.length ? levels : ['1K', '2K']) {
        for (const quality of ['std', ...grades]) {
          for (const images of d.image_input === 'none' ? [0] : [0, 1, 4])
            samples.push({ member, images, quality, clarity, points: estimateImagePoints(d, member, { clarity, quality }, images) })
        }
      }
    }
    else {
      for (const duration of m.unit === 'second' ? [1, 5, 60] : [1])
        samples.push({ member, duration, points: estimateTaskPoints(unit, m.unit, 1, duration) })
    }
  }
  rows.push({ price, params: d.params, samples })
}
if (unavailable.length)
  console.warn('网关详情不可用，仅核对本地定价和接口字段', unavailable.join(', '))
if (emptyParams.length)
  console.warn('网关详情可用但参数表为空，仅核对本地定价和接口字段', emptyParams.join(', '))
for (const msg of warnings)
  console.warn('需复核', msg)
for (const msg of errors)
  console.error('错误', msg)
const result = spawnSync('go', ['run', './cmd/model-check'], {
  cwd: process.env.EASYTV_API_DIR || fileURLToPath(new URL('../../easytv-api/', import.meta.url)),
  input: JSON.stringify(rows), stdio: ['pipe', 'inherit', 'inherit'],
})
if (result.error)
  throw result.error
if (result.status !== 0 || errors.length)
  process.exitCode = 1
