import { clampCanvasZoom, type CanvasViewport } from './canvas-wheel-zoom'

type Fingers = ArrayLike<{ clientX: number, clientY: number }>
type Pane = { left: number, top: number }

function measure(fingers: Fingers, pane: Pane) {
  const a = fingers[0]!
  const b = fingers[1] ?? a
  return {
    x: (a.clientX + b.clientX) / 2 - pane.left,
    y: (a.clientY + b.clientY) / 2 - pane.top,
    distance: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
  }
}

/** 每次增减手指都从当前显示的画面重新取锚点。 */
export function startCanvasTouch(fingers: Fingers, pane: Pane, origin: CanvasViewport) {
  const start = measure(fingers, pane)
  const anchorX = (start.x - origin.x) / origin.zoom
  const anchorY = (start.y - origin.y) / origin.zoom
  return (next: Fingers): CanvasViewport => {
    const point = measure(next, pane)
    const zoom = start.distance
      ? clampCanvasZoom(origin.zoom * point.distance / start.distance)
      : origin.zoom
    return {
      x: point.x - anchorX * zoom,
      y: point.y - anchorY * zoom,
      zoom,
    }
  }
}
