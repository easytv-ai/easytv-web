import { afterEach, expect, it, vi } from 'vitest'
import { useStudioNav } from './useStudioNav'

afterEach(() => vi.unstubAllGlobals())

it('keeps all five asset tabs in order with separate destinations for subjects and styles', () => {
  vi.stubGlobal('useLocalePath', () => (path: string) => path)
  const { libraryTabs, resourceLinks } = useStudioNav()
  expect(libraryTabs.map(tab => [tab.to, 'source' in tab ? tab.source : undefined])).toEqual([
    ['/assets', 'generated'],
    ['/assets', 'library'],
    ['/assets', 'upload'],
    ['/subjects', undefined],
    ['/assets', 'styles'],
  ])
  expect(resourceLinks.find(item => item.to === '/assets')?.match).toContain('/subjects')
})
