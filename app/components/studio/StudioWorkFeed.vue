<script setup lang="ts">
import StudioExploreSpotlight from './StudioExploreSpotlight.vue'
import { ALL_TAG, useWorkFeedView } from './work-feed-view'
import workApi from '~/api/work'
import rankApi from '~/api/rank'
import { useWorkExposure } from '~/composables/useWorkExposure'
import type { PagedSnap } from '~/composables/useStudioPaged'
import type { RankWorkItem, Work } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { workFeedLang } from '~/utils/work-lang'

/** 成片信息流：分类 / 搜索 + 本周热门 + 成片网格。按当前界面对应的投放地区取片（GET /work?lang=、GET /rank/works?lang=） */
const props = withDefaults(defineProps<{
  /** 首页自动精选与人工精选混排，探索页展示完整推荐列表。 */
  featured?: boolean
  /** 是否展示本周热门 */
  hot?: boolean
  title?: string
  /** 探索页顶部已有「探索 / 关注 / 榜单」，不再重复标题 */
  hideTitle?: boolean
}>(), {
  featured: false,
  hot: true,
  title: '',
  hideTitle: false,
})

const { t, locale } = useI18n()
const localePath = useLocalePath()
const toast = useToast()

const feedLang = computed(() => workFeedLang(locale.value))
const { feedScope, viewSnap, baseTags, loadCategories, featuredTags, selectedTag, activeTag } = useWorkFeedView(props.featured)
const keyword = ref(props.featured ? '' : viewSnap.value.keyword)
const PAGE_SIZE = 24
const { exposure: vExposure, click: trackClick } = useWorkExposure()
let feedVersion: number | undefined
let feedRequest = 0
let keywordTimer: number | undefined

/** 每种界面语言各留一份列表，切回来先画出这门语言的成片 */
const { pages: pagedBags, hot: hotSnap } = useWorkFeedCache(feedScope)
const { change, metrics } = useWorkChanges()
const cacheKey = computed(() => props.featured ? `${feedLang.value}:${activeTag.value}` : feedLang.value)
const pagedCache = {
  get value() {
    return pagedBags.value[cacheKey.value] ?? null
  },
  set value(next: PagedSnap<Work> | null) {
    pagedBags.value = { ...pagedBags.value, [cacheKey.value]: next }
  },
}

const {
  items,
  page,
  total,
  loaded,
  busy,
  loading,
  failed,
  loadingMore,
  hasMore,
  reload,
  loadMore,
  removeById,
} = useStudioPaged<Work>({
  pageSize: PAGE_SIZE,
  cache: pagedCache,
  async fetch(page, pageSize) {
    const request = ++feedRequest
    const q = keyword.value.trim()
    const res = await workApi.feed({
      page,
      page_size: pageSize,
      keyword: q || undefined,
      category: activeTag.value === ALL_TAG ? undefined : activeTag.value || undefined,
      lang: feedLang.value,
      feed: q ? undefined : props.featured ? 'home' : 'explore',
      version: page > 1 && !q ? feedVersion : undefined,
    })
    if (!res?.success || !res.data) {
      toast.add({ title: res?.message || t('成片加载失败'), color: 'error', close: false, progress: false, orientation: 'horizontal' })
      return null
    }
    if (request === feedRequest)
      feedVersion = res.data.version
    return res.data
  },
})

// 本周热门独立于下方列表的分类和搜索，只按界面语言取前 5 部。
const HOT_LIMIT = 5
const hotRows = ref<RankWorkItem[]>(hotSnap.value.lang === feedLang.value ? hotSnap.value.items.slice() : [])
const waitingForHot = ref(props.hot && !hotRows.value.length)
const highlights = computed(() => hotRows.value.filter(row => row.work.cover_url))

function persistView() {
  viewSnap.value.keyword = keyword.value
  viewSnap.value.tag = activeTag.value
  hotSnap.value = { lang: feedLang.value, items: hotRows.value.slice() }
}
const showHot = computed(() => props.hot && hotRows.value.length >= 3)
const heading = computed(() => props.title || t('精选成片'))
const emptyTitle = computed(() => {
  if (keyword.value.trim())
    return t('common.shared.noMatch')
  return props.featured ? t('暂无精选成片') : t('暂无成片')
})
const emptyDescription = computed(() => {
  if (keyword.value.trim())
    return t('换个关键词试试')
  return props.featured
    ? t('去探索页看看全部作品。')
    : t('换个分类或关键词试试，也可以去创作台生成新的作品。')
})

