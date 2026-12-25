import { afterEach, expect, it, vi } from 'vitest'
import { useWorkExposure } from './useWorkExposure'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('快速划过、隐藏标签页和已看过的卡片不重复计曝光', () => {
  vi.useFakeTimers()
  const track = vi.fn()
  const doc = Object.assign(new EventTarget(), { hidden: false })
  const el = { isConnected: true } as HTMLElement
  let intersect!: (ratio: number) => void
  let mount!: () => void
  let unmount!: () => void
  class Observer {
    constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
      intersect = ratio => callback([{ target: el, intersectionRatio: ratio }])
    }

    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('useTrack', () => ({ track }))
  vi.stubGlobal('onMounted', (fn: () => void) => { mount = fn })
  vi.stubGlobal('onBeforeUnmount', (fn: () => void) => { unmount = fn })
  vi.stubGlobal('onActivated', vi.fn())
  vi.stubGlobal('onDeactivated', vi.fn())
  vi.stubGlobal('window', { IntersectionObserver: Observer, setTimeout, clearTimeout })
  vi.stubGlobal('document', doc)
  vi.stubGlobal('IntersectionObserver', Observer)
  const { exposure, click } = useWorkExposure()
  const bind = exposure.mounted as (node: HTMLElement, binding: { value: number }) => void
  bind(el, { value: 12 })
  mount()
  intersect(0.7)
  vi.advanceTimersByTime(850)
  intersect(0.4)
  vi.advanceTimersByTime(200)
  intersect(0.5)
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(1500)
  expect(track).not.toHaveBeenCalled()
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  intersect(0.5)
  vi.advanceTimersByTime(1000)
  intersect(1)
  vi.advanceTimersByTime(2000)
  click(12)
  expect(track.mock.calls).toEqual([['work_impression', { work_id: 12 }], ['work_click', { work_id: 12 }]])
  unmount()
})
