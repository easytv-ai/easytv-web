import { describe, expect, it } from 'vitest'
import { studioPageKey } from './studio-page-key'

type Page = Parameters<typeof studioPageKey>[0]
const page = (params = {}, key?: Page['meta']['key']) => ({ params, meta: { key } }) as Page

describe('studio page identity', () => {
  it('shares identity across translations of a page', () => {
    expect(studioPageKey(page(), 'index')).toBe(studioPageKey(page(), 'index'))
  })
  it('keeps pages and route parameters distinct', () => {
    expect(studioPageKey(page(), 'index')).not.toBe(studioPageKey(page(), 'explore'))
    expect(studioPageKey(page({ id: '1' }), 'author-id')).not.toBe(studioPageKey(page({ id: '2' }), 'author-id'))
  })
  it('preserves the player instance when recommendations change the work id', () => {
    expect(studioPageKey(page({ id: '1' }, 'watch-player'), 'watch-id')).toBe('watch-player')
    expect(studioPageKey(page({ id: '2' }, 'watch-player'), 'watch-id')).toBe('watch-player')
  })
  it('preserves custom key functions and explicitly disabled keys', () => {
    expect(studioPageKey(page({ id: '1' }, route => `custom-${route.params.id}`), 'author-id')).toBe('custom-1')
    expect(studioPageKey(page({}, false), 'index')).toBe('')
  })
})
