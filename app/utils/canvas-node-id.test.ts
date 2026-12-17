import { expect, it } from 'vitest'
import { canvasNodeId, canvasNodeNumber } from './canvas-node-id'

it('删除再进入时可继续显示视频1，但不复用历史任务的节点 ID', () => {
  const old = canvasNodeId('video', 1)
  const current = canvasNodeId('video', 1)
  expect(current).not.toBe(old)
  expect(current).not.toBe('video-1')
  for (const id of [old, current, 'video-1'])
    expect(canvasNodeNumber(id)).toEqual({ kind: 'video', index: 1 })
})

it('读取旧分组和新节点的序号，ID 在协作和批注的长度限制内', () => {
  const id = canvasNodeId('storyboard', 1234)
  expect(id.length).toBeLessThanOrEqual(40)
  expect(canvasNodeNumber(id)).toEqual({ kind: 'storyboard', index: 1234 })
  expect(canvasNodeNumber('group-16')).toEqual({ kind: 'group', index: 16 })
  expect(canvasNodeNumber('video-1-copy')).toBeNull()
})
