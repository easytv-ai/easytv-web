import { describe, expect, it } from 'vitest'
import { homeDoors, homeHeadlineKey, homePlaceholderKey, homeScene } from './home-intent'

describe('首页按分类换意图', () => {
  it('只有商业广告是商家壳，其它走创作者骨架', () => {
    expect(homeScene('商业广告')).toBe('commerce')
    expect(homeHeadlineKey('商业广告')).toBe('home.hero.scene.commerce.headline')
    expect(homeDoors('电影美学')).toEqual(['remake', 'canvas', 'edit'])
    expect(homeDoors('短剧')).toEqual(['remake', 'canvas', 'edit'])
    expect(homeDoors('动画游戏')).toEqual(['remake', 'canvas', 'edit'])
    expect(homeDoors('音乐 MV')).toEqual(['remake', 'canvas', 'edit'])
    expect(homeDoors('商业广告')).toEqual(['remake', 'canvas', 'edit'])
    expect(homeScene('未知分类')).toBe('film')
  })

  it('标题和输入提示跟分类走', () => {
    expect(homePlaceholderKey('短剧')).toBe('home.hero.scene.drama.placeholder')
    expect(homeHeadlineKey('音乐 MV')).toBe('home.hero.scene.mv.headline')
    expect(homeHeadlineKey('')).toBe('home.hero.scene.film.headline')
  })
})
