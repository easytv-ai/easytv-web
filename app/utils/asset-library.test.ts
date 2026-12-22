import { describe, expect, it } from 'vitest'
import { assetFilters, assetSourceTabs, assetTab, canGroupSubject, ownsAsset } from './asset-library'

describe('asset library', () => {
  it('opens the first tab, generation history, by default and honors explicit sources', () => {
    expect(assetTab(undefined)).toBe(assetSourceTabs[0].source)
    expect(assetFilters('library', '', '').source).toBe('library')
    expect(assetSourceTabs.map(tab => tab.source)).toEqual(['generated', 'library', 'upload'])
    for (const source of ['all', 'favorites', 'old', ['upload'], 'styles'])
      expect(assetTab(source)).toBe('generated')
    for (const source of ['generated', 'upload', 'library'])
      expect(assetTab(source)).toBe(source)
  })

  it('keeps the selected source and distinguishes unassigned projects', () => {
    expect(assetFilters('generated', 'image', '  cat  ', 0, 'largest')).toEqual({
      type: 'image', keyword: 'cat', project_id: 0, source: 'generated', sort: 'largest',
    })
    expect(assetFilters('upload', '', '   ', 8)).toMatchObject({
      type: undefined, source: 'upload', keyword: undefined, project_id: 8,
    })
    expect(assetFilters('library', '', '').project_id).toBeUndefined()
    expect(assetFilters('generated', '', '').source).toBe('generated')
  })

  it('combines archived and unassigned sources while keeping trash and retention separate', () => {
    expect(assetFilters('generated', '', '', 0, 'newest', 'expiring')).toMatchObject({
      project_id: 0, project_state: undefined, retention: 'expiring',
    })
    expect(assetFilters('upload', '', '', 'trashed').project_state).toBe('trashed')
    expect(assetFilters('library', '', '', 0, undefined, 'expired')).toMatchObject({
      project_id: 0, project_state: undefined, retention: undefined,
    })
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
