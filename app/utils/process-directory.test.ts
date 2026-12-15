import { expect, it } from 'vitest'
import { processDirectory, type ProcessNode } from './process-directory'

const nodes: ProcessNode[] = [
  { id: 'outer', kind: 'group', label: 'Kitchen' },
  { id: 'inner', parent_id: 'outer', kind: 'group' },
  { id: 'a', parent_id: 'inner', kind: 'image', prompt: 'Coffee', x: 900 },
  { id: 'b', parent_id: 'outer', kind: 'video' },
  { id: 'c', parent_id: 'missing', kind: 'audio' },
].map(node => ({ x: 0, y: 0, label: '', content: '', prompt: '', model: '', ref_url: '', ...node }))

it('keeps matching ancestors and the original coordinates when filtering a nested group', () => {
  const rows = processDirectory(nodes, 'image', 'COFFEE', new Set())
  expect(rows.map(r => [r.node.id, r.depth])).toEqual([['outer', 0], ['inner', 1], ['a', 2]])
  expect(rows[2]?.node.x).toBe(900)
  expect(processDirectory(nodes, 'video', 'kitchen', new Set()).map(r => r.node.id)).toEqual(['outer', 'b'])
})

it('hides descendants of folded groups and keeps orphan nodes accessible', () => {
  expect(processDirectory(nodes, '', '', new Set(['outer'])).map(r => r.node.id)).toEqual(['outer', 'c'])
})
