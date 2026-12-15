import { describe, expect, it } from 'vitest'
import { canvasEdgeFrame, canReuseEdgeFrame } from './canvas-edge-camera'

const moving = { x: 120, y: -40, zoom: 0.5, moving: true }
const still = { ...moving, moving: false }

describe('连线位图缓存', () => {
  it('小图和停稳的画布都按视口原分辨率绘制', () => {
    for (const frame of [canvasEdgeFrame(still, 800, 600, 2, true), canvasEdgeFrame(moving, 800, 600, 2, false)]) {
      expect(frame.view).toEqual({ left: -240, top: 80, right: 1360, bottom: 1280 })
      expect(frame.dpr).toBe(2)
      expect(canReuseEdgeFrame(frame, moving)).toBe(false)
    }
  })

  it('预绘范围扩展但不增加位图像素，四个方向都不能露白', () => {
    const frame = canvasEdgeFrame(moving, 800, 600, 2, true)
    const { left, right, top, bottom } = frame.view
    expect((right - left) * frame.zoom * frame.dpr).toBeCloseTo(1600)
    expect((bottom - top) * frame.zoom * frame.dpr).toBeCloseTo(1200)
    for (const sign of [-1, 1]) {
      expect(canReuseEdgeFrame(frame, { ...moving, x: moving.x + 119 * sign, y: moving.y + 89 * sign })).toBe(true)
      expect(canReuseEdgeFrame(frame, { ...moving, x: moving.x + 121 * sign })).toBe(false)
      expect(canReuseEdgeFrame(frame, { ...moving, y: moving.y + 91 * sign })).toBe(false)
    }
  })

  it('轻微缩放可复用，放大过多、缩出预绘区域、停止移动都要重绘', () => {
    const frame = canvasEdgeFrame(moving, 800, 600, 1, true)
    expect(canReuseEdgeFrame(frame, { ...moving, zoom: 0.55 })).toBe(true)
    expect(canReuseEdgeFrame(frame, { ...moving, zoom: 0.65 })).toBe(false)
    expect(canReuseEdgeFrame(frame, { ...moving, zoom: 0.32 })).toBe(false)
    expect(canReuseEdgeFrame(frame, still)).toBe(false)
  })
})