let hotRequest = 0
async function loadHot() {
  const request = ++hotRequest
  const lang = feedLang.value
  try {
    const res = await rankApi.works('week', lang)
    if (request !== hotRequest || !res?.success || !res.data || feedLang.value !== lang)
      return
    hotRows.value = (res.data.items ?? []).slice(0, HOT_LIMIT)
    persistView()
  }
  catch {
    if (request === hotRequest && feedLang.value === lang)
      hotRows.value = []
  }
  finally {
    if (request === hotRequest && feedLang.value === lang)
      waitingForHot.value = false
  }
}

/** 首页只用启用的成片分类；探索页也保留作品中出现的其它分类。 */
const tags = computed(() => {
  if (props.featured)
    return featuredTags.value
  const extra = items.value.map(item => item.category).filter(Boolean)
  return [...new Set([ALL_TAG, ...baseTags.value, ...extra, activeTag.value])]
})

const toolbar = useTemplateRef('toolbar')
const feed = useTemplateRef('feed')
const minFeedHeight = ref(0)

function keepFeedPosition() {
  const list = feed.value
  const bar = toolbar.value
  const root = list?.closest('.studio-content')
  if (!root || !bar || !list)
    return

  // 只有首排已被吸顶栏遮住时才回到列表开头，标题滚出不影响仍可见的首排。
  const inset = Number.parseFloat(getComputedStyle(bar).scrollMarginTop)
  if (list.getBoundingClientRect().top < root.getBoundingClientRect().top + inset)
    bar.scrollIntoView({ block: 'start', behavior: 'instant' })

  // 切到骨架或短列表时，最多收起视口以下的高度，避免浏览器强制减小 scrollTop。
  const below = root.scrollHeight - root.clientHeight - root.scrollTop
  minFeedHeight.value = root.scrollTop > 0 ? Math.max(0, Math.ceil(list.getBoundingClientRect().height - below)) : 0
}

let restoredTag: string | null = null
const committedTag = ref(activeTag.value)
const committedKeyword = ref(keyword.value.trim())
let filterSequence = 0
async function reloadFeed(restoreOnFailure = false) {
  const tag = activeTag.value
  const query = keyword.value.trim()
  const sequence = ++filterSequence
  let success = false
  try {
    success = await reload()
  }
  catch {
    if (sequence === filterSequence)
      toast.add({ title: t('成片加载失败'), color: 'error' })
  }
  finally {
    if (sequence === filterSequence && success) {
      committedTag.value = tag
      committedKeyword.value = query
    }
    if (sequence === filterSequence && !success && restoreOnFailure && activeTag.value === tag && tags.value.includes(committedTag.value)) {
      restoredTag = committedTag.value
      selectedTag.value = committedTag.value
      persistView()
    }
  }
}

watch(activeTag, (tag) => {
  if (tag === restoredTag) {
    restoredTag = null
    return
  }
  if (props.featured)
    keepFeedPosition()
  else if (props.hideTitle)
    toolbar.value?.closest('.studio-content')?.scrollTo({ top: 0 })
  persistView()
  void reloadFeed(true)
})

watch(feedLang, () => {
  const snap = pagedCache.value
  if (snap?.loaded) {
    items.value = snap.items.slice()
    page.value = snap.page
    total.value = snap.total
    loaded.value = true
  }
  else {
    items.value = []
    page.value = 1
    total.value = 0
    loaded.value = false
  }
  hotRows.value = hotSnap.value.lang === feedLang.value ? hotSnap.value.items.slice() : []
  if (props.hot)
    void loadHot()
  void reloadFeed()
})

watch(keyword, () => {
  persistView()
  window.clearTimeout(keywordTimer)
  keywordTimer = window.setTimeout(() => {
    if (props.hideTitle)
      toolbar.value?.closest('.studio-content')?.scrollTo({ top: 0 })
    void reloadFeed()
  }, keyword.value ? 320 : 0)
})

function refreshWorks() {
  if (props.hot)
    void loadHot()
  void reloadFeed()
}

watch(change, (event) => {
  const hidden = hiddenWorkId(event)
  if (hidden) {
    removeById(hidden)
    hotRows.value = hotRows.value.filter(row => row.work.id !== hidden)
  }
  refreshWorks()
})
watch(metrics, (patch) => {
  const work = items.value.find(row => row.id === patch?.id)
  if (work) Object.assign(work, patch)
  if (loading.value || loadingMore.value) void reloadFeed()
})
onMounted(() => {
  void loadCategories()
  refreshWorks()
})

