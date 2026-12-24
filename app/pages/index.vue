<script setup lang="ts">
import StudioHomeHero from '~/components/studio/StudioHomeHero.vue'
import StudioHomeCommerce from '~/components/studio/StudioHomeCommerce.vue'
import type { Asset, Style, Work } from '~/types/creative'

const { t } = useI18n()

/** 首页匿名可看：上面是画布创作入口，下面是精选成片；资产、创建 Skill、加入创作台需要登录 */
definePageMeta({
  layout: 'studio',
  // 列表页缓存实例：从详情页返回时保留已加载的数据与滚动位置
  keepalive: true,
})

usePageSeo('home', { bare: true })

const runtime = useRuntimeConfig().public
const siteName = String(runtime.siteName || 'EasyTV')
const siteUrl = String(runtime.siteUrl ?? '').replace(/\/$/, '')
const { locale: seoLocale, locales: seoLocales } = useI18n()

/** 首页结构化数据：站点、运营方、应用本身，供搜索引擎与 AI 摘要识别「EasyTV 是什么」 */
useHead({
  script: [{
    type: 'application/ld+json',
    innerHTML: () => {
      const home = `${siteUrl}${localePath('/')}`
      const logo = `${siteUrl}/images/og-image.png`
      const language = seoLocales.value.find(item => item.code === seoLocale.value)?.language || 'zh-CN'
      const organization = { '@type': 'Organization', '@id': `${siteUrl}/#organization`, 'name': siteName, 'url': siteUrl, 'logo': { '@type': 'ImageObject', 'url': logo } }
      return JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          organization,
          {
            '@type': 'WebSite',
            '@id': `${siteUrl}/#website`,
            'name': siteName,
            'url': home,
            'description': t('seo.home.description'),
            'inLanguage': language,
            'publisher': { '@id': organization['@id'] },
          },
          {
            '@type': 'WebApplication',
            'name': siteName,
            'url': home,
            'description': t('seo.home.description'),
            'applicationCategory': 'MultimediaApplication',
            'operatingSystem': 'Web',
            'inLanguage': language,
            'image': logo,
            'publisher': { '@id': organization['@id'] },
          },
        ],
      })
    },
  }],
})

const route = useRoute()
const localePath = useLocalePath()
const { requireLogin } = useRequireLogin()

/** Skill 详情搬到了技能库，旧链接 /?skill=:id（以及 /agent?skill=:id）转过去 */
function gotoSkillFromQuery() {
  const sid = Number(route.query.skill) || 0
  if (sid)
    void navigateTo(localePath({ path: '/skills', query: { skill: String(sid) } }), { replace: true })
}

function openCreate() {
  if (!requireLogin())
    return
  void navigateTo(localePath({ path: '/canvas', query: { createSkill: '1' } }))
}

function openAssets() {
  if (!requireLogin())
    return
  pickerOpen.value = true
}

const hero = useTemplateRef('hero')
const entryChat = computed(() => hero.value?.chat)
const commerce = useTemplateRef('commerce')
provide('homeCommerceRemix', (work: Work) => {
  if (hero.value)
    hero.value.remakeOpen = false
  commerce.value?.remixWork(work)
})
const styleOpen = ref(false)
const styleEditOpen = ref(false)
const styleEditTarget = ref<Style | null>(null)
const styleMineVersion = ref(0)
const pickerOpen = ref(false)

function onStylePick(style: Style) {
  entryChat.value?.applyStyle({ id: style.id, name: style.name, prompt: style.prompt || style.name, cover_url: style.cover_url })
}

function onStyleCreate() {
  styleEditTarget.value = null
  styleEditOpen.value = true
}

function onStyleEdit(style: Style) {
  styleEditTarget.value = style
  styleEditOpen.value = true
}

function onStyleSaved() {
  styleMineVersion.value++
  styleEditOpen.value = false
}

function onAssetPicked(assets: Asset[]) {
  pickerOpen.value = false
  if (!assets?.length)
    return
  entryChat.value?.addAssetAttachments(assets)
}

onMounted(gotoSkillFromQuery)
watch(() => route.query.skill, gotoSkillFromQuery)
</script>

