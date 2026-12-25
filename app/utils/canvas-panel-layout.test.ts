import { describe, expect, it } from 'vitest'
import { canvasFlowToClient, canvasInspectorPosition, canvasPanelBelowNode } from './canvas-panel-layout'

const viewport = { x: 10, y: 20, zoom: 1 }
const pane = { left: 100, top: 50, width: 800, height: 600 }
const box = { x: 40, y: 30, w: 100, h: 80 }

describe('canvasFlowToClient', () => {
  it('画布点加上视口偏移和舞台位置', () => {
    expect(canvasFlowToClient(viewport, 40, 30, pane)).toEqual({ x: 150, y: 100 })
  })

  it('zoom=2 时画布坐标按缩放放大', () => {
    expect(canvasFlowToClient({ x: 0, y: 0, zoom: 2 }, 10, 20, { left: 0, top: 0 })).toEqual({ x: 20, y: 40 })
  })
})

describe('canvasInspectorPosition', () => {
  const layout = { box, pane, width: 760, gap: 16, lesson: false }

  it.each([0.15, 0.75, 1, 1.8, 8])('缩放到 %s 时只移动生成框，保持宽度和下缘间距', (zoom) => {
    const next = { x: -45, y: 12, zoom }
    const pos = canvasInspectorPosition(layout, next)
    expect(pos.left).toBeCloseTo(55 + 90 * zoom)
    expect(pos.top).toBeCloseTo(62 + 110 * zoom + 16)
    expect(pos.width).toBe(760)
  })

  it('平移时保持自定义间距，跟练时按舞台边界留白', () => {
    const next = { x: 800, y: 640, zoom: 1 }
    expect(canvasInspectorPosition({ ...layout, gap: 68 }, next)).toEqual({ left: 990, top: 868, width: 760 })
    expect(canvasInspectorPosition({ ...layout, lesson: true }, next)).toEqual({ left: 508, top: 380, width: 760 })
  })
})

describe('canvasPanelBelowNode', () => {
  it('没有节点包围盒时不定位', () => {
    expect(canvasPanelBelowNode(null, viewport)).toBeNull()
  })

  it('窄条：贴节点下缘居中，不写宽度', () => {
    const style = canvasPanelBelowNode(box, viewport, { paneRect: pane, gap: 16 })
    expect(style).toEqual({ left: '200px', top: '196px' })
  })

  it('宽面板：写宽度，左右不夹界（完全跟随节点）', () => {
    const style = canvasPanelBelowNode(box, viewport, {
      paneRect: pane,
      panelW: 360,
      windowWidth: 400,
    })
    expect(style?.width).toBe('360px')
    expect(style?.left).toBe('200px')
  })
})
