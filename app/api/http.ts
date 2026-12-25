import { withModelQuota } from './model-free'
import { resolveAcceptLanguageHeader } from '~/utils/acceptLanguage'
import { authUserHeaders } from '~/utils/auth-user'
import { getHttpStatusMessage, normalizeFetchErrorBody } from '~/utils/http-status-message'
import { handleTeamForbidden } from '~/utils/workspace'
import {
  isSessionExpiredResponse,
  wrapIfUnauthorized,
} from '~/utils/auth-session-expired'

const REQUEST_TIMEOUT = 120000
const UPLOAD_TIMEOUT = 600_000
type UploadProgress = (percent: number) => void

function normalizeOrigin(raw: string): string {
  const s = String(raw ?? '').trim().replace(/\/$/, '')
  if (!s)
    return ''
  if (/^https?:\/\//i.test(s))
    return s
  return `http://${s}`
}

function resolveUrl(url: string): string {
  if (/^https?:\/\//i.test(url))
    return url
  const base = normalizeOrigin(useRuntimeConfig().public.apiBaseUrl)
  return `${base}${url.startsWith('/') ? url : `/${url}`}`
}

function withLanguageHeaders(headers?: Record<string, string>): Record<string, string> {
  return authUserHeaders({
    'Accept-Language': resolveAcceptLanguageHeader(),
    ...headers,
  })
}

// $fetch 不提供上传字节进度。仅需要进度的表单改用 XHR，响应仍走下方的统一处理。
function uploadForm(
  url: string,
  form: FormData,
  headers: Record<string, string>,
  timeout: number,
  onProgress: UploadProgress,
) {
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    xhr.timeout = timeout
    xhr.responseType = 'json'
    for (const [key, value] of Object.entries(headers))
      xhr.setRequestHeader(key, value)
    xhr.upload.onprogress = ({ lengthComputable, loaded, total }) => {
      if (lengthComputable && total > 0)
        onProgress(Math.min(99, Math.floor(loaded / total * 100)))
    }
    // 请求体发完后，服务器还要保存文件并写入资产记录。
    xhr.upload.onload = () => onProgress(100)
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response)
        resolve(xhr.response)
      else
        reject({ status: xhr.status, data: xhr.response })
    }
    xhr.onerror = xhr.onabort = () => reject(new Error('Network error'))
    xhr.ontimeout = () => reject(new DOMException('Upload timeout', 'TimeoutError'))
    xhr.send(form)
  })
}

async function fetch(
  url: string,
  options: Record<string, unknown> & { timeout?: number, onUploadProgress?: UploadProgress },
  headers?: Record<string, string>,
): Promise<any> {
  // await 之后会丢掉 Nuxt 上下文，先记下，清登录态和打开登录框才能改到当前页面。
  const nuxtApp = tryUseNuxtApp()
  const finish = async <T>(data: T): Promise<T> => {
    const apply = () => wrapIfUnauthorized(data as Record<string, unknown>) as T
    return nuxtApp ? await nuxtApp.runWithContext(apply) : apply()
  }
  try {
    const { onUploadProgress, timeout = REQUEST_TIMEOUT, ...request } = options
    const target = resolveUrl(url)
    const requestHeaders = withLanguageHeaders(headers)
    const data = onUploadProgress && typeof XMLHttpRequest !== 'undefined' && request.body instanceof FormData
      ? await uploadForm(target, request.body, requestHeaders, timeout, onUploadProgress)
      : await $fetch<any>(target, { ...request, headers: requestHeaders, timeout })
    if (data && data.success === false)
      handleTeamForbidden(data)
    return finish(data)
  }
  catch (error: unknown) {
    const err = error as { statusCode?: number, status?: number, data?: any, message?: string }
    const body = err?.data && typeof err.data === 'object'
      ? err.data as Record<string, unknown>
      : null
    const normalized = normalizeFetchErrorBody(error, body)
    if (!normalized.statusCode) {
      const cause = (error as { cause?: Error })?.cause
      const timedOut = cause?.name === 'TimeoutError' || (error as Error)?.name === 'TimeoutError'
        || /timeout|timed out/i.test(cause?.message || err?.message?.replace(/^\[\w+\]\s+"[^"]+":?/, '') || '')
      if (timedOut) {
        normalized.transportError = 'timeout'
        normalized.message = getHttpStatusMessage(408)
      }
      else if (!body && normalized.message === getHttpStatusMessage()) {
        normalized.transportError = 'network'
      }
    }
    if (isSessionExpiredResponse(normalized))
      return finish(normalized)
    return normalized
  }
}

export default new class Http {
  get(url: string, params?: Record<string, unknown>, headers?: Record<string, string>) {
    return fetch(url, { method: 'GET', params }, headers)
  }

  post(url: string, data?: unknown, headers?: Record<string, string>, params?: Record<string, unknown>, options?: { timeout?: number, signal?: AbortSignal }) {
    const send = (limit?: number) => fetch(url, {
      method: 'POST', body: data, params: limit === undefined ? params : { ...params, model_point_limit: limit }, ...options,
    }, headers)
    if (/^\/user\/(task(?:\/\d+\/(?:retry|cancel))?|media\/jobs|ai-chat|canvas\/\d+\/(?:assist|agent(?:\/\d+\/retry)?))$/.test(url))
      return withModelQuota(data, send, options?.signal)
    return send()
  }

  submitOperation(url: string, body: unknown, operationId: string, timeout: number) {
    return fetch(url, { method: 'POST', body, params: { operation_id: operationId }, timeout })
  }

  upload(url: string, body: FormData, onUploadProgress?: UploadProgress, headers?: Record<string, string>) {
    return fetch(url, { method: 'POST', body, timeout: UPLOAD_TIMEOUT, onUploadProgress }, headers)
  }

  put(url: string, data?: unknown, headers?: Record<string, string>) {
    return fetch(url, { method: 'PUT', body: data }, headers)
  }

  delete(url: string, data?: unknown, headers?: Record<string, string>) {
    return fetch(url, { method: 'DELETE', body: data }, headers)
  }
}()