<template>
  <section class="agent-page home-page">
    <div class="agent-feed">
      <StudioWorkFeed featured :hot="false">
        <template #before>
          <StudioHomeHero
            ref="hero"
            @open-viral-image="commerce?.open('viralImage')"
            @open-style="styleOpen = true"
            @pick-asset="openAssets"
            @create-skill="openCreate"
          />
        </template>
      </StudioWorkFeed>
    </div>

    <StudioHomeCommerce ref="commerce" :skills="hero?.items ?? []" />
    <ClientOnly>
      <CanvasAssetPicker
        canvas
        :open="pickerOpen"
        :title="t('从资产库选择')"
        @close="pickerOpen = false"
        @pick="onAssetPicked"
      />
      <CanvasStyleLibrary
        v-if="styleOpen"
        from-chat
        :open="styleOpen"
        :value="entryChat?.activeStyleId || 0"
        :selected-name="entryChat?.activeStyleName || ''"
        :locked="styleEditOpen"
        :mine-version="styleMineVersion"
        @close="styleOpen = false"
        @pick="onStylePick"
        @clear="entryChat?.applyStyle(null)"
        @create="onStyleCreate"
        @edit="onStyleEdit"
      />
      <CanvasStyleEditModal
        v-if="styleEditOpen"
        :open="styleEditOpen"
        :editing="styleEditTarget"
        @close="styleEditOpen = false"
        @saved="onStyleSaved"
      />
    </ClientOnly>
  </section>
</template>
<style>
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio-parts/growth-pages.css';
@import '~/assets/css/studio-parts/canvas.css';
@import '~/assets/css/studio-parts/features.css';

.agent-page.home-page {
  padding-top: 0;
}

.home-page .agent-feed {
  position: relative;
  isolation: isolate;
  container-type: inline-size;
}

/* 分类跟随作品区标题，创作区不再占用顶栏。 */
.home-page .agent-feed .show-toolbar {
  position: static;
  margin: 28px 0 16px;
  padding: 0;
  background: transparent;
  scroll-margin-top: 16px;
}

/* 空状态的外边距留在列表内，切换时也不把临时骨架当作滚动锚点。 */
.home-page .studio-paging {
  display: flow-root;
  overflow-anchor: none;
}

.home-page .show-toolbar::before { display: none; }
.home-page .show-toolbar h2 { font-size: 21px; font-weight: 650; }
.home-page .show-feed-bar { flex-flow: row wrap; align-items: center; justify-content: space-between; }
.home-page .show-feed-bar .home-tabs { flex: 0 0 100%; }
.home-page .home-explore {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 36px;
  font-size: 14px;
  color: var(--st-text-soft);
}
.home-page .home-explore:hover { color: var(--st-text); }

.home-page .show-grid {
  grid-template-columns: repeat(auto-fill, minmax(min(226px, 100%), 1fr));
  gap: 24px 16px;
}

.home-page .show-card {
  min-width: 0;
  background: transparent;
  scroll-margin-top: 12px;
}

.home-page .show-card__cover { border-radius: var(--ea-radius-lg); }
.home-page .show-card__meta { padding: 10px 2px 0; gap: 8px; align-items: center; }
.home-page .show-card__avatar { width: 28px; height: 28px; }
.home-page .show-card__text { gap: 2px; }
.home-page .show-card--skeleton .show-card__text > * { max-width: 100%; }
.home-page .show-card__text strong { display: block; white-space: nowrap; text-overflow: ellipsis; }
.home-page .show-card__process .canvas-tip { right: 0; left: auto; transform: none; }
.home-page .show-card__process .canvas-tip::after { right: 11px; left: auto; transform: none; }

@container (width < 660px) {
  .home-page .agent-feed .show-toolbar { margin: 20px 0 12px; }
  .home-page .show-toolbar h2 { font-size: 18px; }
  .home-page .show-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px 12px; }
  .home-page .show-card__meta { gap: 6px; padding-top: 8px; }
  .home-page .show-card__avatar { width: 22px; height: 22px; }
  .home-page .show-card__text strong { font-size: 13px; }
}
</style>
