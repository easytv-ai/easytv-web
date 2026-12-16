import { expect, it } from 'vitest'
import { candidatePayload, reviewCandidates } from './subject-extraction'

it('keeps existing matches opt-in and uses the reviewed frame order as cover order', () => {
  const [match, candidate] = reviewCandidates([
    { name: 'A', kind: 'character', look: 'hero', matched_id: 5 },
    { name: ' B ', kind: 'scene', look: ' street ', frames: [2, 2, 1, 8] },
  ])
  expect(match!.selected).toBe(false)
  expect(candidate!.selected).toBe(true)
  expect(candidatePayload(candidate!, [{ id: 12, url: 'a' }, { id: 36, url: 'b' }], ' trip ')).toEqual({
    name: 'B', kind: 'scene', look: 'street', folder: 'trip',
    refs: [{ asset_id: 36, url: 'b', label: '' }, { asset_id: 12, url: 'a', label: '' }],
  })
  expect(candidatePayload(match!, [], '').refs).toEqual([])
})
