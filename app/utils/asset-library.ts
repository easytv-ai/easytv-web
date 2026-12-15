import type { Asset, AssetType } from '~/types/creative'
import type { AssetSort } from '~/api/asset'

export type AssetSourceTab = 'all' | 'upload' | 'generated' | 'favorites'

export function assetTab(source: unknown): AssetSourceTab {
  return source === 'upload' || source === 'generated' || source === 'favorites' ? source : 'all'
}

/** 不传 project_id 是不限定项目，0 仅查未归属的文件。收藏是当前用户的筛选条件。 */
export function assetFilters(source: AssetSourceTab, type: AssetType | '' | undefined, keyword: string, project?: number, sort?: AssetSort) {
  return {
    source: source === 'upload' || source === 'generated' ? source : undefined,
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
