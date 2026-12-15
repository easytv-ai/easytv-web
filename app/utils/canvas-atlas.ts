type AtlasPoint = { id: string, x: number, y: number }
type AtlasEdge = { source: string, target: string }
type AtlasRelation = 'current' | 'upstream' | 'downstream'

const WIDTH = 280
const HEIGHT = 112
const PAD = 14

function curve(a: AtlasPoint, b: AtlasPoint) {
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  const controls = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)
    ? `${mx} ${a.y} ${mx} ${b.y}`
    : `${a.x} ${my} ${b.x} ${my}`
  return `M${a.x} ${a.y} C${controls} ${b.x} ${b.y}`
}

/** 仅把投影后挤在同一位置的节点轻轻摊开，边缘处整体内移，避免裁切。 */
function spreadCluster(cluster: AtlasPoint[]) {
  const first = cluster[0]
  if (!first || cluster.length < 2)
    return
  const radius = Math.min(24, Math.max(7, cluster.length * 2))
  const cx = Math.min(WIDTH - PAD - radius, Math.max(PAD + radius, first.x))
  const cy = Math.min(HEIGHT - PAD - radius, Math.max(PAD + radius, first.y))
  cluster.forEach((point, index) => {
    const angle = index * 2 * Math.PI / cluster.length
    point.x = Math.round(cx + radius * Math.cos(angle))
    point.y = Math.round(cy + radius * Math.sin(angle))
  })
}

/** 将画布节点中心映射到 280 × 112 的导航图，投影与连线总开销为 O(节点数 + 边数)。 */
export function projectAtlas(points: readonly AtlasPoint[], edges: readonly AtlasEdge[]) {
  const byId = new Map<string, AtlasPoint>()
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const { id, x, y } of points) {
    if (!id || byId.has(id) || !Number.isFinite(x) || !Number.isFinite(y))
      continue
    byId.set(id, { id, x, y })
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  const links: (AtlasEdge & { path: string })[] = []
  if (!byId.size)
    return { points: [], links }

  // 短轴最多多放大一倍，细长的分支可辨认，也不会把轻微偏移拉成大折线。
  const centerX = minX / 2 + maxX / 2
  const centerY = minY / 2 + maxY / 2
  const fitX = (WIDTH / 2 - PAD) / Math.max(maxX / 2 - minX / 2, Number.EPSILON)
  const fitY = (HEIGHT / 2 - PAD) / Math.max(maxY / 2 - minY / 2, Number.EPSILON)
  const scaleX = Math.min(fitX, fitY * 2)
  const scaleY = Math.min(fitY, fitX * 2)
  const clusters = new Map<number, AtlasPoint[]>()
  for (const point of byId.values()) {
    point.x = Math.round(WIDTH / 2 + (point.x - centerX) * scaleX)
    point.y = Math.round(HEIGHT / 2 + (point.y - centerY) * scaleY)
    const key = point.y * WIDTH + point.x
    const cluster = clusters.get(key)
    if (cluster)
      cluster.push(point)
    else
      clusters.set(key, [point])
  }
  for (const cluster of clusters.values())
    spreadCluster(cluster)

  for (const { source, target } of edges) {
    const a = byId.get(source)
    const b = byId.get(target)
    if (!a || !b || a === b)
      continue
    links.push({ source, target, path: curve(a, b) })
  }
  return { points: [...byId.values()], links }
}

/**
 * 同一层合成一条 SVG 路径再设透明度，重叠处不会反复叠色。
 * 悬停只取该点的可见邻边，不重新拼整幅图。
 */
export function atlasPaths(links: ReturnType<typeof projectAtlas>['links'], visible: Set<string>, points: AtlasPoint[]) {
  const base = new Set<string>()
  const muted = new Set<string>()
  const bundle = links.length >= 96 && links.length > points.length * 2
  const byId = new Map(points.map(p => [p.id, p]))
  let count = 0
  const incident = new Map<string, string[]>()
  for (const { source, target, path } of links) {
    const shown = visible.has(source) && visible.has(target)
    const strokes = shown ? base : muted
    const a = byId.get(source)
    const b = byId.get(target)
    // 密集概览中让相邻节点共享中段，保留真实端点。指向节点时始终使用原始曲线。
    if (bundle && a && b && Math.abs(a.x - b.x) >= 32) {
      const offset = Math.sign(b.x - a.x) * 10
      const from = { id: source, x: a.x + offset, y: Math.round(a.y / 20) * 20 }
      const to = { id: target, x: b.x - offset, y: Math.round(b.y / 20) * 20 }
      strokes.add(curve(a, from))
      strokes.add(curve(from, to))
      strokes.add(curve(to, b))
    }
    else {
      strokes.add(path)
    }
    if (!shown)
      continue
    count++
    for (const id of [source, target]) {
      const paths = incident.get(id)
      if (paths)
        paths.push(path)
      else
        incident.set(id, [path])
    }
  }
  return { base: [...base].join(''), muted: [...muted].join(''), count, incident }
}

/** 只标出当前节点直接相连的上下游；双向连接时优先标为上游。 */
export function atlasRelations(links: readonly AtlasEdge[], activeId?: string) {
  const result = new Map<string, AtlasRelation>()
  if (!activeId)
    return result
  result.set(activeId, 'current')
  for (const { source, target } of links) {
    if (source === target)
      continue
    if (target === activeId)
      result.set(source, 'upstream')
    else if (source === activeId && !result.has(target))
      result.set(target, 'downstream')
  }
  return result
}
