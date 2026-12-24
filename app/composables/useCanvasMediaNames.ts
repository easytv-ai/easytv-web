import { computed, onBeforeUnmount, onMounted, provide, shallowReactive, watch, type InjectionKey, type Ref } from 'vue'
import assetApi from '~/api/asset'
import { assetBaseName, clipMediaName, mediaKinds, nodeMediaBase, suggestedMediaName, type NamedMedia } from '~/utils/canvas-media-name'
import { isContentNode, type CanvasFlowNode } from '~/utils/canvas-group'
import type { CanvasNodeData } from '~/utils/canvas-node-kinds'
import { timelineMedia } from '~/utils/canvas-timeline'

export const MEDIA_NAMES: InjectionKey<ReturnType<typeof useCanvasMediaNames>> = Symbol('canvas-media-names')

/** 名称是显示层数据，刷新资产库不写画布历史，也不改变剪入的 URL。 */
export function useCanvasMediaNames(nodes: Ref<CanvasFlowNode[]>, canvas: () => number, team: () => number, writable: () => boolean) {
  const { t } = useI18n()
  const { user } = useAuth()
  const cache = shallowReactive(new Map<number, NamedMedia>())
  const byNode = computed(() => new Map(nodes.value.filter(isContentNode).filter(n => mediaKinds.has(n.data.kind)).map(n => [n.id, n.data])))
  const index = computed(() => {
    const unique = new Map<number, string>()
    const used = new Set<number>()
    for (const [id, data] of byNode.value) {
      if (data.assetId) unique.set(data.assetId, unique.has(data.assetId) ? '' : id)
    }
    for (const node of nodes.value) {
      if (!isContentNode(node) || node.data.kind !== 'timeline') continue
      for (const { asset } of timelineMedia(node.data.editClips || [], node.data.editLayers || []))
        if (asset.id) used.add(asset.id)
    }
    return { unique, used, ids: [...new Set([...unique.keys(), ...used])] }
  })
  let epoch = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const fetched = new Set<number>()
  async function load(refresh = false) {
    const token = ++epoch
    const ids = index.value.ids.filter(id => id > 0 && (refresh || !fetched.has(id)))
    for (let i = 0; i < ids.length; i += 200) {
      const batch = ids.slice(i, i + 200)
      const r = await assetApi.names(batch).catch(() => null)
      if (token !== epoch || !r?.success || !Array.isArray(r.data)) return
      for (const id of batch) {
        fetched.add(id)
        cache.delete(id)
      }
      for (const item of r.data) cache.set(item.id, item)
    }
  }
  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(() => void load(), 120)
  }
  function refresh() {
    if (document.visibilityState === 'visible') void load(true)
  }
  watch([canvas, team, () => user.value?.id], () => {
    epoch++
    cache.clear()
    fetched.clear()
    schedule()
  })
  watch(() => index.value.ids.join(','), schedule)
  onMounted(() => {
    schedule()
    document.addEventListener('visibilitychange', refresh)
  })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    epoch++
    document.removeEventListener('visibilitychange', refresh)
  })

  function base(id: string, data: CanvasNodeData) {
    const info = cache.get(data.assetId || 0)
    if (info?.node_canvas_id === canvas() && info.node_key && info.node_base && !info.name_manual) {
      const origin = byNode.value.get(info.node_key)
      if (origin) return (info.node_key !== id && origin.title?.trim()) || info.node_base
    }
    return nodeMediaBase(id, data, info, t)
  }
  function name(id: string, data: CanvasNodeData) {
    return data.title?.trim() || base(id, data) || data.tag || data.label
  }
  function clip(source: { name: string, assetId?: number, sourceNodeId?: string }) {
    const id = source.assetId || 0
    return clipMediaName(source, cache.get(id), canvas(), byNode.value, index.value.unique.get(id))
  }
  function assetName(asset: NamedMedia) {
    const origin = asset.node_canvas_id === canvas() && asset.node_key && byNode.value.get(asset.node_key)
    const id = index.value.unique.get(asset.id)
    const alias = id && byNode.value.get(id)?.title?.trim()
    return (!asset.name_manual && ((origin && (origin.title?.trim() || asset.node_base)) || alias)) || assetBaseName(asset)
  }
  function aliasIDs(query: string) {
    const matches = new Set<number>()
    for (const [id, data] of byNode.value) {
      if (data.assetId && name(id, data).toLowerCase().includes(query.toLowerCase())) matches.add(data.assetId)
      if (matches.size === 200) break
    }
    return [...matches].join(',')
  }
  function suggest(data: CanvasNodeData, parents: CanvasFlowNode[], prompt: string) {
    const parent = parents.find(n => isContentNode(n) && mediaKinds.has(n.data.kind))
    const upstream = isContentNode(parent) ? name(parent.id, parent.data) : ''
    return suggestedMediaName(data, upstream, prompt, !team())
  }
  function canSync(id?: number) {
    const a = cache.get(id || 0)
    return writable() && a && a.user_id === user.value?.id && (a.source === 'upload' || a.source === 'import')
  }
  async function sync(id: number, title: string) {
    const asset = cache.get(id)
    if (!asset || !canSync(id)) return false
    const token = epoch
    const res = await assetApi.rename(id, title).catch(() => null)
    if (token !== epoch || !res?.success) return false
    cache.set(id, { ...asset, original_name: asset.original_name || asset.name, name: title, name_manual: true })
    return true
  }
  const names = { base, name, cache, index, clip, assetName, aliasIDs, suggest, canSync, sync, byNode }
  provide(MEDIA_NAMES, names)
  return names
}
