/**
 * 协作时保住自己的撤销栈。
 *
 * 撤销栈存的是整张图的快照。队友保存后本地换成新版本，如果栈原样留着，
 * 按一下撤销就会回到「没有队友改动」的旧图，再一保存就把队友覆盖了。
 * 这里把队友这次带来的差异（新增、删除、改了哪些字段）补进栈里每一张旧快照，
 * 于是撤销只退自己的操作，队友的改动在每一步里都还在。
 * 同一个字段两边都改过时，以队友刚保存的为准。
 */

type GraphItem = { id: string, [key: string]: unknown }
export type HistoryGraph = { nodes: GraphItem[], edges: GraphItem[] }

type KeyPatch = { set: Record<string, unknown>, unset: string[] }
type NodePatch = KeyPatch & { data: KeyPatch | null }

export type GraphDelta = {
  addedNodes: GraphItem[]
  removedNodes: string[]
  changedNodes: Record<string, NodePatch>
  addedEdges: GraphItem[]
  removedEdges: string[]
  replacedEdges: Record<string, GraphItem>
}

/** 只是界面状态，不算内容差异 */
const VOLATILE_NODE_KEYS = new Set(['selected', 'dragging', 'resizing'])

function same(a: unknown, b: unknown) {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function keyPatch(before: Record<string, unknown>, after: Record<string, unknown>, skip?: Set<string>): KeyPatch {
  const patch: KeyPatch = { set: {}, unset: [] }
  for (const key of Object.keys(after)) {
    if (skip?.has(key))
      continue
    if (!(key in before) || !same(before[key], after[key]))
      patch.set[key] = after[key]
  }
  for (const key of Object.keys(before)) {
    if (!skip?.has(key) && !(key in after))
      patch.unset.push(key)
  }
  return patch
}

function patchEmpty(patch: KeyPatch) {
  return !Object.keys(patch.set).length && !patch.unset.length
}

function applyKeyPatch(target: Record<string, unknown>, patch: KeyPatch) {
  const next = { ...target, ...patch.set }
  for (const key of patch.unset)
    Reflect.deleteProperty(next, key)
  return next
}

/** 从 before 到 after 变了什么。节点比到字段，data 再往下比一层；连线整条比。 */
export function graphDelta(before: HistoryGraph, after: HistoryGraph): GraphDelta {
  const delta: GraphDelta = {
    addedNodes: [],
    removedNodes: [],
    changedNodes: {},
    addedEdges: [],
    removedEdges: [],
    replacedEdges: {},
  }
  const beforeNodes = new Map(before.nodes.map(node => [node.id, node]))
  const afterNodeIds = new Set(after.nodes.map(node => node.id))
  for (const node of after.nodes) {
    const old = beforeNodes.get(node.id)
    if (!old) {
      delta.addedNodes.push(node)
      continue
    }
    const skip = new Set([...VOLATILE_NODE_KEYS, 'data'])
    const top = keyPatch(old, node, skip)
    let data: KeyPatch | null = null
    if (isRecord(old.data) && isRecord(node.data)) {
      const inner = keyPatch(old.data, node.data)
      data = patchEmpty(inner) ? null : inner
    }
    else if (!same(old.data, node.data)) {
      if ('data' in node)
        top.set.data = node.data
      else
        top.unset.push('data')
    }
    if (!patchEmpty(top) || data)
      delta.changedNodes[node.id] = { ...top, data }
  }
  for (const node of before.nodes) {
    if (!afterNodeIds.has(node.id))
      delta.removedNodes.push(node.id)
  }
  const beforeEdges = new Map(before.edges.map(edge => [edge.id, edge]))
  const afterEdgeIds = new Set(after.edges.map(edge => edge.id))
  for (const edge of after.edges) {
    const old = beforeEdges.get(edge.id)
    if (!old)
      delta.addedEdges.push(edge)
    else if (!same(old, edge))
      delta.replacedEdges[edge.id] = edge
  }
  for (const edge of before.edges) {
    if (!afterEdgeIds.has(edge.id))
      delta.removedEdges.push(edge.id)
  }
  return delta
}

export function graphDeltaEmpty(delta: GraphDelta) {
  return !delta.addedNodes.length
    && !delta.removedNodes.length
    && !Object.keys(delta.changedNodes).length
    && !delta.addedEdges.length
    && !delta.removedEdges.length
    && !Object.keys(delta.replacedEdges).length
}

/** 把一份差异补到另一张图上。图里没有的节点不会凭空改出来；悬空的连线和父子关系会收掉。 */
export function applyGraphDelta(graph: HistoryGraph, delta: GraphDelta): HistoryGraph {
  const removedNodes = new Set(delta.removedNodes)
  let nodes = graph.nodes
    .filter(node => !removedNodes.has(node.id))
    .map((node) => {
      const patch = delta.changedNodes[node.id]
      if (!patch)
        return node
      const next = applyKeyPatch(node, patch) as GraphItem
      if (patch.data && isRecord(next.data))
        next.data = applyKeyPatch(next.data, patch.data)
      return next
    })
  const have = new Set(nodes.map(node => node.id))
  for (const node of delta.addedNodes) {
    if (!have.has(node.id)) {
      nodes.push(node)
      have.add(node.id)
    }
  }
  nodes = nodes.map((node) => {
    const parent = node.parentNode
    if (typeof parent !== 'string' || !parent || have.has(parent))
      return node
    const next = { ...node }
    Reflect.deleteProperty(next, 'parentNode')
    return next
  })
  const removedEdges = new Set(delta.removedEdges)
  const edges = graph.edges
    .filter(edge => !removedEdges.has(edge.id))
    .map(edge => delta.replacedEdges[edge.id] ?? edge)
  const haveEdges = new Set(edges.map(edge => edge.id))
  for (const edge of delta.addedEdges) {
    if (!haveEdges.has(edge.id))
      edges.push(edge)
  }
  return {
    nodes,
    edges: edges.filter(edge => have.has(String(edge.source)) && have.has(String(edge.target))),
  }
}
