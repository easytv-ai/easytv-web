import { describe, expect, it } from 'vitest'
import { adjustChatFrame, chatFrame, chatFrameInsets } from './canvas-chat-window'

describe('画布对话浮窗', () => {
  const desktop = { width: 1440, height: 900 }
  const start = chatFrame(desktop)

  it('默认靠右并避开上方操作栏，定位时扣除遮挡区域', () => {
    expect(start.top).toBeGreaterThan(52)
    expect(start.right).toBe(14)
    expect(chatFrameInsets(desktop, start)).toEqual({ left: 0, right: start.right + start.width })
  })

  it('移动到左边时保留工具轨，改用右侧空地', () => {
    const left = adjustChatFrame(desktop, start, 'move', -2000, -2000)
    expect(left.top).toBe(64)
    expect(desktop.width - left.right - left.width).toBe(80)
    expect(chatFrameInsets(desktop, left)).toEqual({ left: 80 + left.width, right: 0 })
  })

  it('左下角缩放时固定右上角，拉到边界不出屏', () => {
    const smaller = adjustChatFrame(desktop, start, 'resize', 400, -500)
    expect(smaller).toEqual({ ...start, width: 404, height: 460 })
    const moved = adjustChatFrame(desktop, smaller, 'move', -600, 130)
    const larger = adjustChatFrame(desktop, moved, 'resize', -800, 300)
    expect(larger.right).toBe(moved.right)
    expect(larger.top).toBe(moved.top)
    expect(larger.right + larger.width).toBeLessThanOrEqual(desktop.width - 80)
    expect(larger.top + larger.height).toBeLessThan(desktop.height)
  })

  it('模型名省略时留出完整工具栏，宽屏仍按视口调整默认宽度', () => {
    expect(chatFrame({ width: 1024, height: 768 }).width).toBe(404)
    expect(chatFrame({ width: 1920, height: 1080 }).width).toBe(440)
    expect(chatFrame({ width: 480, height: 768 }).width).toBe(480 - 80 - 14)
  })

  it('放大阅读及浏览器缩小不覆盖之前的窗口位置', () => {
    const moved = adjustChatFrame(desktop, start, 'move', -630, 18)
    expect(chatFrame(desktop, moved, true).width).toBeGreaterThan(moved.width)
    const small = chatFrame({ width: 900, height: 470 }, moved)
    expect(small.width + small.right).toBeLessThanOrEqual(820)
    expect(small.height + small.top).toBeLessThan(470)
    expect(chatFrame(desktop, moved)).toEqual(moved)
  })
})
