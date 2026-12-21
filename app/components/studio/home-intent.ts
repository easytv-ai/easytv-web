import { isCommerceHome } from './home-commerce'

/** 首页 Tab 只换意图：标题、placeholder、哪条辅入口。商业广告才换壳。 */
export type HomeScene = 'film' | 'drama' | 'game' | 'mv' | 'commerce'
export type HomeDoor = 'remake' | 'canvas' | 'edit'

const SCENES: Record<string, HomeScene> = {
  电影美学: 'film',
  短剧: 'drama',
  动画游戏: 'game',
  '音乐 MV': 'mv',
  商业广告: 'commerce',
}

const ALL_DOORS: readonly HomeDoor[] = ['remake', 'canvas', 'edit']

export function homeScene(tag: string): HomeScene {
  if (isCommerceHome(tag) || SCENES[tag] === 'commerce')
    return 'commerce'
  return SCENES[tag] || 'film'
}

export function homeHeadlineKey(tag: string) {
  return `home.hero.scene.${homeScene(tag)}.headline`
}

export function homePlaceholderKey(tag: string) {
  return `home.hero.scene.${homeScene(tag)}.placeholder`
}

export function homeDoors(_tag?: string): readonly HomeDoor[] {
  return ALL_DOORS
}
