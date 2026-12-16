import type { Subject } from '~/types/creative'
import type { CanvasNodeData } from '~/utils/canvas-node-kinds'

export type SubjectUse = {
  id: number
  name: string
  version: number
  lookName?: string
}

export function subjectUse(row: Subject, lookName?: string): SubjectUse {
  return {
    id: row.id,
    name: row.name,
    version: row.version || 1,
    lookName: lookName || undefined,
  }
}

/** 只在图片、视频节点写入本轮引用；没有新引用时保留节点已有的设置。 */
export function subjectPatch(kind: string, subjects?: SubjectUse[]): Pick<CanvasNodeData, 'subjectIds' | 'subjectVersions' | 'subjectLooks'> {
  if ((kind !== 'image' && kind !== 'video') || !subjects?.length)
    return {}
  const selected = subjects.slice(0, 4)
  return {
    subjectIds: selected.map(item => item.id),
    subjectVersions: Object.fromEntries(selected.map(item => [item.id, item.version])),
    subjectLooks: Object.fromEntries(selected.filter(item => item.lookName).map(item => [item.id, item.lookName!])),
  }
}

export function subjectRefs(row: Subject, lookName?: string) {
  const refs = lookName ? row.looks?.find(item => item.name === lookName)?.refs : undefined
  const images = (refs?.length ? refs : row.refs || []).filter(ref => ref.url).slice(0, 2)
  if (!images.length && row.cover_asset_id && row.cover_url)
    return [{ asset_id: row.cover_asset_id, url: row.cover_url, label: row.name }]
  return images
}

type CanvasEntry = {
  id: number
  version: number
  kind: 'image' | 'video'
  canvasId: number
  lookName?: string
  time: number
}

const entryPrefix = 'easytv-subject-entry:'

/** 与首页草稿一样支持新窗口。地址只带一次性凭证，刷新或分享画布链接不会重复插入。 */
export function subjectCanvasQuery(row: Subject, kind: CanvasEntry['kind'], canvasId = 0, lookName?: string) {
  const entry = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`
  const data: CanvasEntry = { id: row.id, version: row.version || 1, kind, canvasId, lookName, time: Date.now() }
  localStorage.setItem(entryPrefix + entry, JSON.stringify(data))
  return { from: 'subject', entry, ...(canvasId ? { id: String(canvasId) } : {}) }
}

export function takeSubjectEntry(entry: string, canvasId: number): CanvasEntry | null {
  try {
    const key = entryPrefix + entry
    const raw = localStorage.getItem(key)
    if (!raw)
      return null
    localStorage.removeItem(key)
    const data = JSON.parse(raw) as CanvasEntry
    if (data.canvasId !== canvasId || !Number.isSafeInteger(data.id) || data.id <= 0
      || !Number.isSafeInteger(data.version) || data.version <= 0 || !Number.isFinite(data.time)
      || Date.now() - data.time > 5 * 60_000 || !['image', 'video'].includes(data.kind))
      return null
    return data
  }
  catch {
    return null
  }
}
