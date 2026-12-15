import type { Asset } from '~/types/creative'
import { downloadProxyUrl, fetchDownloadBlob } from './canvas-download'
import { resolveMediaUrl } from './media'

type DirectoryPicker = (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>

// 显示名可由其他成员修改，批量写到磁盘时只采用媒体文件扩展名。
const mediaExtension = /\.(?:png|jpe?g|webp|gif|avif|heic|heif|bmp|tiff?|mp4|m4v|mov|webm|mkv|avi|mpeg|mp3|wav|ogg|opus|m4a|aac|flac)$/i

/** 素材可来自队友或外部导入。净化名称、补全扩展名，避免把显示名称当路径。 */
function downloadName(item: Asset) {
  const name = item.name.normalize().trim().replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]/gu, '_')
    .replace(/^\.+|[ .]+$/g, '')
  const ext = name.match(mediaExtension)?.[0]
  const raw = item.mime?.split('/')[1]?.split(';')[0]?.toLowerCase()
  const mime = raw === 'jpeg' ? 'jpg' : raw === 'mpeg' && item.type === 'audio' ? 'mp3' : raw
  const suffix = ext || item.url.split(/[?#]/)[0]?.match(mediaExtension)?.[0]
    || (mime && mediaExtension.test('.' + mime) ? '.' + mime : '.bin')
  const base = (ext ? name.slice(0, -ext.length) : name) || 'asset-' + item.id
  // 留出多字节字符和重名后缀的长度。
  const stem = Array.from(base).slice(0, 56).join('').replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, '_$1')
  return { stem, suffix }
}

async function exists(dir: FileSystemDirectoryHandle, name: string) {
  try {
    await dir.getFileHandle(name)
    return true
  }
  catch (err) {
    if (err instanceof DOMException) {
      if (err.name === 'NotFoundError')
        return false
      if (err.name === 'TypeMismatchError')
        return true // 同名子目录
    }
    throw err
  }
}

async function fetchMediaStream(href: string) {
  // 与画布下载沿用同一条跨域代理。批量不创建 Blob，直接流式写入选中的目录。
  let response = await fetch(href).catch(() => null)
  if (!response?.ok) {
    const proxy = downloadProxyUrl(href, window.location.origin)
    if (proxy)
      response = await fetch(proxy)
  }
  if (!response?.ok || !response.body)
    throw new Error('Media unavailable')
  return response.body
}

function startDownload(name: string, url: string) {
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
}

/**
 * 仅从下载按钮调用。选目录需要浏览器的用户手势；用户取消时交给页面直接退出。
 * 单项和不支持目录选择的浏览器使用普通下载，不弹出多张新标签页。
 */
export async function downloadAssets(items: Asset[], onProgress?: (done: number) => void) {
  const { showDirectoryPicker } = window as Window & { showDirectoryPicker?: DirectoryPicker }
  const dir = items.length > 1 && showDirectoryPicker
    ? await showDirectoryPicker.call(window, { mode: 'readwrite' })
    : undefined
  const used = new Set<string>()
  let failed = 0
  let opened = 0
  let done = 0
  for (const item of items) {
    try {
      const href = resolveMediaUrl(item.url)
      const url = new URL(href, window.location.origin)
      if (!href || !['http:', 'https:', 'blob:'].includes(url.protocol))
        throw new Error('Invalid media URL')
      // 拿到响应后再检查同名文件，尽量缩短检查和创建文件之间的间隔。
      const stream = dir ? await fetchMediaStream(url.href) : undefined
      const { stem, suffix } = downloadName(item)
      let name = stem + suffix
      let n = 1
      while (used.has(name.toLowerCase()) || (dir && await exists(dir, name))) {
        name = stem + ' (' + n++ + ')' + suffix
      }
      used.add(name.toLowerCase())
      if (dir && stream) {
        const handle = await dir.getFileHandle(name, { create: true })
        await stream.pipeTo(await handle.createWritable())
      }
      else if (url.origin === window.location.origin || url.protocol === 'blob:') {
        startDownload(name, url.href)
      }
      else {
        const result = await fetchDownloadBlob(url.href, window.location.origin, path => fetch(path))
        if (result.via === 'open') {
          const tab = items.length === 1 && window.open(url.href, '_blank')
          if (!tab)
            throw new Error('Download unavailable')
          tab.opener = null
          opened++
        }
        else {
          const objectUrl = URL.createObjectURL(result.blob)
          try {
            startDownload(name, objectUrl)
          }
          finally {
            // 让浏览器先接管文件，开始下一次请求前释放本条资源。
            await new Promise(resolve => setTimeout(resolve, 250))
            URL.revokeObjectURL(objectUrl)
          }
        }
      }
    }
    catch {
      failed++
    }
    done++
    onProgress?.(done)
  }
  return { failed, opened }
}
