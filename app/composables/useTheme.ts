/**
 * 主题：未手动设置时默认深色；手动切换写入 localStorage（easytv-theme）。
 */
export type ThemeMode = 'light' | 'dark'

const STORAGE_KEY = 'easytv-theme'
export const THEME_TRANSITION_DISABLE_CLASS = 'theme-transition-disable'

let themeViewTransition = false

/** 同步 html.dark，避免 useHead 注水与 inline script 互相覆盖 */
export function syncDocumentTheme(isDark: boolean) {
  if (!import.meta.client)
    return
  const html = document.documentElement
  if (!themeViewTransition) {
    html.classList.add(THEME_TRANSITION_DISABLE_CLASS)
  }
  html.classList.toggle('dark', isDark)
  html.style.colorScheme = isDark ? 'dark' : 'light'
  if (!themeViewTransition) {
    // 强制重排，确保过渡禁用生效后再切换主题
    void html.offsetWidth
    html.classList.remove(THEME_TRANSITION_DISABLE_CLASS)
  }
}

export function readStoredTheme(): ThemeMode {
  if (!import.meta.client)
    return 'dark'
  try {
    return localStorage.getItem(STORAGE_KEY) === 'light' ? 'light' : 'dark'
  }
  catch {
    return 'dark'
  }
}

export function useTheme() {
  const themeMode = useState<ThemeMode>('ea-theme-mode', () => 'dark')
  const isDark = computed(() => themeMode.value === 'dark')

  function applyThemeToDocument() {
    syncDocumentTheme(isDark.value)
  }

  function commitTheme(mode: ThemeMode) {
    themeMode.value = mode
    if (import.meta.client) {
      try {
        localStorage.setItem(STORAGE_KEY, mode)
      }
      catch {
        // 禁用本地存储时，仍保留当前页面的选择。
      }
    }

    applyThemeToDocument()
  }

  function setTheme(mode: ThemeMode, event?: Event) {
    if (mode === themeMode.value) {
      return
    }
    runThemeWipe(mode === 'dark', event, () => commitTheme(mode))
  }

  function originFromEvent(event?: Event) {
    const target = event?.currentTarget
    const el = target instanceof HTMLElement
      ? (target.closest('button') ?? target)
      : event?.target instanceof Element
        ? event.target.closest('button')
        : null
    if (el) {
      const originEl = el.querySelector('[data-theme-origin]') ?? el
      const rect = originEl.getBoundingClientRect()
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    }
    if (event instanceof MouseEvent)
      return { x: event.clientX, y: event.clientY }
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 }
  }

  function writeThemeWipeKeyframes(x: number, y: number) {
    const w = window.innerWidth
    const h = window.innerHeight
    const endRadius = Math.hypot(Math.max(x, w - x), Math.max(y, h - y))
    const xPct = `${(100 * x) / w}%`
    const yPct = `${(100 * y) / h}%`
    const referR = Math.hypot(w, h) / Math.SQRT2
    const rPct = `${(100 * endRadius) / referR}%`
    let style = document.getElementById('ea-theme-wipe-style')
    if (!style) {
      style = document.createElement('style')
      style.id = 'ea-theme-wipe-style'
      document.head.appendChild(style)
    }
    style.textContent = `@keyframes ea-theme-wipe{from{clip-path:circle(${rPct} at ${xPct} ${yPct})}to{clip-path:circle(0% at ${xPct} ${yPct})}}`
  }

  function runThemeWipe(nextDark: boolean, event: Event | undefined, apply: () => void) {
    if (!import.meta.client) {
      apply()
      return
    }

    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> }
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (typeof doc.startViewTransition !== 'function' || reduced || !event) {
      apply()
      return
    }

    const { x, y } = originFromEvent(event)
    writeThemeWipeKeyframes(x, y)
    const html = document.documentElement
    html.dataset.themeTransition = nextDark ? 'to-dark' : 'to-light'

    themeViewTransition = true
    const transition = doc.startViewTransition(async () => {
      apply()
      await nextTick()
    })

    const cleanup = () => {
      themeViewTransition = false
      delete html.dataset.themeTransition
    }

    const finished = 'finished' in transition
      ? (transition as { finished: Promise<void> }).finished
      : (transition as { ready?: Promise<void> }).ready
    void Promise.resolve(finished).catch(() => {}).finally(cleanup)
  }

  function toggleTheme(event?: Event) {
    setTheme(isDark.value ? 'light' : 'dark', event)
  }

  return {
    isDark,
    themeMode,
    setTheme,
    toggleTheme,
    applyThemeToDocument,
  }
}
