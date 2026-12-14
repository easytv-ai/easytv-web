import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { useStudioNavigation } from './useStudioNavigation'

describe('studio navigation feedback', () => {
  const router = {
    currentRoute: ref({ path: '/' }),
    resolve: (path: string) => ({ path }),
  }
  const indicator = { start: vi.fn(), finish: vi.fn() }
  const toast = { add: vi.fn() }
  const click = Object.assign(new Event('click'), { button: 0 }) as MouseEvent

  beforeEach(() => {
    vi.clearAllMocks()
    const states = new Map<string, ReturnType<typeof ref>>()
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('useRouter', () => router)
    vi.stubGlobal('useState', (key: string, init: () => unknown) => {
      if (!states.has(key))
        states.set(key, ref(init()))
      return states.get(key)
    })
    vi.stubGlobal('useLoadingIndicator', () => indicator)
    vi.stubGlobal('useToast', () => toast)
    vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
    router.currentRoute.value = { path: '/' }
  })

  it('immediately highlights the target, then restores the actual route after cancellation', async () => {
    let cancel: (() => void) | undefined
    const navigation = useStudioNavigation()
    const job = navigation.navigate(click, '/explore', () => new Promise<false>((resolve) => {
      cancel = () => resolve(false)
    }))
    expect(navigation.displayRoute.value.path).toBe('/explore')
    expect(indicator.start).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(cancel).toBeDefined())
    cancel?.()
    await job
    expect(navigation.displayRoute.value.path).toBe('/')
    expect(indicator.finish).toHaveBeenCalledOnce()
  })

  it('an older cancelled navigation cannot clear a newer target', async () => {
    let rejectFirst: (error: Error) => void = () => {}
    let completeSecond: () => void = () => {}
    const first = useStudioNavigation()
    const second = useStudioNavigation()
    const oldJob = first.navigate(click, '/explore', () => new Promise((_, reject) => { rejectFirst = reject }))
    const newJob = second.navigate(click, '/rank', () => new Promise<void>((resolve) => { completeSecond = resolve }))
    rejectFirst(new Error('superseded'))
    await oldJob
    expect(first.displayRoute.value.path).toBe('/rank')
    expect(indicator.finish).not.toHaveBeenCalled()
    completeSecond()
    await newJob
    expect(first.displayRoute.value.path).toBe('/')
    expect(indicator.finish).toHaveBeenCalledOnce()
  })

  it('modified clicks retain native link behavior without changing this page selection', async () => {
    const follow = vi.fn()
    const navigation = useStudioNavigation()
    const modified = Object.assign(new Event('click'), { button: 0, ctrlKey: true }) as MouseEvent
    await navigation.navigate(modified, '/explore', follow)
    expect(follow).toHaveBeenCalledWith(modified)
    expect(navigation.displayRoute.value.path).toBe('/')
    expect(indicator.start).not.toHaveBeenCalled()
  })
})
