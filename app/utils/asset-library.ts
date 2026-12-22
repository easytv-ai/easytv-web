import type { Asset, AssetType, AssetLibraryCategory } from '~/types/creative'
import type { AssetRetention, AssetSort, FileCleanupResult } from '~/api/asset'

export const assetSourceTabs = [
  { source: 'generated', label: 'common.shared.generationHistory' },
  { source: 'library', label: 'assets.library.personal' },
  { source: 'upload', label: 'assets.library.uploads' },
] as const

export const defaultAssetSource = assetSourceTabs[0].source
export type AssetSourceTab = typeof assetSourceTabs[number]['source']

export const assetCategories = [
  { value: 'character', label: 'assets.library.character', icon: 'i-lucide-user-round' },
  { value: 'scene', label: 'assets.library.scene', icon: 'i-lucide-mountain' },
  { value: 'prop', label: 'assets.library.prop', icon: 'i-lucide-box' },
  { value: 'style', label: 'assets.library.style', icon: 'i-lucide-palette' },
  { value: 'video', label: 'assets.library.video', icon: 'i-lucide-film' },
  { value: 'audio', label: 'assets.library.audio', icon: 'i-lucide-audio-lines' },
  { value: 'other', label: 'assets.library.other', icon: 'i-lucide-shapes' },
] as const satisfies readonly { value: AssetLibraryCategory, label: string, icon: string }[]

export function assetTab(source: unknown): AssetSourceTab {
  return assetSourceTabs.find(tab => tab.source === source)?.source ?? defaultAssetSource
}

export type AssetProjectFilter = number | 'trashed'
export function defaultLibraryCategory(type: string): AssetLibraryCategory {
  return type === 'video' || type === 'audio' ? type : 'other'
}

/** 未关联和已归档的来源均按 project_id=0 查询。 */
export function assetFilters(source: AssetSourceTab, type: AssetType | '' | undefined, keyword: string, project?: AssetProjectFilter, sort?: AssetSort, retention?: AssetRetention) {
  return {
    source,
    type: type || undefined,
    keyword: keyword.trim() || undefined,
    project_id: typeof project === 'number' ? project : undefined,
    project_state: typeof project === 'string' ? project : undefined,
    retention: source === 'library' ? undefined : retention,
    sort,
  }
}

export function ownsAsset(item: Pick<Asset, 'user_id' | 'team_id'>, userId: number, teamId: number) {
  return !!userId && item.user_id === userId && (item.team_id ?? 0) === teamId
}

type ProjectProtection = Pick<Asset, 'project_recovering' | 'retention_status' | 'project_state'>
export function assetInProjectTrash(item: ProjectProtection) {
  return !!item.project_recovering || item.retention_status === 'recovering' || item.project_state === 'trashed'
}

type RemovalState = ProjectProtection & Pick<Asset, 'source' | 'purpose' | 'source_removed_at' | 'library_category' | 'in_use'>
export type RemovableAsset = RemovalState & Pick<Asset, 'id' | 'name' | 'user_id' | 'team_id'>

/** 仅授权复核确认时已知即将失去最后一个列表入口的普通文件，引用和独占性由服务端复查。 */
export function canRequestFileCleanup(item: RemovalState, scope: AssetSourceTab) {
  if (item.purpose || assetInProjectTrash(item) || item.in_use || item.retention_status === 'in_use' || item.retention_status === 'expired')
    return false
  const generated = item.source === 'generated' || item.source === 'compose'
  const uploaded = item.source === 'upload' || item.source === 'import'
  if (scope === 'library') {
    const removed = item.source_removed_at ?? 0
    return (generated || uploaded) && !!item.library_category && Number.isSafeInteger(removed) && removed > 0
  }
  return !item.library_category && !item.source_removed_at && item.retention_status !== 'library'
    && (scope === 'generated' ? generated : uploaded)
}

/** 只汇总后端明确确认的状态，入队不表示物理删除已完成。 */
export function fileCleanupSummary(t: (key: string, params?: Record<string, number>) => string) {
  let queued = 0
  let kept = 0
  let paused = false
  function add(data: FileCleanupResult, removed: number[]) {
    const queuedIds = new Set(data.queued_ids ?? [])
    const keptIds = new Set(data.kept_ids ?? [])
    for (const id of removed) {
      if (queuedIds.has(id) && !keptIds.has(id)) queued++
      if (keptIds.has(id) && !queuedIds.has(id)) kept++
    }
    paused ||= data.files_paused === true
  }
  function description(error = '') {
    return [error, queued && t('assets.removal.queued', { n: queued }),
      kept && t('assets.removal.kept', { n: kept }), paused && t('assets.removal.filesPaused')].filter(Boolean).join(' ') || undefined
  }
  return { add, description, paused: () => paused }
}

export function canGroupSubject(items: Pick<Asset, 'type'>[]) {
  return items.length > 0 && items.length <= 6 && items.every(item => item.type === 'image')
}
