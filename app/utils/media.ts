/** 仓库不放演示大文件。登录页和运镜预览先用这一条远程视频占位。 */
export const PLACEHOLDER_VIDEO_URL = 'https://tv-oss.easyapi.com/easytv/2026/10/27/1793093335600tx4xHL.mp4'

/**
 * 媒体地址解析：
 * - `/upload/...`：后端本地存储，拼 API Base URL
 * - `http(s)://...`：原样
 * - 其它相对路径（如 `/videos/showcase/x.mp4`）：前端 public 目录静态资源，原样
 */
export function resolveMediaUrl(url: string | null | undefined): string {
  return mediaUrlAtBase(url)
}

function mediaUrlAtBase(url: string | null | undefined, apiBaseUrl?: string): string {
  const value = String(url ?? '').trim()
  if (!value.startsWith('/upload/'))
    return value
  const base = apiBaseUrl ?? String(useRuntimeConfig().public.apiBaseUrl || '')
  return `${base.replace(/\/$/, '')}${value}`
}

/** SSR 的分享图可能在 setup 结束后才求值，必须按当前请求提前捕获地址。 */
export function createPageMediaUrls(config: { siteUrl?: string, apiBaseUrl?: string }) {
  const siteUrl = String(config.siteUrl || '').replace(/\/$/, '')
  const apiBaseUrl = String(config.apiBaseUrl || '')
  const resolveMediaUrl = (url: string | null | undefined) => mediaUrlAtBase(url, apiBaseUrl)
  function absolute(url: string) {
    const resolved = resolveMediaUrl(url)
    return /^https?:/i.test(resolved) ? resolved : `${siteUrl}${resolved}`
  }
  return { siteUrl, resolveMediaUrl, absolute }
}

/** 是否是可直接播放/展示的媒体地址（生成结果或上传资产） */
export function isMediaUrl(value: string | null | undefined): boolean {
  const v = String(value ?? '').trim()
  return /^(https?:|data:|blob:)/i.test(v) || v.startsWith('/upload/') || v.startsWith('/videos/') || v.startsWith('/images/')
}

/** 1234 → 1.2k */
export function formatCount(n: number | null | undefined): string {
  const v = Number(n) || 0
  if (v >= 1000)
    return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`
  return String(v)
}
