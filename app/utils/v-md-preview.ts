import type { Component } from 'vue'
import { setMarkdownParser, markMarkdownParserReady } from '~/utils/markdown'

function unwrap<T>(mod: T | { default: T }): T {
  if (mod && typeof mod === 'object' && 'default' in (mod as object))
    return (mod as { default: T }).default
  return mod as T
}

let loading: Promise<Component> | null = null

/** 只在真正渲染 Markdown 时再拉 v-md-editor + highlight.js。 */
export function loadVmdPreview() {
  if (!loading) {
    loading = (async () => {
      const [PreviewMod, ThemeMod, hljs] = await Promise.all([
        import('@kangc/v-md-editor/lib/preview'),
        import('@kangc/v-md-editor/lib/theme/github.js'),
        import('highlight.js'),
        import('@kangc/v-md-editor/lib/style/preview.css'),
        import('@kangc/v-md-editor/lib/theme/style/github.css'),
      ])
      const VMdPreview = unwrap(PreviewMod)
      VMdPreview.use(unwrap(ThemeMod), { Hljs: unwrap(hljs) })
      VMdPreview.xss.extend({
        whiteList: {
          font: ['color', 'size', 'face'],
        },
      })
      setMarkdownParser(text => VMdPreview.vMdParser.parse(text || ''))
      markMarkdownParserReady()
      return VMdPreview as Component
    })()
  }
  return loading
}
