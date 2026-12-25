import type { ObjectDirective } from 'vue'

/** 一张卡片至少一半持续可见一秒才算曝光。整个列表共用一个 observer。 */
export function useWorkExposure() {
  const { track } = useTrack()
  const visible = new Map<Element, number>()
  const ids = new Map<Element, number>()
  const seen = new Set<number>()
  let observer: IntersectionObserver | undefined

  function cancel(el: Element) {
    window.clearTimeout(visible.get(el))
    visible.delete(el)
  }

  function observe() {
    if (!('IntersectionObserver' in window) || document.hidden)
      return
    observer ??= new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const el = entry.target
        const id = ids.get(el)
        cancel(el)
        if (!id || entry.intersectionRatio < 0.5 || document.hidden || seen.has(id))
          continue
        visible.set(el, window.setTimeout(() => {
          visible.delete(el)
          if (document.hidden || seen.has(id) || !el.isConnected)
            return
          seen.add(id)
          observer?.unobserve(el)
          track('work_impression', { work_id: id })
        }, 1000))
      }
    }, { threshold: 0.5 })
    for (const [el, id] of ids) {
      if (!seen.has(id))
        observer.observe(el)
    }
  }

  function disconnect() {
    observer?.disconnect()
    visible.forEach((_, el) => cancel(el))
  }

  function onVisibility() {
    if (document.hidden)
      disconnect()
    else
      observe()
  }

  function activate() {
    document.addEventListener('visibilitychange', onVisibility)
    observe()
  }

  function deactivate() {
    document.removeEventListener('visibilitychange', onVisibility)
    disconnect()
  }

  onMounted(activate)
  onActivated(activate)
  onDeactivated(deactivate)
  onBeforeUnmount(deactivate)

  const exposure: ObjectDirective<HTMLElement, number> = {
    mounted(el, { value }) {
      ids.set(el, value)
      if (!seen.has(value) && !document.hidden)
        observer?.observe(el)
    },
    beforeUnmount(el) {
      cancel(el)
      observer?.unobserve(el)
      ids.delete(el)
    },
  }

  function click(id: number) {
    track('work_click', { work_id: id })
  }

  return { exposure, click }
}
