export type ChatWindowMode = 'floating' | 'docked' | 'expanded'
export type ChatGesture = 'move' | 'resize'
type Size = { width: number, height: number }
type Frame = Size & { right: number, top: number }

const gap = 14
const toolbar = 64
const rail = 80
// 模型名省略到 100px 的选择器内时，仍能放下整排工具、用量和发送按钮。
export const CHAT_MIN_WIDTH = 404

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** 以右上角为锚点。窗口缩小时只约束显示位置，保留用户调整过的原始尺寸。 */
export function chatFrame(area: Size, preferred?: Frame, expanded = false): Frame {
  const maxWidth = Math.min(760, area.width - rail - gap)
  const maxHeight = Math.max(0, area.height - toolbar - gap)
  const width = expanded ? maxWidth : clamp(preferred?.width ?? Math.min(area.width * 0.28, 440), CHAT_MIN_WIDTH, maxWidth)
  const height = expanded ? maxHeight : clamp(preferred?.height ?? 800, 460, maxHeight)
  const right = expanded ? gap : clamp(preferred?.right ?? gap, gap, area.width - width - rail)
  const top = expanded ? toolbar : clamp(preferred?.top ?? (area.height - height) / 2, toolbar, area.height - height - gap)
  return { width, height, right, top }
}

export function adjustChatFrame(area: Size, start: Frame, kind: ChatGesture, dx: number, dy: number): Frame {
  if (kind === 'move')
    return chatFrame(area, { ...start, right: start.right - dx, top: start.top + dy })
  // 左下角拉伸，不能把右上锚点推走。
  return chatFrame(area, {
    ...start,
    width: Math.min(start.width - dx, area.width - start.right - rail),
    height: Math.min(start.height + dy, area.height - start.top - gap),
  })
}

/** 浮窗移到左边时改用右边的空地。只给主动定位和空画布使用，不缩放舞台。 */
export function chatFrameInsets(area: Size, frame: Frame) {
  const left = area.width - frame.right - frame.width
  if (Math.max(left, frame.right) < 360)
    return { left: 0, right: 0 }
  return left >= frame.right
    ? { left: 0, right: frame.right + frame.width }
    : { left: left + frame.width, right: 0 }
}
