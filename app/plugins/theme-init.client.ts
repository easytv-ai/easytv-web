import { readStoredTheme, useTheme } from '~/composables/useTheme'

export default defineNuxtPlugin({
  name: 'ea-theme-init',
  enforce: 'pre',
  setup() {
    const { themeMode, applyThemeToDocument } = useTheme()
    themeMode.value = readStoredTheme()
    applyThemeToDocument()
  },
})
