import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compile, createSSRApp, defineComponent, h } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'

// 编译现有模板，给出模拟的组件状态。使用普通标签承载 Nuxt UI 的插槽和禁用态。
function template(path: string, element?: string, marker?: string) {
  const text = parse(readFileSync('app/' + path + '.vue', 'utf8')).descriptor.template!.content
  if (!element || !marker) return compile(text)
  const start = text.lastIndexOf('<' + element, text.indexOf(marker))
  const end = '</' + element + '>'
  if (start < 0 || !text.includes(end, start)) throw new Error('未找到模板片段 ' + marker)
  return compile(text.slice(start, text.indexOf(end, start) + end.length))
}

const messages = (locale: string) => JSON.parse(readFileSync('i18n/locales/' + locale + '.json', 'utf8'))
const zh = messages('zh')
function t(key: string, args: Record<string, string | number> = {}) {
  const value: string = key.split('.').reduce((entry, part) => entry?.[part], zh) ?? key
  return value.replace(/\{(\w+)\}/g, (_, name) => String(args[name]))
}

async function render(view: ReturnType<typeof compile>, state: Record<string, unknown>) {
  const html = await renderToString(createSSRApp({
    components: {
      UModal: defineComponent({
        inheritAttrs: false,
        setup: (_, { attrs, slots }) => () => h('section', [
          h('h2', String(attrs.title)), h('p', String(attrs.description)), slots.body?.(), slots.footer?.(),
        ]),
      }),
      UButton: defineComponent({
        inheritAttrs: false,
        setup: (_, { attrs, slots }) => () => h('button', { disabled: !!attrs.disabled }, slots.default?.()),
      }),
      UIcon: () => null,
      StudioCleanupThumbnail: () => null,
      ClientOnly: () => null,
      'v-md-preview': () => null,
    },
    render: view,
    setup: () => ({ t, ...state }),
  }))
  return html.replaceAll('<!--[-->', '').replaceAll('<!--]-->', '')
}

