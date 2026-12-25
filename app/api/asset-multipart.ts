import http from '~/api/http'
import type { ApiResponse, Asset } from '~/types/creative'
import { getUserId } from '~/utils/auth-user'
import { DIRECT_UPLOAD_THRESHOLD } from '~/utils/asset-direct-upload'
import { getHttpStatusMessage } from '~/utils/http-status-message'
import { readWorkspaceTeamId } from '~/utils/workspace'

export const VIDEO_COMPLETE_TIMEOUT = 120_000
const MiB = 1024 * 1024
const base = '/user/asset/multipart'
const active = new Set<string>()
type Result = ApiResponse<Asset>
type Session = {
  enabled: boolean
  expired?: boolean
  processing?: boolean
  asset?: Asset
  session_id: string
  part_size: number
  parts?: number[] | null
}

export function multipartMime(file: File, source?: string, publish = false) {
  if ((!publish && file.size < DIRECT_UPLOAD_THRESHOLD) || (source && source !== 'upload' && source !== 'media' && source !== 'compose'))
    return ''
  if (/\.mp4$/i.test(file.name))
    return 'video/mp4'
  if (/\.mov$/i.test(file.name))
    return 'video/quicktime'
  return ''
}

function workspace() {
  return getUserId() + ':' + readWorkspaceTeamId()
}

// 逐块校验全部内容，避免同名同大小的不同文件被拼接。只持久化摘要对应的随机请求键。
async function resumeSlot(file: File, context: string) {
  if (!crypto.subtle)
    return ''
  const chunk = 8 * MiB
  const hashes = new Uint8Array((1 + Math.ceil(file.size / chunk)) * 32)
  hashes.set(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(context))))
  for (let start = 0; start < file.size; start += chunk) {
    const bytes = await file.slice(start, start + chunk).arrayBuffer()
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    hashes.set(new Uint8Array(hash), (start / chunk + 1) * 32)
  }
  const digest = await crypto.subtle.digest('SHA-256', hashes)
  return 'easytv:multipart:' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

function putPart(url: string, blob: Blob, progress: (loaded: number) => void, signal?: AbortSignal) {
  // 不经 http 封装，避免把站点的登录信息发送到 OSS。由浏览器根据 Blob 设置 Content-Length。
  return new Promise<'ok' | 'network' | 'failed'>((resolve) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.timeout = 300_000
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    xhr.upload.onprogress = event => progress(event.loaded)
    const cancel = () => xhr.abort()
    signal?.addEventListener('abort', cancel, { once: true })
    const finish = (result: 'ok' | 'network' | 'failed') => {
      signal?.removeEventListener('abort', cancel)
      resolve(result)
    }
    xhr.onload = () => finish(xhr.status === 200 ? 'ok' : 'failed')
    xhr.onerror = () => finish('network')
    xhr.onabort = xhr.ontimeout = () => finish('failed')
    xhr.send(blob)
  })
}

async function sendParts(file: File, session: Session, owner: string, progress?: (percent: number) => void, signal?: AbortSignal) {
  const { session_id, part_size: size } = session
  if (!session_id || !Number.isSafeInteger(size) || size <= 0 || Math.ceil(file.size / size) > 10000)
    return false
  const count = Math.ceil(file.size / size)
  const done = new Set(session.parts)
  const loaded = new Map<number, number>()
  let total = 0
  let failed = false
  let unreachable = false
  function report(number: number, bytes: number) {
    const previous = loaded.get(number) || 0
    if (failed || bytes <= previous)
      return
    total += bytes - previous
    loaded.set(number, bytes)
    progress?.(Math.min(99, Math.floor(total / file.size * 100)))
  }
  const valid = () => !failed && !signal?.aborted && workspace() === owner
  const pending: number[] = []
  for (let number = 1; number <= count; number++) {
    if (done.has(number))
      report(number, Math.min(size, file.size - (number - 1) * size))
    else
      pending.push(number)
  }

  async function sign(part_number: number, part_numbers?: number[]): Promise<{ url: string, urls?: Record<number, string> } | undefined> {
    for (let attempt = 0; attempt < 3 && valid(); attempt++) {
      if (attempt)
        await waitForUpload(attempt * 500, signal)
      if (!valid())
        break
      const body = { session_id, part_number, ...(part_numbers ? { part_numbers } : {}) }
      const res = await http.post(base + '/part', body, undefined, undefined, { signal })
      if (res?.success && res.data?.url)
        return res.data
      if (!res?.transportError && !(res?.statusCode >= 500))
        break
    }
  }

  async function uploadPart(number: number, signed?: string) {
    const start = (number - 1) * size
    const blob = file.slice(start, start + size)
    for (let attempt = 0; attempt < 3 && valid(); attempt++) {
      if (attempt)
        await waitForUpload(attempt * 500, signal)
      // 初次使用本批签名。旧版服务只签首片、或 PUT 失败时，单独签当前片。
      const url = !attempt && signed ? signed : (await sign(number))?.url
      if (!url || !valid())
        break
      const result = await putPart(url, blob, bytes => report(number, bytes), signal)
      if (result === 'ok') {
        report(number, blob.size)
        return
      }
      if (attempt === 2 && result === 'network')
        unreachable = true
    }
    failed = true
  }

  // 一批最多 6 片，等 3 路上传全部完成再请求下一批，避免后面的签名在弱网下提前过期。
  let supportsBatch = true
  for (let start = 0; start < pending.length && valid(); start += 6) {
    const batch = pending.slice(start, start + 6)
    const urls: Record<number, string> = {}
    if (supportsBatch && batch.length > 1) {
      const first = batch[0]!
      const signed = await sign(first, batch)
      if (!signed)
        return false
      supportsBatch = Boolean(signed.urls)
      Object.assign(urls, signed.urls)
      urls[first] = signed.url
    }
    let next = 0
    const worker = async () => {
      while (valid() && next < batch.length) {
        const number = batch[next++]!
        await uploadPart(number, urls[number])
      }
    }
    await Promise.all([worker(), worker(), worker()])
  }
  return unreachable ? 'network' : valid()
}

