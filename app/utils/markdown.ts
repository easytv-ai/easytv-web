import { ref } from 'vue'

/** 由 `loadVmdPreview` 注入，画布文本预览与放大编辑共用同一套解析。未加载时原样返回。 */
let parseMarkdown = (text: string) => text

export const markdownParserTick = ref(0)

export function setMarkdownParser(fn: (text: string) => string) {
  parseMarkdown = fn
}

export function markMarkdownParserReady() {
  markdownParserTick.value++
}

export function renderMarkdown(raw: string) {
  void markdownParserTick.value
  const source = (raw || '').trim()
  if (!source)
    return ''
  if (!markdownParserTick.value && import.meta.client)
    void import('./v-md-preview').then(mod => mod.loadVmdPreview())
  return parseMarkdown(source)
}
