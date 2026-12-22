import { onScopeDispose, provide } from 'vue'
import assetApi from '~/api/asset'
import { canvasAssetSessionKey, firstCanvasSave } from './useCanvasAssetSource'
import { useStudioRemovalScope } from './useStudioRemovalScope'

/** 服务端暂存十分钟。只续租仍在当前草稿、尚未保存的引用，移除节点后自然到期。 */
export function useCanvasAssetSession(options: {
  id: () => number
  valid: () => boolean
  save: () => Promise<void>
  references: () => number[]
  warn: () => void
}) {
  const capture = useStudioRemovalScope(() => true)
  const pending = new Set<number>()
  let timer: ReturnType<typeof setInterval> | undefined
  let revision = 0
  let scope: ReturnType<typeof capture> | undefined
  const valid = () => {
    if (!options.valid()) return false
    if (!scope) {
      const next = capture()
      if (!next.valid()) return false
      scope = next
    }
    return scope.valid()
  }
  let ensure = firstCanvasSave(options.id, options.save, valid)

  function reset() {
    revision++
    pending.clear()
    clearInterval(timer)
    timer = undefined
    scope = undefined
    ensure = firstCanvasSave(options.id, options.save, valid)
  }
  onScopeDispose(() => {
    revision++
    clearInterval(timer)
  })

  function saved(ids: number[]) {
    for (const id of ids) pending.delete(id)
    if (!pending.size) {
      clearInterval(timer)
      timer = undefined
    }
  }
  function imported(ids: number[]) {
    if (!valid() || !ids.length) return
    for (const id of ids) pending.add(id)
    timer ??= setInterval(() => {
      if (!valid()) return
      const used = new Set(options.references())
      saved([...pending].filter(id => !used.has(id)))
      if (pending.size) void hold([...pending], true)
    }, 5 * 60_000)
  }
  async function hold(ids: number[], renew = false) {
    if (!ids.length) return true
    const start = revision
    const canvas = await ensure()
    if (!canvas || !valid() || revision !== start) return false
    const unique = [...new Set(ids)]
    for (let i = 0; i < unique.length; i += 200) {
      const res = await assetApi.hold(unique.slice(i, i + 200), canvas).catch(() => null)
      if (!valid() || options.id() !== canvas || revision !== start) return false
      if (!res?.success || !Array.isArray(res.data?.missing) || res.data.missing.length) {
        options.warn()
        return false
      }
    }
    if (!renew) imported(unique)
    return true
  }
  const session = {
    ensure: () => ensure(),
    current: (id: number) => valid() && id === options.id(),
    hold,
    imported,
  }
  provide(canvasAssetSessionKey, session)
  return { ...session, saved, reset }
}
