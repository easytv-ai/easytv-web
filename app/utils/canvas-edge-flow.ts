/** 连线七等分，3 段波动各占 1 份，加起来正好 3/7；每段里 7 格无缝拼接 */

export const CANVAS_EDGE_FLOW_CELLS = 7
export const CANVAS_EDGE_FLOW_COUNT = 3
export const CANVAS_EDGE_FLOW_PARTS = 7
export const CANVAS_EDGE_CELL_GAP = 0
/** 底线约 1.25px。光斑本体略粗于底线，外层按倍数铺开 */
export const CANVAS_EDGE_THICKNESS = 3.6
/** 只在初始化和切换主题时读取，悬停描边与运动光斑分开取色。 */
export function canvasEdgeLineColors() {
  const style = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement)
  return {
    hover: style?.getPropertyValue('--canvas-line').trim() ?? '',
    flow: style?.getPropertyValue('--canvas-line-flow').trim() ?? '',
  }
}
/**
 * 外层两圈浅色光晕，圆头。宽度是原来的一半。
 * 最里面那条不在这里，它拆成 7 格，同一连线色只改透明度。
 */
export const CANVAS_EDGE_FLOW_LAYERS = [
  { scale: 2.5, alpha: 0.04 },
  { scale: 1.7, alpha: 0.07 },
] as const
/** 内部芯粗细。颜色跟外层同一连线色，7 格只改透明度，沿行进方向由浅到深 */
export const CANVAS_EDGE_FLOW_CELL_SCALE = 1
export const CANVAS_EDGE_FLOW_CELL_ALPHAS = [0.28, 0.39, 0.5, 0.6, 0.71, 0.82, 0.92] as const
/** 走完一整圈的秒数；像素速度随线长同比，短线不会飙太快 */
export const CANVAS_EDGE_FLOW_PERIOD = 5

export function canvasEdgeFlowSpeed(total: number) {
  if (!Number.isFinite(total) || total <= 0)
    return 0
  return total / CANVAS_EDGE_FLOW_PERIOD
}

/** 格子错开的 CSS animation-delay（秒）。与路径长度无关，用负值让各格一开始就错开。 */
export function canvasEdgeFlowCellDelay(index: number) {
  if (!index)
    return 0
  return -(index * CANVAS_EDGE_FLOW_PERIOD) / (CANVAS_EDGE_FLOW_PARTS * CANVAS_EDGE_FLOW_CELLS)
}

/** 一格在单位路径上的虚线：亮一段，后面空到下一个光斑的同一格。 */
export function canvasEdgeFlowCellDash() {
  const cell = 1 / (CANVAS_EDGE_FLOW_PARTS * CANVAS_EDGE_FLOW_CELLS)
  const period = 1 / CANVAS_EDGE_FLOW_COUNT
  return `${cell} ${Math.max(period - cell, 0.001)}`
}

/** 选中节点后所有相关连线共用这一套 dash，不按像素测长。 */
export function canvasEdgeFlowDash() {
  const next = canvasEdgeFlowLayout(1)
  const gap = Math.max(next.gap, 0.001)
  return {
    wrap: `${next.slugLen} ${gap}`,
    thickness: next.thickness,
    cycle: -1,
  }
}

export function canvasEdgeFlowLayout(total: number) {
  if (!Number.isFinite(total) || total <= 0) {
    return {
      count: 0,
      slugLen: 0,
      gap: 0,
      cell: 0,
      cellGap: CANVAS_EDGE_CELL_GAP,
      cells: CANVAS_EDGE_FLOW_CELLS,
      thickness: CANVAS_EDGE_THICKNESS,
    }
  }
  const count = CANVAS_EDGE_FLOW_COUNT
  const slugLen = total / CANVAS_EDGE_FLOW_PARTS
  const cell = slugLen / CANVAS_EDGE_FLOW_CELLS
  const gap = Math.max(0, total / count - slugLen)
  return {
    count,
    slugLen,
    gap,
    cell,
    cellGap: CANVAS_EDGE_CELL_GAP,
    cells: CANVAS_EDGE_FLOW_CELLS,
    thickness: CANVAS_EDGE_THICKNESS,
  }
}