type InitResult = ApiResponse<Session> & { statusCode?: number, transportError?: string }

function transient(res?: { statusCode?: number, transportError?: string }) {
  return res?.transportError === 'timeout' || res?.transportError === 'network'
    || res?.statusCode === 502 || res?.statusCode === 504
}

function waitForUpload(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve) => {
    function done() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal?.addEventListener('abort', done, { once: true })
  })
}

// 合并后的校验可能持续 12 分钟。代理断开时先确认服务端状态，避免并发提交合并。
async function completeMultipart(session: Session, init: () => Promise<InitResult>, owner: string, interrupted: Result, signal?: AbortSignal): Promise<Result> {
  const timeout = VIDEO_COMPLETE_TIMEOUT
  const deadline = Date.now() + timeout
  const valid = () => !signal?.aborted && workspace() === owner
  let polling = Boolean(session.processing)
  let delay = 5000
  let attempts = 0
  while (valid()) {
    if (polling) {
      await waitForUpload(delay, signal)
      if (!valid())
        return interrupted
      delay = Math.min(delay * 2, 30_000)
      const res = await init()
      if (!valid())
        return interrupted
      if (res?.success && res.data?.asset)
        return { success: true, data: res.data.asset }
      if (Date.now() >= deadline)
        return interrupted
      if (transient(res))
        continue
      if (!res?.success || !res.data?.enabled || res.data.expired || res.data.session_id !== session.session_id)
        return { success: false, message: res?.message || interrupted.message }
      if (res.data.processing)
        continue
    }
    if (attempts >= 2)
      return interrupted
    attempts++
    const result = await http.post(base + '/complete', { session_id: session.session_id }, undefined, undefined, { timeout, signal })
    if (!valid())
      return interrupted
    if (!transient(result))
      return result
    polling = true
  }
  return interrupted
}

export async function uploadMultipart(file: File, mime: string, form: FormData, key: string, fallback: () => Promise<Result>, progress?: (percent: number) => void, signal?: AbortSignal, onFinalize?: () => void): Promise<Result> {
  if (file.size > 2048 * MiB)
    return { success: false, message: getHttpStatusMessage(413) }
  const owner = workspace()
  const info = {
    name: file.name,
    size: file.size,
    mime,
    source: form.get('source') || 'upload',
    project_id: Number(form.get('project_id')) || undefined,
    canvas_id: Number(form.get('canvas_id')) || undefined,
    library_category: form.get('library_category') || undefined,
  }
  const message = '上传中断，请重新选择同一文件继续上传'
  const interrupted = { success: false, message: tryUseNuxtApp()?.$i18n?.t('assets.uploadInterrupted') || message }
  let slot = ''
  let uploadKey = key
  let clearKey = false
  try {
    slot = await resumeSlot(file, JSON.stringify([owner, info]))
    if (active.has(slot))
      slot = ''
    if (slot) {
      active.add(slot)
      try {
        uploadKey = localStorage.getItem(slot) || key
      }
      catch { /* 禁用本地存储时仍能分片上传 */ }
    }
    if (workspace() !== owner || signal?.aborted)
      return interrupted
    const init = (): Promise<InitResult> => {
      if (slot) {
        try {
          if (localStorage.getItem(slot) !== uploadKey)
            localStorage.setItem(slot, uploadKey)
        }
        catch { /* 上传不依赖本地存储 */ }
      }
      return http.post(base + '/init', { ...info, upload_key: uploadKey }, undefined, undefined, { signal })
    }
    let res = await init()
    if (res?.success && res.data?.expired && workspace() === owner && !signal?.aborted) {
      uploadKey = crypto.randomUUID()
      res = await init()
    }
    if (workspace() !== owner || signal?.aborted)
      return interrupted
    if (res?.statusCode === 404 || (res?.success && res.data?.enabled === false)) {
      clearKey = true
      return fallback()
    }
    const session = res?.data
    if (!res?.success || !session?.enabled || session.expired)
      return { success: false, message: res?.message || interrupted.message }
    let result: Result
    if (session.asset) {
      result = { success: true, data: session.asset }
    }
    else {
      if (session.processing) {
        progress?.(99)
      }
      else {
        const sent = await sendParts(file, session, owner, progress, signal)
        if (signal?.aborted && workspace() === owner) {
          // 只有显式取消且尚未提交合并时才中止远端会话。
          const abort = await http.post(base + '/abort', { session_id: session.session_id })
          clearKey = Boolean(abort?.success)
          return interrupted
        }
        if (!sent || workspace() !== owner || signal?.aborted)
          return interrupted
        if (sent === 'network') {
          const message = tryUseNuxtApp()?.$i18n?.t('assets.storageUnavailable') || '无法连接视频存储服务，请检查网络和当前网址的跨域设置。'
          return { success: false, message }
        }
      }
      onFinalize?.()
      result = await completeMultipart(session, init, owner, interrupted, signal)
    }
    clearKey = Boolean(result?.success && result.data)
    if (clearKey)
      progress?.(100)
    return result
  }
  catch {
    return interrupted
  }
  finally {
    if (slot) {
      active.delete(slot)
      try {
        if (clearKey && localStorage.getItem(slot) === uploadKey)
          localStorage.removeItem(slot)
      }
      catch { /* 本地存储不可用 */ }
    }
  }
}
