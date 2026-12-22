import type { Asset, AssetType, AssetLibraryCategory } from '~/types/creative'
import type { AssetRetention, AssetSort } from '~/api/asset'

export const assetSourceTabs = [
  { source: 'generated', label: 'common.shared.generationHistory' },
  { source: 'library', label: 'assets.library.personal' },
  { source: 'upload', label: 'assets.library.uploads' },
] as const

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
  return assetSourceTabs.find(tab => tab.source === source)?.source ?? 'library'
}

export type AssetProjectFilter = number | 'trashed' | 'deleted'
export function defaultLibraryCategory(type: string): AssetLibraryCategory {
  return type === 'video' || type === 'audio' ? type : 'other'
}

/** 已删除项目和从未关联项目必须区分，两者的当前 project_id 都可能为 0。 */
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

export function canGroupSubject(items: Pick<Asset, 'type'>[]) {
  return items.length > 0 && items.length <= 6 && items.every(item => item.type === 'image')
}
