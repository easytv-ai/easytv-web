import { describe, expect, it } from 'vitest'
import { assetFilters, assetSourceTabs, assetTab, canGroupSubject, ownsAsset } from './asset-library'

describe('asset library', () => {
  it('uses the saved library for default, retired and invalid sources', () => {
    expect(assetTab(undefined)).toBe('library')
    expect(assetFilters('library', '', '').source).toBe('library')
    expect(assetSourceTabs.map(tab => tab.source)).toEqual(['library', 'generated', 'upload', 'favorites'])
    for (const source of ['all', 'old', ['upload'], 'styles'])
      expect(assetTab(source)).toBe('library')
    for (const source of ['generated', 'upload', 'favorites', 'library'])
      expect(assetTab(source)).toBe(source)
  })

  it('keeps favorites independent from file source and distinguishes unassigned projects', () => {
    expect(assetFilters('favorites', 'image', '  cat  ', 0, 'largest')).toEqual({
      favorite: 1, type: 'image', keyword: 'cat', project_id: 0, source: undefined, sort: 'largest',
    })
    expect(assetFilters('upload', '', '   ', 8)).toMatchObject({
      favorite: undefined, type: undefined, source: 'upload', keyword: undefined, project_id: 8,
    })
    expect(assetFilters('library', '', '').project_id).toBeUndefined()
    expect(assetFilters('generated', '', '').source).toBe('generated')
  })

  it('shows edit actions only for the owner in the current workspace', () => {
    expect(ownsAsset({ user_id: 12 }, 12, 0)).toBe(true)
    expect(ownsAsset({ user_id: 0 }, 0, 0)).toBe(false)
    const shared = { user_id: 12, team_id: 3 }
    expect(ownsAsset(shared, 12, 3)).toBe(true)
    expect(ownsAsset(shared, 13, 3)).toBe(false)
    expect(ownsAsset(shared, 12, 0)).toBe(false)
    expect(ownsAsset(shared, 12, 4)).toBe(false)
  })

  it('permits only one to six image references per subject', () => {
    const photo = { type: 'image' as const }
    expect(canGroupSubject([])).toBe(false)
    expect(canGroupSubject([photo])).toBe(true)
    expect(canGroupSubject([photo, { type: 'video' }])).toBe(false)
    expect(canGroupSubject(Array(6).fill(photo))).toBe(true)
    expect(canGroupSubject(Array(7).fill(photo))).toBe(false)
  })
})
