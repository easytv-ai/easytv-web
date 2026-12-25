export type CanvasViewportLike = { x: number, y: number, zoom: number }

export type CanvasPaneRect = { left: number, top: number, width?: number, height?: number }

export type CanvasNodeBox = { x: number, y: number, w: number, h: number }

/** 画布舞台在页面上的矩形；SSR / 还没挂载时给一个够用的兜底 */
export function canvasFlowPaneRect(): CanvasPaneRect {
  if (typeof document === 'undefined')
    return { left: 0, top: 0, width: 1200, height: 800 }
  const el = document.querySelector('.canvas-flow') as HTMLElement | null
  const rect = el?.getBoundingClientRect()
  return {
    left: rect?.left ?? 0,
    top: rect?.top ?? 0,
    width: rect?.width ?? 1200,
    height: rect?.height ?? 800,
  }
}

/** 画布坐标 → 视口客户端坐标 */
export function canvasFlowToClient(
  viewport: CanvasViewportLike,
  x: number,
  y: number,
  pane: CanvasPaneRect = canvasFlowPaneRect(),
) {
  const z = viewport.zoom || 1
  return {
    x: pane.left + viewport.x + x * z,
    y: pane.top + viewport.y + y * z,
  }
}

function panelAnchor(box: CanvasNodeBox, viewport: CanvasViewportLike, pane: CanvasPaneRect, gap: number) {
  const point = canvasFlowToClient(viewport, box.x + box.w / 2, box.y + box.h, pane)
  return { left: point.x, top: point.y + gap }
}

/** 生成框只投影节点下缘的中心点，宽度和间距始终使用屏幕像素。 */
export function canvasInspectorPosition(
  layout: { box: CanvasNodeBox, pane: CanvasPaneRect, width: number, gap: number, lesson: boolean },
  viewport: CanvasViewportLike,
) {
  const { box, pane, width, gap, lesson } = layout
  const anchor = panelAnchor(box, viewport, pane, gap)
  if (!lesson || !pane.width || !pane.height)
    return { ...anchor, width }
  // 跟练时保留两侧留白，让最右侧的生成按钮始终可见。
  const fittedWidth = Math.min(width, pane.width - 24)
  const inset = fittedWidth / 2 + 12
  return {
    left: Math.max(pane.left + inset, Math.min(anchor.left, pane.left + pane.width - inset)),
    top: Math.min(anchor.top, pane.top + pane.height - 270),
    width: fittedWidth,
  }
}

/**
 * 浮动面板贴在节点下缘居中。
 * 完全跟随节点：节点滚出屏幕时面板也跟着出屏（position: fixed 超出视口不可见）。
 */
export function canvasPanelBelowNode(
  box: CanvasNodeBox | null | undefined,
  viewport: CanvasViewportLike,
  opts: {
    paneRect?: CanvasPaneRect
    panelW?: number
    gap?: number
    windowWidth?: number
  } = {},
): { left: string, top: string, width?: string } | null {
  if (!box)
    return null
  const { left, top } = panelAnchor(box, viewport, opts.paneRect ?? canvasFlowPaneRect(), opts.gap ?? 16)
  const panelW = opts.panelW
  if (!panelW) {
    return {
      left: `${left}px`,
      top: `${top}px`,
    }
  }
  return {
    left: `${left}px`,
    top: `${top}px`,
    width: `${panelW}px`,
  }
}
