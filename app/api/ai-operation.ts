import type { ApiResponse } from '~/types/creative'
import { getUserId } from '~/utils/auth-user'
import { readWorkspaceTeamId } from '~/utils/workspace'
import { waitForResult } from '~/utils/task-wait'
import http from './http'
import { withModelQuota } from './model-free'

type Reply = ApiResponse & { operation_id?: string, code?: string, statusCode?: number, transportError?: string }
const active = new Map<string, Promise<Reply>>()

function scope() {
  return getUserId() + ':' + readWorkspaceTeamId()
}

// 本地仅记请求摘要和随机编号。断网或刷新后相同输入可继续查，不保存剧本等原文。
async function resumeKey(input: string) {
  if (!globalThis.crypto?.subtle)
    return ''
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return 'easytv-ai:' + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')
}

async function run(url: string, body: unknown, owner: string, input: string, timeout: number): Promise<Reply> {
  const storageKey = await resumeKey(input)
  const alive = () => owner === scope()
  const changed = { success: false, message: '当前账号或空间已切换' }
  if (!alive())
    return changed
  let previous = ''
  try {
    if (storageKey)
      previous = sessionStorage.getItem(storageKey) || ''
  }
  catch {}
  const key = /^[a-f0-9]{32}$/.test(previous)
    ? previous
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
  const query = (): Promise<Reply> => http.get('/user/ai-operation/' + key)
  try {
    if (storageKey)
      sessionStorage.setItem(storageKey, key)
  }
  catch {}
  let reply: Reply
  if (previous === key) {
    reply = await query()
    if (!alive())
      return changed
    if (reply.code === 'ai_operation_missing')
      reply = await http.submitOperation(url, body, key, timeout)
  }
  else {
    reply = await http.submitOperation(url, body, key, timeout)
  }
  if (!alive())
    return changed
  // 旧 API 直接返回业务结果，新 API 先回任务编号。提交响应丢失时只查询，绝不自动重发。
  if (reply.operation_id === key || uncertain(reply)) {
    let failures = 0
    const result = await waitForResult<Reply>(async () => {
      const next = await query()
      if (uncertain(next) && ++failures < 5)
        return undefined
      if (next.operation_id === key) {
        failures = 0
        return undefined
      }
      return next
    }, alive)
    if (!result)
      return changed
    if (result.code === 'ai_operation_missing' || result.statusCode === 404)
      return uncertain(reply) ? reply : { success: false, message: '未找到任务，请先检查处理记录' }
    reply = result
  }
  if (!uncertain(reply)) {
    try {
      if (storageKey && sessionStorage.getItem(storageKey) === key)
        sessionStorage.removeItem(storageKey)
    }
    catch {}
  }
  return reply
}

function uncertain(reply: Reply) {
  return reply.code === 'ai_operation_unavailable' || !!reply.transportError || reply.statusCode === 408 || (reply.statusCode ?? 0) >= 500
}

export function submitAI<T>(url: string, body?: unknown, timeout = 300_000): Promise<ApiResponse<T>> {
  const owner = scope()
  const input = JSON.stringify([owner, url, body])
  let request = active.get(input)
  if (!request) {
    request = withModelQuota(body, (limit) => {
      const target = limit === undefined ? url : url + (url.includes('?') ? '&' : '?') + 'model_point_limit=' + limit
      return run(target, body, owner, input, timeout)
    }).finally(() => active.delete(input))
    active.set(input, request)
  }
  return request as Promise<ApiResponse<T>>
}
