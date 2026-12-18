import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createPageMediaUrls, resolveMediaUrl } from './media'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createPageMediaUrls', () => {
  it('SSR 离开 setup 后，分享图和视频仍使用各自请求的配置', () => {
    const first = createPageMediaUrls({ siteUrl: 'https://web.example/', apiBaseUrl: 'https://api.example/' })
    const cover = ref('/upload/poster.jpg')
    const ogImage = computed(() => first.absolute(cover.value))
    const second = createPageMediaUrls({ siteUrl: 'https://other.example/', apiBaseUrl: '/api/' })
    vi.stubGlobal('useRuntimeConfig', () => { throw new Error('outside Nuxt setup') })

    expect(ogImage.value).toBe('https://api.example/upload/poster.jpg')
    expect(first.resolveMediaUrl('/upload/video.mp4')).toBe('https://api.example/upload/video.mp4')
    expect(second.resolveMediaUrl('/upload/video.mp4')).toBe('/api/upload/video.mp4')
    expect(second.absolute(cover.value)).toBe('https://other.example/api/upload/poster.jpg')
    cover.value = '/images/static.jpg'
    expect(ogImage.value).toBe('https://web.example/images/static.jpg')
  })

  it('空 API 前缀仍不需要 Nuxt 上下文，外部媒体和静态路径不变', () => {
    const page = createPageMediaUrls({ siteUrl: 'https://web.example/' })
    expect(page.absolute('/upload/poster.jpg')).toBe('https://web.example/upload/poster.jpg')
    expect(page.absolute(' https://cdn.example/p.jpg?src=1 ')).toBe('https://cdn.example/p.jpg?src=1')
    expect(page.resolveMediaUrl('/videos/intro.mp4')).toBe('/videos/intro.mp4')
    expect(page.resolveMediaUrl(undefined)).toBe('')
  })

  it('兼容旧的单参数回调，仅本地上传路径读取配置', () => {
    const config = vi.fn(() => ({ public: { apiBaseUrl: '/api/' } }))
    vi.stubGlobal('useRuntimeConfig', config)
    expect(['blob:video', '/upload/a.jpg', 'data:test'].map(resolveMediaUrl)).toEqual([
      'blob:video', '/api/upload/a.jpg', 'data:test',
    ])
    expect(config).toHaveBeenCalledTimes(1)
  })
})
