import type { ViralEntity } from './canvas-viral'

export type RemakeOptions = {
  direction: string
  videoModel: string
  visionModel: string
  resolution: string
  pictures: Partial<Record<'role' | 'scene', { assetId: number, assetName: string, url: string }>>
}

export type RemakeEntry = { assetId: number, versions: number, options: RemakeOptions }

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
