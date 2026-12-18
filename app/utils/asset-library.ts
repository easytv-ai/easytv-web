import type { Asset, AssetType, AssetLibraryCategory } from '~/types/creative'
import type { AssetSort } from '~/api/asset'

export const assetSourceTabs = [
  { source: 'library', label: 'assets.library.personal' },
  { source: 'generated', label: 'common.shared.generationHistory' },
  { source: 'upload', label: 'assets.library.uploads' },
  { source: 'favorites', label: 'assets.library.favorites' },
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

/** 不传 project_id 是不限定项目，0 仅查未归属的文件。收藏是当前用户的筛选条件。 */
export function assetFilters(source: AssetSourceTab, type: AssetType | '' | undefined, keyword: string, project?: number, sort?: AssetSort) {
  return {
    source: source === 'favorites' ? undefined : source,
    favorite: source === 'favorites' ? 1 as const : undefined,
    type: type || undefined,
    keyword: keyword.trim() || undefined,
    project_id: project,
    sort,
  }
}

export function ownsAsset(item: Pick<Asset, 'user_id' | 'team_id'>, userId: number, teamId: number) {
  return !!userId && item.user_id === userId && (item.team_id ?? 0) === teamId
}

export function canGroupSubject(items: Pick<Asset, 'type'>[]) {
  return items.length > 0 && items.length <= 6 && items.every(item => item.type === 'image')
}
