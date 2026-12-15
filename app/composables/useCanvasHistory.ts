import { computed, nextTick, ref } from 'vue'
import { applyGraphDelta, graphDelta, graphDeltaEmpty, type HistoryGraph } from '~/utils/canvas-history-rebase'

export type CanvasHistorySnap = { nodes: string, edges: string }

const HISTORY_LIMIT = 40

type SnapList = { value: unknown }

/** Vue Flow 会按两端 id 重建引用，别把整张节点按连线数重复写进历史。 */
function snapshotEdge(edge: Record<string, unknown>) {
  if (!edge || typeof edge !== 'object' || !('sourceNode' in edge || 'targetNode' in edge))
    return edge
  const { sourceNode: _source, targetNode: _target, ...rest } = edge
  return rest
}

/**
 * 画布撤销栈。lock：程序写节点时不要入栈；suppress：载入期间不要通知父页保存。
 */
export function useCanvasHistory(opts: {
  nodes: SnapList
  edges: SnapList
  emitChange: () => void
}) {
  const historySnaps = ref<CanvasHistorySnap[]>([])
  const historyIndex = ref(-1)
  const canUndo = computed(() => historyIndex.value > 0)
  const canRedo = computed(() => historyIndex.value >= 0 && historyIndex.value < historySnaps.value.length - 1)
  const gate = { lock: false, suppress: true }
  /**
   * 挂起（跟练期间）：练习数据全部丢进垃圾桶，一条也不进用户的历史栈。
   * 独立开关，不复用 gate.lock——lock 是"程序正在写节点"的短锁（删除兜底、助手落图、载入），
   * 拿它当跟练开关会把正常的撤销点一起吞掉。
   */
  const suspended = ref(false)

  function snapshot(): CanvasHistorySnap {
    const edges = opts.edges.value
    return {
      nodes: JSON.stringify(opts.nodes.value),
      edges: JSON.stringify(Array.isArray(edges) ? edges.map(snapshotEdge) : edges),
    }
  }

  function notifyChange() {
    if (!gate.suppress)
      opts.emitChange()
  }

  function pushHistory() {
    if (gate.lock || suspended.value)
      return
    const snap = snapshot()
    const top = historySnaps.value[historyIndex.value]
    // 同一次操作被显式调用和删除兜底各压一次时，内容相同就不重复入栈，免得撤销要按两下
    if (top && top.nodes === snap.nodes && top.edges === snap.edges) {
      notifyChange()
      return
    }
    historySnaps.value = historySnaps.value.slice(0, historyIndex.value + 1)
    historySnaps.value.push(snap)
    if (historySnaps.value.length > HISTORY_LIMIT)
      historySnaps.value.shift()
    historyIndex.value = historySnaps.value.length - 1
    notifyChange()
  }

  function restoreHistory(index: number) {
    const snap = historySnaps.value[index]
    if (!snap)
      return
    gate.lock = true
    historyIndex.value = index
    opts.nodes.value = JSON.parse(snap.nodes)
    opts.edges.value = JSON.parse(snap.edges)
    notifyChange()
    nextTick(() => {
      gate.lock = false
    })
  }

  function undo() {
    if (historyIndex.value <= 0)
      return
    restoreHistory(historyIndex.value - 1)
  }

  function redo() {
    if (historyIndex.value >= historySnaps.value.length - 1)
      return
    restoreHistory(historyIndex.value + 1)
  }

  function resetHistory() {
    historySnaps.value = [snapshot()]
    historyIndex.value = 0
  }

  function parseSnap(snap: CanvasHistorySnap): HistoryGraph {
    return { nodes: JSON.parse(snap.nodes), edges: JSON.parse(snap.edges) }
  }

  /**
   * 队友保存后本地换成了新版本：把这次换图带来的差异补进栈里每一张旧快照，
   * 撤销就只退自己的操作，不会把队友的改动一起退掉。before 是换图前的那一刻。
   */
  function rebaseHistory(before: CanvasHistorySnap) {
    const after = snapshot()
    if (historyIndex.value < 0 || !historySnaps.value.length) {
      historySnaps.value = [after]
      historyIndex.value = 0
      return
    }
    let delta
    try {
      delta = graphDelta(parseSnap(before), parseSnap(after))
    }
    catch {
      resetHistory()
      return
    }
    const current = historyIndex.value
    historySnaps.value = historySnaps.value.map((snap, index) => {
      if (index === current)
        return after
      if (graphDeltaEmpty(delta))
        return snap
      const next = applyGraphDelta(parseSnap(snap), delta)
      return { nodes: JSON.stringify(next.nodes), edges: JSON.stringify(next.edges) }
    })
  }

  return {
    rebaseHistory,
    historySnaps,
    historyIndex,
    canUndo,
    canRedo,
    gate,
    suspended,
    snapshot,
    pushHistory,
    notifyChange,
    restoreHistory,
    undo,
    redo,
    resetHistory,
  }
}
