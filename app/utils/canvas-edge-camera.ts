import { shallowRef } from 'vue'
import type { CanvasLiveViewport } from './canvas-live-viewport'

/** 线层读这份相机。平移时跟世界层同一组数，不经过 Vue 的视口提交。 */
export type CanvasEdgeCamera = {
  x: number
  y: number
  zoom: number
  moving: boolean
}

/** 密集图移动时在同样大小的位图里多画四周 15%，随世界层一起平移、缩放。 */
export function canvasEdgeFrame(camera: CanvasEdgeCamera, width: number, height: number, pixelRatio: number, dense: boolean) {
  const pad = camera.moving && dense ? 0.15 : 0
  const zoom = camera.zoom || 1
  const flowLeft = (-camera.x - width * pad) / zoom
  const flowTop = (-camera.y - height * pad) / zoom
  const scale = 1 + 2 * pad
  return {
    width,
    height,
    zoom,
    dpr: pixelRatio / scale,
    padded: pad > 0,
    flowLeft,
    flowTop,
    view: {
      left: flowLeft,
      top: flowTop,
      right: flowLeft + width * scale / zoom,
      bottom: flowTop + height * scale / zoom,
    },
  }
}

export function canReuseEdgeFrame(frame: ReturnType<typeof canvasEdgeFrame>, camera: CanvasEdgeCamera) {
  if (!camera.moving || !frame.padded)
    return false
  const { zoom, x, y } = camera
  const { view } = frame
  return zoom <= frame.zoom * 1.18
    && view.left * zoom + x <= 0 && view.right * zoom + x >= frame.width
    && view.top * zoom + y <= 0 && view.bottom * zoom + y >= frame.height
}

export const canvasEdgeCamera = shallowRef<CanvasEdgeCamera>({ x: 0, y: 0, zoom: 1, moving: false })

let drawer: ((camera: CanvasEdgeCamera) => void) | null = null

export function bindCanvasEdgeDrawer(fn: ((camera: CanvasEdgeCamera) => void) | null) {
  drawer = fn
}

export function publishCanvasEdgeCamera(vp: CanvasLiveViewport, moving: boolean) {
  const zoom = vp.zoom || 1
  const cur = canvasEdgeCamera.value
  if (cur.x === vp.x && cur.y === vp.y && cur.zoom === zoom && cur.moving === moving)
    return
  canvasEdgeCamera.value = { x: vp.x, y: vp.y, zoom, moving }
}

/** 同步描一帧。挂在平移写 DOM 的同一拍里，线才不会比卡片晚一帧。 */
export function paintCanvasEdgeCamera() {
  drawer?.(canvasEdgeCamera.value)
}
