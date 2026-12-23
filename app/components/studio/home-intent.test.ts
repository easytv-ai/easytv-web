import { expect, it } from 'vitest'
import { homeIntent } from './home-intent'

it('首页创作区使用统一文案和创作入口', () => {
  expect(homeIntent.headline).toBe('home.hero.headline')
  expect(homeIntent.placeholder).toBe('home.hero.scene.film.placeholder')
  expect(homeIntent.doors).toEqual(['remake', 'viralImage', 'canvas', 'edit'])
})
