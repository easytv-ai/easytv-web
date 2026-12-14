/**
 * 语言行的即时显示。setLocale 要等语言包下载完才改 locale，
 * 这一行如果跟着等，会在旧文案上停一下再跳。点选时先记下目标语言。
 */
import { canonicalI18nLocaleCode } from '~/utils/i18nLocaleCode'

const switches = new WeakMap<object, { sequence: number, chain: Promise<void> }>()

/** 多个语言入口共用队列，最后一次选择决定最终语言。 */
export function useLocaleSwitch() {
  const app = useNuxtApp()
  const { locale, setLocale, loadLocaleMessages, t } = useI18n()
  const router = useRouter()
  const switchLocalePath = useSwitchLocalePath()
  const pending = usePendingLocaleCode()
  const indicator = useLoadingIndicator()
  const toast = useToast()
  const state = switches.get(app) ?? { sequence: 0, chain: Promise.resolve() }
  switches.set(app, state)

  function preloadLocale(code: Parameters<typeof loadLocaleMessages>[0]) {
    void loadLocaleMessages(code).catch(() => {})
  }

  function selectLocale(code: Parameters<typeof setLocale>[0]) {
    const sequence = ++state.sequence
    pending.value = code
    indicator.start({ force: true })
    state.chain = state.chain.then(async () => {
      if (sequence !== state.sequence)
        return
      // 先让选中态与加载条完成一次绘制，再开始加载和翻译。
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      if (sequence !== state.sequence)
        return
      const previous = locale.value
      const destination = switchLocalePath(code)
      const routeChanged = router.currentRoute.value.fullPath !== destination
      let finishPage: () => void = () => {}
      const pageReady = new Promise<void>((resolve) => { finishPage = resolve })
      const removePageHook = app.hook('page:finish', () => {
        if (router.currentRoute.value.fullPath === destination)
          finishPage()
      })
      try {
        await setLocale(code)
        if (destination && router.currentRoute.value.fullPath !== destination)
          throw new Error('Locale navigation did not complete')
        if (routeChanged)
          await pageReady
      }
      catch (error) {
        if (sequence === state.sequence && locale.value !== previous)
          await setLocale(previous)
        throw error
      }
      finally {
        removePageHook()
      }
    }).catch(() => {
      if (sequence === state.sequence)
        toast.add({ title: t('加载失败，请稍后重试'), color: 'error' })
    }).finally(() => {
      if (sequence === state.sequence) {
        pending.value = null
        indicator.finish({ force: true })
      }
    })
  }

  return { selectLocale, preloadLocale }
}

const ROW_LABEL: Record<string, string> = {
  zh: '语言',
  'zh-tw': '語言',
  en: 'Language',
  fr: 'Langue',
  ja: '言語',
  ru: 'Язык',
  vi: 'Ngôn ngữ',
}

export function usePendingLocaleCode() {
  return useState<string | null>('easytv-pending-locale', () => null)
}

export function useLocaleRowLabel() {
  const pending = usePendingLocaleCode()
  const { t, locale, locales } = useI18n()
  const runtimeConfig = useRuntimeConfig()
  return computed(() => {
    const code = pending.value || canonicalI18nLocaleCode(
      String(locale.value),
      locales.value as { code: string, language?: string }[],
      String(runtimeConfig.public.defaultLocale || 'zh'),
    )
    return ROW_LABEL[code] ?? t('语言')
  })
}
