<script setup lang="ts">
// 创作指南文章页。结构化数据给搜索引擎和 AI 引用：文章、面包屑，有「常见问题」再加问答，有视频再加视频。
import { guideLocaleIsNative, guideNeighbors, loadGuide } from '~/utils/guides'
import { guidePath } from '~/utils/guides-parse'

definePageMeta({
  layout: 'reading',
})

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const config = useRuntimeConfig()

const slug = computed(() => String(route.params.slug || ''))
const guide = computed(() => loadGuide(locale.value, slug.value))
if (!guide.value) {
  throw createError({ statusCode: 404, statusMessage: 'Guide not found', fatal: true })
}

const around = computed(() => guideNeighbors(locale.value, slug.value))
const native = computed(() => guideLocaleIsNative(locale.value))
const site = String(config.public.siteUrl ?? '').replace(/\/$/, '')
const siteName = String(config.public.siteName || 'EasyTV')
const url = computed(() => `${site}${localePath(guidePath(slug.value))}`)

useHead({ title: () => guide.value?.title || '' })
useSeoMeta({
  description: () => guide.value?.description || '',
  ogTitle: () => guide.value?.title || '',
  ogDescription: () => guide.value?.description || '',
  ogType: 'article',
  articlePublishedTime: () => guide.value?.date,
  articleModifiedTime: () => guide.value?.updated,
  robots: () => native.value ? 'index, follow' : 'noindex, follow',
})

const jsonLd = computed(() => {
  const g = guide.value
  if (!g)
    return []
  const publisher = { '@type': 'Organization', 'name': siteName, 'url': site, 'logo': { '@type': 'ImageObject', 'url': `${site}/images/og-image.png` } }
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Article',
      'headline': g.title,
      'description': g.description,
      'datePublished': g.date,
      'dateModified': g.updated,
      'inLanguage': 'zh-CN',
      'keywords': g.tags.join(', '),
      'articleSection': t(`guides.categories.${g.category}`),
      'mainEntityOfPage': url.value,
      'image': g.videoPoster || `${site}/images/og-image.png`,
      'author': publisher,
      publisher,
    },
    {
      '@type': 'BreadcrumbList',
      'itemListElement': [
        { '@type': 'ListItem', 'position': 1, 'name': siteName, 'item': `${site}${localePath('/agent')}` },
        { '@type': 'ListItem', 'position': 2, 'name': t('guides.name'), 'item': `${site}${localePath('/guides')}` },
        { '@type': 'ListItem', 'position': 3, 'name': g.title, 'item': url.value },
      ],
    },
  ]
  if (g.faqs.length) {
    graph.push({
      '@type': 'FAQPage',
      'mainEntity': g.faqs.map(f => ({
        '@type': 'Question',
        'name': f.question,
        'acceptedAnswer': { '@type': 'Answer', 'text': f.answer },
      })),
    })
  }
  if (g.video) {
    graph.push({
      '@type': 'VideoObject',
      'name': g.title,
      'description': g.description,
      'uploadDate': g.date,
      'contentUrl': g.video,
      'thumbnailUrl': g.videoPoster || `${site}/images/og-image.png`,
    })
  }
  return graph
})

useHead({
  script: [{
    type: 'application/ld+json',
    innerHTML: () => JSON.stringify({ '@context': 'https://schema.org', '@graph': jsonLd.value }),
  }],
})
</script>

<template>
  <div v-if="guide" class="guide-layout">
    <article class="guide-article">
      <NuxtLink :to="localePath('/guides')" class="guide-back">
        <UIcon name="i-lucide-chevron-left" class="size-4" />
        {{ t('guides.back') }}
      </NuxtLink>
      <p v-if="!native" class="guide-note">{{ t('guides.fallback') }}</p>
      <div class="guides-row__meta guide-article__meta">
        <span class="guide-tag">{{ t(`guides.categories.${guide.category}`) }}</span>
        <span>{{ t('guides.published') }} <time :datetime="guide.date">{{ guide.date }}</time></span>
        <span v-if="guide.updated !== guide.date">{{ t('guides.updated') }} <time :datetime="guide.updated">{{ guide.updated }}</time></span>
      </div>
      <h1 class="guide-title">{{ guide.title }}</h1>
      <p class="guide-lead">{{ guide.description }}</p>

      <video
        v-if="guide.video"
        class="guide-video"
        :src="guide.video"
        :poster="guide.videoPoster || undefined"
        controls
        playsinline
        preload="metadata"
      />

      <!-- eslint-disable-next-line vue/no-v-html -- 正文由仓库内的 Markdown 渲染，不含用户输入 -->
      <div class="guide-prose" v-html="guide.html" />

      <nav v-if="around.newer || around.older" class="guide-pager">
        <NuxtLink v-if="around.older" :to="localePath(guidePath(around.older.slug))" class="guide-pager__link">
          <small>{{ t('guides.older') }}</small>
          <span>{{ around.older.title }}</span>
        </NuxtLink>
        <NuxtLink v-if="around.newer" :to="localePath(guidePath(around.newer.slug))" class="guide-pager__link is-next">
          <small>{{ t('guides.newer') }}</small>
          <span>{{ around.newer.title }}</span>
        </NuxtLink>
      </nav>
    </article>

    <aside v-if="guide.toc.length" class="guide-toc">
      <strong>{{ t('guides.toc') }}</strong>
      <a v-for="item in guide.toc" :key="item.id" :href="`#${item.id}`">{{ item.text }}</a>
    </aside>
  </div>
</template>
