import { Readable } from 'node:stream'
import type { ReadableStream as WebReadableStream } from 'node:stream/web'
import { allowedMediaHosts, isAllowedMediaUrl } from '../utils/media-hosts'
import { isProxyMediaType, setMediaProxyHeaders } from '../utils/media-proxy'

type NodeHeaders = Record<string, string | string[] | undefined>
type RequestEvent = {
  node?: { req?: { headers?: NodeHeaders } }
  req?: { headers?: NodeHeaders | Pick<Headers, 'get'> }
}

/** 开发服务同时挂着两套 h3：v1 的头在 node.req.headers，v2 的头才有 Headers.get。 */
function requestHeader(event: RequestEvent, name: string) {
  const nodeValue = event.node?.req?.headers?.[name]
  if (typeof nodeValue === 'string' && nodeValue)
    return nodeValue
  if (Array.isArray(nodeValue) && nodeValue[0])
    return nodeValue[0]
  const web = event.req?.headers
  if (typeof web?.get === 'function')
    return web.get(name) || undefined
  return undefined
}

const MAX_BYTES = 512 * 1024 * 1024

/** OSS 视频没有 CORS 头，浏览器不能直接交给 ffmpeg。只代理白名单域名。 */
export default defineEventHandler(async (event) => {
  const raw = String(getQuery(event).url || '')
  let target: URL
  try {
    target = new URL(raw)
  }
  catch {
    throw createError({ statusCode: 400, statusMessage: '无效的视频地址' })
  }
  const { hosts, apiHost } = allowedMediaHosts()
  if (!isAllowedMediaUrl(target, hosts))
    throw createError({ statusCode: 400, statusMessage: '不支持的视频地址' })

  const headers: Record<string, string> = {}
  const range = requestHeader(event, 'range')
  if (range)
    headers.range = range
  if (apiHost && target.hostname === apiHost) {
    const authorization = requestHeader(event, 'authorization')
    if (authorization)
      headers.authorization = authorization
  }

  let res: Response
  try {
    res = await openAllowedMedia(target, hosts, headers)
  }
  catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error)
      throw error
    throw createError({ statusCode: 502, statusMessage: '视频读取失败' })
  }
  if (!res.ok || !res.body)
    throw createError({ statusCode: 502, statusMessage: '视频读取失败' })

  const length = Number(res.headers.get('content-length') || 0)
  const contentRange = res.headers.get('content-range') || ''
  const totalMatch = contentRange.match(/\/(\d+)\s*$/)
  const total = totalMatch ? Number(totalMatch[1]) : length
  if (Number.isFinite(total) && total > MAX_BYTES)
    throw createError({ statusCode: 413, statusMessage: '视频过大' })
  const type = ((res.headers.get('content-type') || '').split(';')[0] ?? '').trim().toLowerCase()
  if (type && !isProxyMediaType(type))
    throw createError({ statusCode: 400, statusMessage: '不是视频' })

  const nodeRes = event.node?.res
  if (!nodeRes?.setHeader)
    throw createError({ statusCode: 500, statusMessage: '视频读取失败' })
  if (res.status === 206)
    nodeRes.statusCode = 206
  if (contentRange)
    nodeRes.setHeader('content-range', contentRange)
  const acceptRanges = res.headers.get('accept-ranges')
  if (acceptRanges)
    nodeRes.setHeader('accept-ranges', acceptRanges)
  else if (res.status === 206 || range)
    nodeRes.setHeader('accept-ranges', 'bytes')
  setMediaProxyHeaders(event, type || 'video/mp4')
  if (length > 0)
    nodeRes.setHeader('content-length', String(length))
  nodeRes.setHeader('cache-control', 'private, max-age=3600')
  const stream = Readable.fromWeb(res.body as WebReadableStream)
  return new Promise<void>((resolve, reject) => {
    stream.on('error', reject)
    nodeRes.on('error', reject)
    nodeRes.on('close', () => resolve())
    stream.pipe(nodeRes)
  })
})

async function openAllowedMedia(target: URL, hosts: Set<string>, headers: Record<string, string>) {
  let current = target
  for (let hop = 0; hop < 3; hop += 1) {
    const res = await fetch(current.toString(), { headers, redirect: 'manual' })
    if (res.status < 300 || res.status >= 400)
      return res
    await res.body?.cancel()
    const location = res.headers.get('location')
    if (!location)
      throw createError({ statusCode: 502, statusMessage: '视频读取失败' })
    const next = new URL(location, current)
    if (!isAllowedMediaUrl(next, hosts))
      throw createError({ statusCode: 400, statusMessage: '不支持的视频地址' })
    current = next
  }
  throw createError({ statusCode: 502, statusMessage: '视频读取失败' })
}
