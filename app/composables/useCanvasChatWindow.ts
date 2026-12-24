import { VISUAL_VIEWPORT_NARROW_PX } from './useVisualViewportFit'
import { adjustChatFrame, chatFrame, chatFrameInsets, type ChatGesture, type ChatWindowMode } from '~/utils/canvas-chat-window'

export function useCanvasChatWindow(open: Ref<boolean>) {
  const chatMode = ref<ChatWindowMode>('floating')
  const area = shallowRef({ width: 0, height: 0 })
  const preferred = shallowRef<ReturnType<typeof chatFrame>>()
  const preview = shallowRef<ReturnType<typeof chatFrame>>()
  const desktop = computed(() => area.value.width > VISUAL_VIEWPORT_NARROW_PX)
  const mobile = computed(() => area.value.width > 0 && !desktop.value)
  const frame = computed(() => chatFrame(area.value, preferred.value, chatMode.value === 'expanded'))
  const chatStyle = computed(() => {
    if (!desktop.value || chatMode.value === 'docked')
      return
    const box = preview.value ?? frame.value
    return { top: box.top + 'px', right: box.right + 'px', width: box.width + 'px', height: box.height + 'px' }
  })
  // 拖动时只改浮窗，松开后再让空画布和节点定位适配新位置。
  const chatInsets = computed(() => open.value && desktop.value && chatMode.value !== 'docked'
    ? chatFrameInsets(area.value, frame.value)
    : { left: 0, right: 0 })

  function measure() {
    area.value = { width: window.innerWidth, height: window.innerHeight }
  }
  onMounted(() => {
    measure()
    window.addEventListener('resize', measure)
  })
  onBeforeUnmount(() => window.removeEventListener('resize', measure))

  function adjustWindow(kind: ChatGesture, event: PointerEvent | KeyboardEvent) {
    if (!desktop.value || chatMode.value !== 'floating' || preview.value)
      return
    const start = frame.value
    if (event instanceof KeyboardEvent) {
      const step = event.shiftKey ? 40 : 10
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
      if (dx || dy) {
        event.preventDefault()
        preferred.value = adjustChatFrame(area.value, start, kind, dx, dy)
      }
      return
    }
    if (event.button !== 0 || !event.isPrimary)
      return
    const el = event.currentTarget as HTMLElement
    const { pointerId, clientX, clientY } = event
    event.preventDefault()
    el.setPointerCapture(pointerId)
    function move(e: PointerEvent) {
      if (e.pointerId === pointerId)
        preview.value = adjustChatFrame(area.value, start, kind, e.clientX - clientX, e.clientY - clientY)
    }
    function finish(e: PointerEvent) {
      if (e.pointerId !== pointerId)
        return
      if (preview.value && e.type !== 'pointercancel')
        preferred.value = preview.value
      preview.value = undefined
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointercancel', finish)
      el.removeEventListener('lostpointercapture', finish)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointercancel', finish)
    el.addEventListener('lostpointercapture', finish)
  }
  return { mobile, chatMode, chatStyle, chatInsets, adjustWindow }
}
