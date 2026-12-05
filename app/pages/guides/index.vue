<script setup lang="ts">
// 创作指南列表：栏目筛选 + 按发布日期倒序。正文在 content/guides/<语种>/。
import { guideLocaleIsNative, listGuides } from '~/utils/guides'
import { GUIDE_CATEGORIES, guidePath, type GuideCategory } from '~/utils/guides-parse'

definePageMeta({
  layout: 'reading',
})

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const config = useRuntimeConfig()

const guides = computed(() => listGuides(locale.value))
const site = String(config.public.siteUrl ?? '').replace(/\/$/, '')

/** 只列出有文章的栏目 */
const categories = computed(() => GUIDE_CATEGORIES.filter(c => guides.value.some(g => g.category === c)))
const active = computed<GuideCategory | ''>(() => {
  const raw = String(route.query.c || '')
  return (categories.value as readonly string[]).includes(raw) ? raw as GuideCategory : ''
})
const shown = computed(() => active.value ? guides.value.filter(g => g.category === active.value) : guides.value)

useHead({ title: () => t('guides.name') })
useSeoMeta({
  description: () => t('guides.subtitle'),
  ogTitle: () => t('guides.title'),
  ogDescription: () => t('guides.subtitle'),
  robots: () => guideLocaleIsNative(locale.value) ? 'index, follow' : 'noindex, follow',
})
useHead({
  script: [{
    type: 'application/ld+json',
    innerHTML: () => JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      'name': t('guides.title'),
      'description': t('guides.subtitle'),
      'url': `${site}${localePath('/guides')}`,
      'mainEntity': {
        '@type': 'ItemList',
        'itemListElement': guides.value.map((g, i) => ({
          '@type': 'ListItem',
          'position': i + 1,
          'name': g.title,
          'url': `${site}${localePath(guidePath(g.slug))}`,
        })),
      },
    }),
  }],
})
</script>

<template>
  <div class="guides-page">
    <header class="guides-hero">
      <h1>{{ t('guides.title') }}</h1>
      <p>{{ t('guides.subtitle') }}</p>
    </header>

    <p v-if="!guideLocaleIsNative(locale)" class="guide-note">{{ t('guides.fallback') }}</p>

    <nav v-if="categories.length > 1" class="guides-tabs" :aria-label="t('guides.categoryLabel')">
      <NuxtLink :to="localePath('/guides')" class="guides-tab" :class="{ 'is-on': !active }">{{ t('guides.all') }}</NuxtLink>
      <NuxtLink
        v-for="c in categories"
        :key="c"
        :to="localePath({ path: '/guides', query: { c } })"
        class="guides-tab"
        :class="{ 'is-on': active === c }"
      >
        {{ t(`guides.categories.${c}`) }}
      </NuxtLink>
    </nav>

    <p v-if="!shown.length" class="guides-empty">{{ t('guides.empty') }}</p>
    <ul v-else class="guides-list">
      <li v-for="g in shown" :key="g.slug">
        <NuxtLink :to="localePath(guidePath(g.slug))" class="guides-row">
          <div class="guides-row__meta">
            <span class="guide-tag">{{ t(`guides.categories.${g.category}`) }}</span>
            <time :datetime="g.date">{{ g.date }}</time>
            <span v-if="g.video" class="guide-tag guide-tag--video">{{ t('guides.hasVideo') }}</span>
          </div>
          <h2>{{ g.title }}</h2>
          <p>{{ g.description }}</p>
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>
