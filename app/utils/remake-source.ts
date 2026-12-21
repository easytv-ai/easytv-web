import type { Asset } from '~/types/creative'
import type { CanvasNodeData } from './canvas-node-kinds'
import type { ViralPlan, ViralEntity } from './canvas-viral'

/** 本地原片必须匹配本次导入的身份，不能让两条未上传视频因缺少资产 ID 而相等。 */
export function matchesRemakeSource(data: CanvasNodeData, source: Pick<ViralPlan, 'sourceKey' | 'sourceAssetId'>) {
  return source.sourceAssetId > 0
    ? source.sourceAssetId === Number(data.assetId)
    : !!source.sourceKey && source.sourceKey === data.remakeLocal?.key
}

/** 拉片期间原片已落到资产库：本地身份换成资产 ID，只给当前这条原片用。 */
export function remakeSourceUploaded(data: CanvasNodeData, source: Pick<ViralPlan, 'sourceKey' | 'sourceAssetId'>) {
  return !!source.sourceKey && !source.sourceAssetId && Number(data.assetId) > 0 && !data.remakeLocal && !!data.content
}

/** 原片传到线上后写回节点：预览改成资产地址。拉片身份仍靠 remakeLocal.key，分析完成后再摘掉。 */
export function remakeAssetPatch(data: CanvasNodeData, asset: { id: number, url: string }): Partial<CanvasNodeData> {
  const job = data.viralAnalysisJob
  return {
    content: asset.url,
    assetId: asset.id,
    remakeLocal: data.viralPlan?.shots?.length ? undefined : data.remakeLocal,
    ...updateRemakePlans(data, item => ({ ...item, sourceAssetId: asset.id })),
    ...(job ? {
      viralAnalysisJob: {
        ...job,
        analysis: { ...job.analysis, sourceAssetId: asset.id },
      },
    } : {}),
  }
}

/** 重连时校验首、中、尾三段，避免整条视频进内存。 */
export async function remakeFingerprint(file: File) {
  const size = 64 * 1024
  const bytes = await new Blob([0, Math.floor(file.size / 2), Math.max(0, file.size - size)]
    .map(offset => file.slice(offset, offset + size))).arrayBuffer()
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
}

export function updateRemakePlans(data: CanvasNodeData, update: (plan: ViralPlan) => ViralPlan) {
  const versions = data.remakeVersions
  return {
    viralPlan: data.viralPlan ? update(data.viralPlan) : data.viralPlan,
    remakeVersions: versions && {
      ...versions,
      saved: Object.fromEntries(Object.entries(versions.saved).map(([i, plan]) => [i, update(plan)])),
    },
  }
}

export type RemakeOptions = {
  pendingPictures?: ('role' | 'scene')[]
  direction: string
  videoModel: string
  visionModel: string
  resolution: string
  pictures: Partial<Record<'role' | 'scene', { assetId: number, assetName: string, url: string }>>
}

/** 仅在首页点击后交接一次，路由和画布数据都不能单独发起扣费。 */
export type RemakeDraft = {
  versions: number
  options: Omit<RemakeOptions, 'pictures'>
  analysisPoints: number
  width: number
  height: number
  duration: number
  media: { video: File | Asset, role?: File | Asset, scene?: File | Asset }
}

// 仅在同一标签页的客户端导航期间持有 File。首页预览 URL 会在卸载时释放。
let pending: { id: string, draft: RemakeDraft } | undefined
export function stashRemakeDraft(draft: RemakeDraft) {
  const id = globalThis.crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)
  pending = { id, draft }
  return id
}

export function takeRemakeDraft(id: unknown) {
  if (!pending || pending.id !== id)
    return null
  const draft = pending.draft
  pending = undefined
  return draft
}

/** 对应类型的首个识别对象预填替换图，未识别到也保留为可编辑的替换项。 */
export function applyRemakePictures(entities: ViralEntity[], options?: RemakeOptions) {
  if (!options)
    return entities
  const next = [...entities]
  for (const kind of ['role', 'scene'] as const) {
    const picture = options.pictures[kind]
    if (!picture)
      continue
    const index = next.findIndex(item => item.kind === kind)
    if (index >= 0)
      next[index] = { ...next[index]!, ...picture }
    else
      next.push({ id: 'home-' + kind, kind, name: picture.assetName, note: '', ...picture })
  }
  return next
}

const maxBytes = 200 * 1024 * 1024

export function remakeAssetId(value: unknown): number {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value))
    return 0
  const id = Number(value)
  return Number.isSafeInteger(id) ? id : 0
}

export function isRemakeFile(file: File) {
  return /\.(mp4|mov|webm)$/i.test(file.name) && file.size > 0 && file.size <= maxBytes
}

const extensions: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
}

/** 只读浏览器允许访问的直链，不带登录信息，不通过服务端代理。 */
export async function fetchRemakeVideo(link: string, signal: AbortSignal, onProgress?: (loaded: number, total: number) => void) {
  const url = new URL(link.trim())
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    throw new Error('url')
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal })
  const mime = res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? ''
  const ext = extensions[mime]
  const total = Number(res.headers.get('content-length')) || 0
  if (!res.ok || !res.body || !ext || total > maxBytes) {
    await res.body?.cancel()
    throw new Error('video')
  }
  const reader = res.body.getReader()
  let size = 0
  const parts: BlobPart[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done)
      break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw new Error('size')
    }
    parts.push(value)
    onProgress?.(size, total)
  }
  const name = url.pathname.split('/').pop()?.replace(/\.(mov|webm|mp4)$/i, '') || 'video'
  return new File(parts, name.slice(0, 100) + '.' + ext, { type: mime })
}
