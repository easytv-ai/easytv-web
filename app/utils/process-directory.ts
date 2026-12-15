import type { WorkProcess } from '~/types/creative'

export type ProcessNode = WorkProcess['nodes'][number]
type DirectoryNode = Pick<ProcessNode, 'id' | 'kind' | 'label' | 'parent_id' | 'prompt' | 'content'>

/** 侧栏使用分组关系，Vue Flow 继续使用接口返回的绝对坐标。 */
export function processDirectory<T extends DirectoryNode>(
  nodes: T[],
  filter: string,
  query: string,
  folded: Set<string>,
  match?: (node: T, keyword: string) => boolean,
) {
  const groups = new Map(nodes.filter(n => n.kind === 'group').map(n => [n.id, n]))
  const children = new Map<string, T[]>()
  const keyword = query.trim().toLowerCase()
  const hits = new Set<string>()
  const matches = (n: T) => match ? match(n, keyword) : [n.label, n.prompt, n.kind === 'text' ? n.content : ''].some(s => s?.toLowerCase().includes(keyword))
  for (const node of nodes) {
    const parent = node.parent_id || ''
    const siblings = children.get(parent) || []
    siblings.push(node)
    children.set(parent, siblings)
    if ((!keyword && !filter) || (filter && node.kind !== filter))
      continue
    const path = [node]
    const seen = new Set([node.id])
    let group = groups.get(parent)
    while (group && !seen.has(group.id)) {
      path.push(group)
      seen.add(group.id)
      group = groups.get(group.parent_id || '')
    }
    if (!keyword || path.some(matches))
      path.forEach(n => hits.add(n.id))
  }
  const rows: { node: T, depth: number }[] = []
  const visited = new Set<string>()
  function visit(node: T, depth: number) {
    if (visited.has(node.id))
      return
    visited.add(node.id)
    if ((keyword || filter) && !hits.has(node.id))
      return
    rows.push({ node, depth })
    if (node.kind === 'group' && !folded.has(node.id))
      children.get(node.id)?.forEach(child => visit(child, depth + 1))
  }
  for (const node of nodes) {
    if (!groups.has(node.parent_id || ''))
      visit(node, 0)
  }
  return rows
}
