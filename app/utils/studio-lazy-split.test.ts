import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderMarkdown } from './markdown'

function source(path: string) {
  return readFileSync(path, 'utf8')
}

describe('创作台按需拆包', () => {
  it('不再把 v-md-editor 挂到全局插件', () => {
    expect(() => source('app/plugins/v-md-editor.client.ts')).toThrow()
    expect(source('app/components/VMdPreview.vue')).toContain('loadVmdPreview')
    expect(source('app/utils/v-md-preview.ts')).toContain("import('@kangc/v-md-editor/lib/preview')")
  })

  it('成片向导、分享和过程页异步加载重组件', () => {
    expect(source('app/pages/create/index.vue')).toContain("defineAsyncComponent(() => import('~/components/create/CreateLayers.vue'))")
    expect(source('app/pages/share/[token].vue')).toContain("defineAsyncComponent(() => import('~/components/share/ShareCanvasViewer.vue'))")
    expect(source('app/pages/process/[id].vue')).toContain("defineAsyncComponent(() => import('~/components/share/ShareCanvasViewer.vue'))")
  })

  it('任务中心没有进行中任务时不空转轮询', () => {
    const page = source('app/pages/tasks/index.vue')
    const activate = page.slice(page.indexOf('function activate()'), page.indexOf('function deactivate()'))
    expect(page).toContain('function needsTaskPoll()')
    expect(page).toContain('function syncTaskPoll()')
    expect(activate).not.toContain('startHiddenAwarePoll')
  })

  it('作者页悬停才拉视频，项目封面懒加载', () => {
    const author = source('app/pages/author/[id].vue')
    expect(author).toContain('previewingId === item.id')
    expect(author).toContain('loading="lazy"')
    expect(source('app/pages/projects/index.vue')).toContain('loading="lazy"')
  })

  it('Markdown 解析器未加载时原样返回', () => {
    expect(renderMarkdown('**hi**')).toBe('**hi**')
    expect(renderMarkdown('  ')).toBe('')
  })
})
