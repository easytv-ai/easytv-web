import { describe, expect, it } from 'vitest'
import { atlasPaths, atlasRelations, projectAtlas } from './canvas-atlas'

describe('atlasPaths', () => {
  it('重叠线只占一层，保留全部路径和每个节点的双向高亮', () => {
    const links = Array.from({ length: 593 }, () => ({ source: 'a', target: 'b', path: 'M0 0L1 1' }))
    const paths = atlasPaths(links, new Set(['a', 'b']), [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 1, y: 1 }])
    expect(paths.base).toBe('M0 0L1 1')
    expect(paths.count).toBe(593)
    expect(paths.muted).toBe('')
    expect(paths.incident.get('a')).toHaveLength(593)
    expect(paths.incident.get('b')).toHaveLength(593)
  })

  it('筛掉的邻边只进淡色底图，悬停时不重新点亮', () => {
    const paths = atlasPaths([
      { source: 'a', target: 'b', path: 'M0 0L1 1' },
      { source: 'c', target: 'b', path: 'M2 2L1 1' },
    ], new Set(['a', 'b']), [])
    expect(paths.base).toBe('M0 0L1 1')
    expect(paths.muted).toBe('M2 2L1 1')
    expect(paths.incident.get('b')).toEqual(['M0 0L1 1'])
    expect(paths.incident.has('c')).toBe(false)
  })

  it('密集列共享中段，高亮仍沿每条原始连线', () => {
    const points = Array.from({ length: 20 }, (_, i) => ({ id: String(i), x: i < 10 ? 20 : 120, y: 20 + i % 10 }))
    const links = Array.from({ length: 100 }, (_, i) => ({ source: String(Math.floor(i / 10)), target: String(10 + i % 10), path: 'original-' + i }))
    const paths = atlasPaths(links, new Set(points.map(p => p.id)), points)
    expect(paths.count).toBe(100)
    expect(paths.base.match(/M/g)).toHaveLength(21)
    expect(paths.incident.get('9')).toEqual(links.slice(90).map(link => link.path))
  })
})

describe('projectAtlas', () => {
  it('无节点时没有连线，孤立节点始终居中', () => {
    const edges = [{ source: 'a', target: 'b' }]
    expect(projectAtlas([], edges)).toEqual({ points: [], links: [] })
    expect(projectAtlas([{ id: 'a', x: -12, y: 876 }], edges)).toEqual({
      points: [{ id: 'a', x: 140, y: 56 }],
      links: [],
    })
  })

  it('水平、垂直布局居中并保留方向，曲线接到投影后的中心', () => {
    const nodes = [{ id: 'a', x: 0.5, y: -20 }, { id: 'b', x: -0.5, y: -20 }]
    const edges = [{ source: 'a', target: 'b' }]
    const row = projectAtlas(nodes, edges)
    expect(row.points).toEqual([{ id: 'a', x: 266, y: 56 }, { id: 'b', x: 14, y: 56 }])
    expect(row.links[0]?.path).toBe('M266 56 C140 56 140 56 14 56')
    const column = projectAtlas(nodes.map(({ id, x, y }) => ({ id, x: y, y: x })), edges)
    expect(column.points).toEqual([{ id: 'a', x: 140, y: 98 }, { id: 'b', x: 140, y: 14 }])
    expect(column.links[0]?.path).toBe('M140 98 C140 56 140 56 140 14')
  })

  it('横向较长的网络保留相对高度，轻微放大短轴', () => {
    const { points } = projectAtlas([
      { id: 'a', x: -126, y: -5 },
      { id: 'b', x: 0, y: 0 },
      { id: 'c', x: 126, y: 5 },
    ], [])
    expect(points).toEqual([
      { id: 'a', x: 14, y: 46 },
      { id: 'b', x: 140, y: 56 },
      { id: 'c', x: 266, y: 66 },
    ])
  })

  it('重叠节点在边缘也可以分开，连线跟随散开的点且不改原节点', () => {
    const nodes = ['a', 'b', 'c', 'd'].map(id => Object.freeze({ id, x: 0, y: 0 }))
    const { points, links } = projectAtlas([...nodes, { id: 'e', x: 300, y: 100 }], [{ source: 'a', target: 'b' }])
    expect(new Set(points.map(p => [p.x, p.y].join(','))).size).toBe(5)
    for (const point of points) {
      expect(point.x).toBeGreaterThanOrEqual(14)
      expect(point.x).toBeLessThanOrEqual(266)
      expect(point.y).toBeGreaterThanOrEqual(14)
      expect(point.y).toBeLessThanOrEqual(98)
    }
    expect(links[0]?.path.startsWith(`M${points[0]?.x} ${points[0]?.y} C`)).toBe(true)
    expect(links[0]?.path.endsWith(` ${points[1]?.x} ${points[1]?.y}`)).toBe(true)
  })

  it('忽略无效坐标、重复 ID、自连和缺端点的边', () => {
    const result = projectAtlas([
      { id: 'a', x: 0, y: 0 },
      { id: 'a', x: 10, y: 0 },
      { id: 'b', x: Infinity, y: 4 },
      { id: 'c', x: 0, y: NaN },
    ], [
      { source: 'a', target: 'a' },
      { source: 'b', target: 'a' },
      { source: 'a', target: 'missing' },
    ])
    expect(result).toEqual({ points: [{ id: 'a', x: 140, y: 56 }], links: [] })
  })
})

describe('atlasRelations', () => {
  it('没有选择时为空，无连线时仍高亮自己', () => {
    expect(atlasRelations([]).size).toBe(0)
    expect(atlasRelations([], 'solo')).toEqual(new Map([['solo', 'current']]))
  })

  it('只包含直接相邻节点，双向连接不受遍历顺序影响', () => {
    const links = [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
      { source: 'b', target: 'a' },
      { source: 'c', target: 'd' },
      { source: 'b', target: 'b' },
    ]
    const expected = new Map([['b', 'current'], ['a', 'upstream'], ['c', 'downstream']])
    expect(atlasRelations(links, 'b')).toEqual(expected)
    expect(atlasRelations(links.reverse(), 'b')).toEqual(expected)
  })
})