describe('用户端删除与恢复提示', () => {
  const trash = template('components/studio/StudioProjectTrashModal')
  const purge = template('pages/projects/index', 'UModal', ':open="purging"')
  const restore = template('components/studio/StudioLegacyCanvasRecovery')
  const picker = template('pages/projects/index', 'UModal', ':open="!!canvasPicker"')
  const library = template('components/studio/StudioAssetSaveModal')
  const cleanupRow = template('components/studio/StudioAssetCleanup', 'label', 'v-for="item in items"')
  const tasks = template('pages/tasks/index', 'ul', 'v-for="item in tasks"')

  it('资产清理区分两类闲置素材并展示按来源配置的期限', async () => {
    const view = template('components/studio/StudioAssetCleanup', 'div', 'class="divide-y divide-default"')
    const state = {
      review: undefined, filters: [], labels: zh.assets.cleanup,
      counts: [{ key: 'unused', count: 1 }, { key: 'unused_project', count: 2 }],
    }
    const html = await render(view, { ...state, idleHint: t('assets.cleanup.idleBySource', { generated: 5, upload: 11, compose: 31 }) })
    expect(html).toContain('未关联项目的闲置素材')
    expect(html).toContain('活跃项目中未被引用的闲置素材')
    expect(html).toContain('生成素材 5 天，上传和引入 11 天，导出成片 31 天')
    const same = await render(view, { ...state, idleHint: t('assets.cleanup.idleDays', { days: 14 }) })
    expect(same).toContain('连续 14 天未被引用')
  })

  it('项目回收未核实数量时禁用确认，成功后展示实际数量和两种去向', async () => {
    const project = { name: '片头', loading: false, preview: undefined, check: () => {}, trashAssets: false, remember: false }
    const failed = await render(trash, project)
    expect(failed).toContain(zh.projects.trash.previewFailed)
    expect(failed).toContain('<button disabled>移到回收站</button>')
    const checked = await render(trash, { ...project, preview: { generated: 5, upload: 2 } })
    expect(checked).toContain(t('projects.trash.counts', { generated: 5, upload: 2 }))
    expect(checked).toContain(zh.projects.trash.keep)
    expect(checked).toContain(zh.projects.trash.follow)
    expect(checked).toContain('<button>移到回收站</button>')
  })

  it('彻删项目预览失败没有提交按钮；默认保留来源，勾选后出现清理及暂停说明', async () => {
    const state = {
      purging: true, clearingAll: false, deleting: false, canPurge: false, removeUnused: false, filesPaused: true,
      purgeRows: [{ name: '场景', error: zh.projects.purge.activeTask }], purgeReady: [], purgeSkipped: 1,
      closePurge: () => {}, confirmPurge: () => {},
    }
    const blocked = await render(purge, state)
    expect(blocked).toContain(zh.projects.purge.activeTask)
    expect(blocked).not.toContain('<button>永久删除</button>')
    const row = { name: '片头', info: { total: 6, canvases: 2, screenplays: 1, library: 1, in_use: 2, unused: 3 } }
    const review = { ...state, purgeRows: [...state.purgeRows, row], purgeReady: [row], purgeUnused: 3, allowPartial: false }
    const normal = await render(purge, review)
    expect(normal).toContain(t('assets.lifecycle.preview', row.info))
    expect(normal).toContain(t('projects.purge.screenplays', { n: 1 }))
    expect(normal).toContain(t('projects.purge.partial', { n: 1, skipped: 1 }))
    expect(normal).toContain(zh.projects.trash.afterPurge)
    expect(normal).not.toContain(zh.assets.lifecycle.filesPaused)
    expect(normal).toContain('<button disabled>永久删除</button>')
    const confirmed = await render(purge, { ...review, removeUnused: true, allowPartial: true, canPurge: true })
    expect(confirmed).toContain(zh.assets.lifecycle.verifyCleanup)
    expect(confirmed).toContain(zh.assets.lifecycle.filesPaused)
    expect(confirmed).not.toContain(zh.projects.trash.afterPurge)
    expect(confirmed).toContain('<button>永久删除</button>')
  })

  it('正常项目按项目找回全部旧画布，提醒旧分享保持关闭', async () => {
    const prompt = await render(restore, { project: { name: '片头', legacy_canvases: 2 }, busy: false, recover: () => {} })
    expect(prompt).toContain(t('projects.page.recoverLegacy', { n: 2 }))
    expect(prompt).toContain('片头')
    expect(prompt).toContain(zh.projects.page.recoverLegacyHint)
    expect(prompt).toContain('<button>恢复</button>')
  })

  it('找回同名画布后可通过编号区分并打开', async () => {
    const canvases = [11, 17].map(id => ({ id, name: '片头', updated_at: 123 }))
    const html = await render(picker, { canvasPicker: { project: { name: '样片' }, canvases }, formatDate: () => '2026' })
    expect(html).toContain('#11')
    expect(html).toContain('#17')
    expect(html).toContain('样片')
  })

  it('清理预览和最终确认都能用文件名和编号区分没有缩略图的音频', async () => {
    const items = ['片头.wav', '片尾.wav'].map((name, id) => ({ id: id + 1, name, type: 'audio', source: 'upload' }))
    for (const review of [undefined, items]) {
      const html = await render(cleanupRow, {
        items, review, chosen: new Set(), sourceName: () => '未关联项目', formatAssetSize: () => '',
      })
      for (const { name, id } of items) {
        expect(html).toContain('>' + name + '<')
        expect(html).toContain('#' + id)
      }
    }
  })

  it('管理收录时回收中的记录不可取消，最后入口二次确认显示无法恢复的提醒', async () => {
    const state = {
      title: zh.assets.library.manageSaved, item: { name: '片头', type: 'audio', library_category: 'audio' },
      error: '', category: 'audio', assetCategories: [], saving: false, removing: false, protectedByTrash: true,
      lastEntry: false, submit: () => {},
    }
    const protectedRow = await render(library, state)
    expect(protectedRow).toContain(zh.assets.removal.recovering)
    expect(protectedRow).toContain('<button disabled>取消收录</button>')
    const review = { ...state, title: zh.assets.library.unsave, removing: true, protectedByTrash: false }
    const hasHistory = await render(library, review)
    expect(hasHistory).toContain(zh.assets.library.unsaveHint)
    expect(hasHistory).not.toContain(zh.assets.lifecycle.lastEntry)
    expect(await render(library, { ...review, lastEntry: true })).toContain(zh.assets.lifecycle.lastEntry)
  })

  it.each(['image', 'video'])('%s 任务手动移除与自动过期提示不同，隐藏失效链接并保留积分', async (type) => {
    const task = { id: 2, type, result_url: '/example.png', status: 'succeeded', cost_points: 37 }
    const state = {
      TYPE_ICON: {}, STATUS_LABEL: { succeeded: '成功' }, resolveMediaUrl: (url: string) => url, isActive: () => false,
      modelDisplayName: () => '', typeLabel: () => '', fmtTime: () => '', duration: () => '', canCancel: () => false, canRetry: () => false,
    }
    expect(await render(tasks, { ...state, tasks: [task] })).toContain('href="/example.png"')
    for (const key of ['removed', 'expired']) {
      const html = await render(tasks, { ...state, tasks: [{ ...task, ['result_' + key]: true }] })
      expect(html).toContain(zh.assets.lifecycle[key])
      expect(html).not.toContain(zh.assets.lifecycle[key === 'removed' ? 'expired' : 'removed'])
      expect(html).not.toContain(task.result_url)
      expect(html).toContain(t('消耗 {n} 积分', { n: 37 }))
    }
  })

  it.each(['zh', 'zh-TW', 'en', 'fr', 'ja', 'ru', 'vi'])('%s 删除、保护和恢复提示均存在且占位参数齐全', (locale) => {
    const all = messages(locale)
    const params = (text: string) => text.match(/\{\w+\}/g)?.sort() ?? []
    for (const [domain, section] of [
      ['assets', 'removal'], ['assets', 'cleanup'], ['assets', 'lifecycle'],
      ['projects', 'trash'], ['projects', 'purge'], ['projects', 'page'],
    ] as const) {
      for (const [key, value] of Object.entries<string>(zh[domain][section])) {
        const text: string = all[domain][section][key]
        expect(text?.trim(), key).toBeTruthy()
        expect(params(text), key).toEqual(params(value))
      }
    }
  })
})
