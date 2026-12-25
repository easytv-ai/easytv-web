import type { GenerationModel } from '~/types/creative'
import { useConfirm } from '~/composables/useConfirm'
import { getUserId } from '~/utils/auth-user'
import { readWorkspaceTeamId } from '~/utils/workspace'

type Response = { success: boolean, data?: unknown }

let refreshSequence = 0

// 只有服务端明确表示尚未创建任务、未扣款时才允许确认后重试一次。
export async function withModelQuota<T extends Response>(
  body: unknown, send: (limit?: number) => Promise<T>, signal?: AbortSignal,
): Promise<T> {
  const app = typeof tryUseNuxtApp === 'function' ? tryUseNuxtApp() : null
  if (!app || import.meta.server)
    return send()
  const scope = () => getUserId() + ':' + readWorkspaceTeamId()
  const owner = scope()
  const catalog = useState<GenerationModel[]>('generation-models', () => [])
  const input = body as { model?: string, params?: { model?: string } } | undefined
  const model = input?.model || input?.params?.model
  const guarded = catalog.value.some(row => row.free_enabled && row.model === model)
  let result = await send(guarded ? 0 : undefined)
  const quote = result.data as { reason?: string, points?: number, model?: string } | undefined
  const exhausted = result.success === false && quote?.reason === 'model_free_quota_insufficient'
  if (exhausted && Number.isSafeInteger(quote.points) && Number(quote.points) > 0 && owner === scope() && !signal?.aborted) {
    const confirmed = await app.runWithContext(() => useConfirm().confirm({
      message: app.$i18n.t('canvas.media.confirmModelCharge', { model: quote.model, n: quote.points }),
    }))
    if (confirmed && owner === scope() && !signal?.aborted)
      result = await app.runWithContext(() => send(quote.points))
  }
  if ((exhausted || catalog.value.some(row => row.free_enabled && (!model || row.model === model))) && owner === scope()) {
    const seq = ++refreshSequence
    void import('./task').then(async ({ taskApi }) => {
      if (owner !== scope())
        return
      const fresh = await app.runWithContext(() => taskApi.models())
      if (seq === refreshSequence && owner === scope() && fresh.success && Array.isArray(fresh.data))
        catalog.value = fresh.data
    }).catch(() => {})
  }
  return result
}
