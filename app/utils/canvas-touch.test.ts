import { describe, expect, it } from 'vitest'
import { startCanvasTouch } from './canvas-touch'
import { CANVAS_MAX_ZOOM, CANVAS_MIN_ZOOM } from './canvas-wheel-zoom'

const point = (clientX: number, clientY: number) => ({ clientX, clientY })
const pane = { left: 10, top: 30 }
const origin = { x: 20, y: -40, zoom: 2 }

describe('画布触摸视口', () => {
  it('单指平移跟随屏幕距离，缩放不影响拖动速度', () => {
    const pan = startCanvasTouch([point(80, 120)], pane, origin)
    expect(pan([point(110, 100)])).toEqual({ x: 50, y: -60, zoom: 2 })
  })

  it('两指同时平移和缩放，中心对应的画布坐标保持不变，松开一指可继续拖动', () => {
    const pinch = startCanvasTouch([point(80, 150), point(180, 150)], pane, origin)
    const shown = pinch([point(50, 160), point(250, 160)])
    expect(shown).toEqual({ x: -60, y: -190, zoom: 4 })
    const resume = startCanvasTouch([point(250, 160)], pane, shown)
    expect(resume([point(250, 160)])).toEqual(shown)
    expect(resume([point(235, 185)])).toEqual({ x: -75, y: -165, zoom: 4 })
  })

  it('缩放沿用画布上下限，手指重合时结果仍然有效', () => {
    const pinch = startCanvasTouch([point(100, 200), point(120, 200)], pane, origin)
    expect(pinch([point(10, 200), point(210, 200)]).zoom).toBe(CANVAS_MAX_ZOOM)
    const both = [point(110, 200), point(110, 200)]
    expect(pinch(both).zoom).toBe(CANVAS_MIN_ZOOM)
    expect(startCanvasTouch(both, pane, origin)(both)).toEqual(origin)
  })
})