onBeforeUnmount(() => {
  hotRequest++
  window.clearTimeout(keywordTimer)
})
</script>

<template>
  <slot name="before" />
  <template v-if="hot && hideTitle">
    <StudioExploreSpotlight v-if="highlights.length" :rows="highlights" />
    <USkeleton v-else-if="waitingForHot" class="show-page__inner explore-placeholder" />
  </template>
  <section v-else-if="showHot && !hideTitle" class="show-page__inner studio-hot" :aria-label="t('本周热门')">
    <div class="studio-hot__head">
      <h2>{{ t('本周热门') }}</h2>
      <NuxtLink :to="localePath('/rank')" class="studio-hot__more">{{ t('查看榜单') }}<UIcon name="i-lucide-chevron-right" class="size-3.5" /></NuxtLink>
    </div>
    <ol class="studio-hot__list">
      <li v-for="(row, idx) in hotRows" :key="row.work.id">
        <NuxtLink :to="localePath(`/watch/${row.work.id}`)" class="studio-hot__card">
          <span class="studio-hot__cover">
            <img v-if="row.work.cover_url" :src="resolveMediaUrl(row.work.cover_url)" :alt="row.work.title" loading="lazy">
            <UIcon v-else name="i-lucide-clapperboard" class="size-6" />
            <i class="studio-hot__rank" :class="idx === 0 ? 'is-gold' : idx === 1 ? 'is-silver' : idx === 2 ? 'is-bronze' : undefined">TOP {{ idx + 1 }}</i>
          </span>
          <span class="studio-hot__text">
            <b>{{ row.work.title }}</b>
          </span>
        </NuxtLink>
      </li>
    </ol>
  </section>

  <header ref="toolbar" class="show-toolbar">
    <div class="show-page__inner show-feed-bar">
      <div v-if="!hideTitle" class="show-toolbar__title">
        <h2>{{ heading }}</h2>
      </div>
      <NuxtLink v-if="featured" class="home-explore" :to="localePath('/explore')">
        {{ t('探索') }}<UIcon name="i-lucide-chevron-right" class="size-4" />
      </NuxtLink>
      <StudioHomeNav v-if="featured" :model-value="activeTag" :tags="tags" @update:model-value="selectedTag = $event" />
      <div v-else class="show-feed-bar__filters">
        <div class="show-tags" role="group" :aria-label="t('分类')">
          <button
            v-for="tag in tags"
            :key="tag"
            type="button"
            :class="{ 'is-on': activeTag === tag }"
            :aria-pressed="activeTag === tag"
            @click="selectedTag = tag"
          >
            {{ t(tag) }}
          </button>
        </div>
        <div class="show-feed-bar__tools">
          <StudioExploreSearch v-model="keyword" :label="t('搜索成片')" />
        </div>
      </div>
    </div>
  </header>

  <div ref="feed" class="show-page__inner" :style="minFeedHeight ? { minHeight: `${minFeedHeight}px` } : undefined">
    <StudioPaging
      grid-class="show-grid"
      :loading="busy || loading"
      :error="failed"
      :loading-more="loadingMore"
      :has-more="hasMore"
      :count="activeTag !== committedTag || ((loading || busy) && keyword.trim() !== committedKeyword) ? 0 : items.length"
      :empty-title="emptyTitle"
      :empty-description="emptyDescription"
      :load-more="loadMore"
      hide-refresh-indicator
      :hide-end="featured || hideTitle"
    >
      <template #error>
        <StudioEmpty :title="t('成片加载失败')">
          <button type="button" class="plan-btn plan-btn--solid" @click="reloadFeed()">{{ t('重试') }}</button>
        </StudioEmpty>
      </template>
      <template #skeleton>
        <article v-for="n in 8" :key="n" class="show-card show-card--skeleton">
          <USkeleton class="show-card__cover" />
          <div class="show-card__meta">
            <USkeleton class="show-card__avatar" />
            <div class="show-card__text">
              <USkeleton class="h-3.5 w-24" />
              <USkeleton class="mt-1.5 h-3 w-40" />
            </div>
          </div>
        </article>
      </template>
      <div class="show-grid">
        <StudioWorkCard v-for="item in items" :key="item.id" v-exposure="item.id" :work="item" :featured="featured" @open-work="trackClick(item.id)" />
      </div>
    </StudioPaging>
  </div>
</template>
