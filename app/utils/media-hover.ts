import type { ObjectDirective } from 'vue'

// 复用无封面时的预览元素，有封面的卡片只在停留时创建播放器。
const cleanups = new WeakMap<HTMLElement, () => void>()
export function scrubTime(x: number, left: number, width: number, duration: number) {
  if (!Number.isFinite(duration) || duration <= 0 || width <= 0) return 0
  return Math.max(0, Math.min(duration - 0.04, (x - left) / width * duration))
}

function attach(el: HTMLElement, url: string) {
  if (!url) return
  let timer: ReturnType<typeof setTimeout> | undefined
  let frame = 0
  let video: HTMLVideoElement | null = null
  let owned = false
  let start = 0
  let lastX = 0
  let scrubbing = false
  let pending = false
  function seek() {
    if (!video || !pending || video.seeking || frame || !video.readyState) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (!video) return
      pending = false
      const rect = video.getBoundingClientRect()
      const time = scrubTime(lastX, rect.left, rect.width, video.duration)
      if (Math.abs(time - video.currentTime) > 0.03) video.currentTime = time
    })
  }
  function loaded() {
    if (!video) return
    if (scrubbing) seek()
    else void video.play().catch(() => {})
  }
  function leave() {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    frame = 0
    scrubbing = false
    pending = false
    el.removeAttribute('data-skimming')
    if (!video) return
    video.removeEventListener('loadeddata', loaded)
    video.removeEventListener('seeked', seek)
    video.pause()
    if (owned) {
      video.removeAttribute('src')
      video.load()
      video.remove()
    }
    else {
      video.preload = 'metadata'
      if (video.readyState) video.currentTime = 0.01
    }
    video = null
  }
  function enter(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || e.buttons) return
    leave()
    start = e.clientX
    timer = setTimeout(() => {
      video = el.querySelector('video')
      owned = !video
      if (!video) {
        video = document.createElement('video')
        video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none'
        video.src = url
        el.querySelector('img')?.after(video)
        if (!video.isConnected) (el.querySelector('.canvas-candidates__thumb') || el).prepend(video)
      }
      video.muted = true
      video.playsInline = true
      video.preload = 'auto'
      el.dataset.skimming = 'true'
      video.addEventListener('seeked', seek)
      if (video.readyState >= 2) loaded()
      else video.addEventListener('loadeddata', loaded, { once: true })
    }, 180)
  }
  function move(e: PointerEvent) {
    if (!video || e.buttons || (!scrubbing && Math.abs(e.clientX - start) < 5)) return
    if (!scrubbing) video.pause()
    scrubbing = true
    pending = true
    lastX = e.clientX
    seek()
  }
  el.addEventListener('pointerenter', enter)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerleave', leave)
  el.addEventListener('dragstart', leave)
  cleanups.set(el, () => {
    leave()
    el.removeEventListener('pointerenter', enter)
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerleave', leave)
    el.removeEventListener('dragstart', leave)
    cleanups.delete(el)
  })
}

export const vMediaHover: ObjectDirective<HTMLElement, string> = {
  mounted: (el, binding) => attach(el, binding.value),
  updated(el, binding) {
    if (binding.oldValue === binding.value) return
    cleanups.get(el)?.()
    attach(el, binding.value)
  },
  beforeUnmount(el) { cleanups.get(el)?.() },
}
