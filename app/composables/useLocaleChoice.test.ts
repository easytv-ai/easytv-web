import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useLocaleSwitch } from './useLocaleChoice'

describe('language switching', () => {
  let app: object
  let states: Map<string, ReturnType<typeof ref>>
  let pageHooks: Set<() => void>
  const setLocale = vi.fn<(code: string) => Promise<void>>()
  const loadMessages = vi.fn<(code: string) => Promise<void>>()
  const indicator = { start: vi.fn(), finish: vi.fn() }
  const toast = { add: vi.fn() }
  const locale = ref('zh')
  const currentRoute = ref({ fullPath: '/zh' })

  beforeEach(() => {
    vi.clearAllMocks()
    pageHooks = new Set()
    app = {
      hook: (_event: string, callback: () => void) => {
        pageHooks.add(callback)
        return () => pageHooks.delete(callback)
      },
    }
    states = new Map()
    locale.value = 'zh'
    currentRoute.value = { fullPath: '/zh' }
    setLocale.mockImplementation(async (code) => {
      locale.value = code
      currentRoute.value = { fullPath: `/${code}` }
      queueMicrotask(() => pageHooks.forEach(callback => callback()))
    })
    loadMessages.mockResolvedValue(undefined)
    vi.stubGlobal('useNuxtApp', () => app)
    vi.stubGlobal('useState', (key: string, init: () => unknown) => {
      if (!states.has(key))
        states.set(key, ref(init()))
      return states.get(key)
    })
    vi.stubGlobal('useI18n', () => ({ locale, setLocale, loadLocaleMessages: loadMessages, t: (key: string) => key }))
    vi.stubGlobal('useRouter', () => ({ currentRoute }))
    vi.stubGlobal('useSwitchLocalePath', () => (code: string) => `/${code}`)
    vi.stubGlobal('useLoadingIndicator', () => indicator)
    vi.stubGlobal('useToast', () => toast)
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => queueMicrotask(callback))
  })

  it('coalesces rapid choices across different selectors and settles loading', async () => {
    const first = useLocaleSwitch()
    const second = useLocaleSwitch()
    first.selectLocale('en')
    second.selectLocale('zh')
    expect(states.get('easytv-pending-locale')?.value).toBe('zh')
    expect(indicator.start).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(indicator.finish).toHaveBeenCalledTimes(1))
    expect(setLocale.mock.calls).toEqual([['zh']])
    expect(states.get('easytv-pending-locale')?.value).toBe(null)
  })

  it('serializes in-flight switches and preserves the latest selection', async () => {
    let complete: () => void = () => {}
    setLocale.mockImplementationOnce(() => new Promise<void>((resolve) => { complete = resolve }))
    const first = useLocaleSwitch()
    first.selectLocale('en')
    await vi.waitFor(() => expect(setLocale).toHaveBeenCalledTimes(1))
    useLocaleSwitch().selectLocale('fr')
    expect(states.get('easytv-pending-locale')?.value).toBe('fr')
    complete()
    await vi.waitFor(() => expect(indicator.finish).toHaveBeenCalledTimes(1))
    expect(setLocale.mock.calls).toEqual([['en'], ['fr']])
  })

  it('releases the pending label and loading after a failure, allowing retry', async () => {
    setLocale.mockRejectedValueOnce(new Error('language download failed'))
    const selector = useLocaleSwitch()
    selector.selectLocale('fr')
    await vi.waitFor(() => expect(indicator.finish).toHaveBeenCalledTimes(1))
    expect(states.get('easytv-pending-locale')?.value).toBe(null)
    expect(toast.add).toHaveBeenCalledTimes(1)
    selector.selectLocale('fr')
    await vi.waitFor(() => expect(indicator.finish).toHaveBeenCalledTimes(2))
    expect(setLocale).toHaveBeenCalledTimes(2)
  })

  it('restores the language when a route guard cancels the language navigation', async () => {
    setLocale.mockImplementationOnce(async (code) => { locale.value = code })
    useLocaleSwitch().selectLocale('en')
    await vi.waitFor(() => expect(indicator.finish).toHaveBeenCalledTimes(1))
    expect(locale.value).toBe('zh')
    expect(currentRoute.value.fullPath).toBe('/zh')
    expect(toast.add).toHaveBeenCalledTimes(1)
  })

  it('keeps the skeleton visible until the target page finishes rendering', async () => {
    setLocale.mockImplementationOnce(async (code) => {
      locale.value = code
      currentRoute.value = { fullPath: `/${code}` }
    })
    useLocaleSwitch().selectLocale('en')
    await vi.waitFor(() => expect(setLocale).toHaveBeenCalledTimes(1))
    expect(states.get('easytv-pending-locale')?.value).toBe('en')
    expect(indicator.finish).not.toHaveBeenCalled()
    currentRoute.value = { fullPath: '/zh' }
    pageHooks.forEach(callback => callback())
    expect(indicator.finish).not.toHaveBeenCalled()
    currentRoute.value = { fullPath: '/en' }
    pageHooks.forEach(callback => callback())
    await vi.waitFor(() => expect(indicator.finish).toHaveBeenCalledOnce())
    expect(states.get('easytv-pending-locale')?.value).toBe(null)
    expect(pageHooks.size).toBe(0)
  })
})
