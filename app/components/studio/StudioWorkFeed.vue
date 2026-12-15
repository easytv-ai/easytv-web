<script setup lang="ts">
import workApi from '~/api/work'
import rankApi from '~/api/rank'
import type { PagedSnap } from '~/composables/useStudioPaged'
import type { RankWorkItem, Work } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { workFeedLang } from '~/utils/work-lang'

/** 成片信息流：分类 / 搜索 + 本周热门 + 成片网格。按当前界面对应的投放地区取片（GET /work?lang=、GET /rank/works?lang=） */
const props = withDefaults(defineProps<{
  /** 只看运营精选（GET /work?featured=1），首页用；探索页看全部已发布 */
  featured?: boolean
  /** 是否展示本周热门 */
  hot?: boolean
  title?: string
  /** 探索页顶部已有「探索 / 关注 / 榜单」，不再重复标题 */
  hideTitle?: boolean
  /** 首页场景切换时带上的默认作品分类；空表示全部。用户仍可再点分类改掉 */
  category?: string
}>(), {
  featured: false,
  hot: true,
  title: '',
  hideTitle: false,
  category: '',
})

const { t, locale } = useI18n()
const localePath = useLocalePath()
const toast = useToast()

const ALL_TAG = '全部'
const feedScope = props.featured ? 'featured' : 'all'
const feedLang = computed(() => workFeedLang(locale.value))
const viewSnap = useState(`studio-work-feed-view:${feedScope}`, () => ({
  keyword: '',
  tag: ALL_TAG,
}))
const keyword = ref(viewSnap.value.keyword)
const activeTag = ref(viewSnap.value.tag || ALL_TAG)
const { names: baseTags, load: loadCategories } = useContentCategories('work')
const PAGE_SIZE = 24
let keywordTimer: number | undefined

/** 每种界面语言各留一份列表，切回来先画出这门语言的成片 */
const pagedBags = useState<Record<string, PagedSnap<Work> | null>>(`studio-paged-bags:work-feed:${feedScope}`, () => ({}))
const pagedCache = {
  get value() {
    return pagedBags.value[feedLang.value] ?? null
  },
  set value(next: PagedSnap<Work> | null) {
    pagedBags.value = { ...pagedBags.value, [feedLang.value]: next }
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
} = useStudioPaged<Work>({
  pageSize: PAGE_SIZE,
  cache: pagedCache,
  async fetch(page, pageSize) {
    const q = keyword.value.trim()
    const res = await workApi.feed({
      page,
      page_size: pageSize,
      keyword: q || undefined,
      category: activeTag.value === ALL_TAG ? undefined : activeTag.value,
      lang: feedLang.value,
      featured: props.featured ? 1 : undefined,
    })
    if (!res?.success || !res.data) {
      toast.add({ title: res?.message || t('成片加载失败'), color: 'error', close: false, progress: false, orientation: 'horizontal' })
      return null
    }
    return res.data
  },
})

// ---- 本周热门（GET /rank/works?period=week，API.md 9.2）：只取前 5，不足 3 条不展示 ----
const HOT_LIMIT = 5
const hotSnap = useState(`studio-work-feed-hot:${feedScope}`, () => ({
  lang: '',
  items: [] as RankWorkItem[],
}))
const hotRows = ref<RankWorkItem[]>(hotSnap.value.lang === feedLang.value ? hotSnap.value.items.slice() : [])

function persistView() {
  viewSnap.value = {
    keyword: keyword.value,
    tag: activeTag.value,
  }
  hotSnap.value = { lang: feedLang.value, items: hotRows.value.slice() }
}
const showHot = computed(() => props.hot && hotRows.value.length >= 3)
const heading = computed(() => props.title || t('精选成片'))
const emptyTitle = computed(() => keyword.value.trim()
  ? t('common.shared.noMatch')
  : (props.featured ? t('暂无精选成片') : t('暂无成片')))
const emptyDescription = computed(() => {
  if (keyword.value.trim())
    return t('换个关键词试试')
  return props.featured
    ? t('去探索页看看全部作品。')
    : t('换个分类或关键词试试，也可以去创作台生成新的作品。')
})

async function loadHot() {
  const lang = feedLang.value
  try {
    const res = await rankApi.works('week', lang)
    if (!res?.success || !res.data || feedLang.value !== lang)
      return
    hotRows.value = (res.data.items ?? []).slice(0, HOT_LIMIT)
    persistView()
  }
  catch {
    if (feedLang.value === lang)
      hotRows.value = []
  }
}

/** 分类：后台维护的顺序 + 数据里出现的其它分类 */
const tags = computed(() => {
  const extra = items.value.map(item => item.category).filter(c => c && !baseTags.value.includes(c))
  return [ALL_TAG, ...baseTags.value, ...Array.from(new Set(extra))]
})

function authorName(item: Work) {
  return item.author?.nickname || t('创作者')
}

function authorAvatar(item: Work) {
  return resolveMediaUrl(item.author?.avatar || '')
}

function gotoAuthor(item: Work) {
  if (item.user_id)
    void navigateTo(localePath(`/author/${item.user_id}`))
}

/** 和播放页「查看制作过程」同一判断：作者公开了过程或开源了画布 */
function hasProcess(item: Work) {
  return Boolean((item.show_process && item.canvas_id) || item.open_source === 1)
}

function gotoProcess(item: Work) {
  void navigateTo(localePath(`/process/${item.id}`))
}

function playPreview(event: Event) {
  const video = (event.currentTarget as HTMLElement | null)?.querySelector('video')
  if (!video)
    return
  video.muted = true
  video.playsInline = true
  void video.play().catch(() => {})
}

function stopPreview(event: Event) {
  const video = (event.currentTarget as HTMLElement | null)?.querySelector('video')
  if (!video)
    return
  video.pause()
  video.currentTime = 0
}

watch(() => props.category, (value) => {
  const next = value?.trim() || ALL_TAG
  if (activeTag.value === next)
    return
  activeTag.value = next
})

let restoredTag: string | null = null
let committedTag = activeTag.value
let filterSequence = 0
async function reloadFeed(restoreOnFailure = false) {
  const tag = activeTag.value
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
    if (sequence === filterSequence && success)
      committedTag = tag
    if (sequence === filterSequence && !success && restoreOnFailure && activeTag.value === tag) {
      restoredTag = committedTag
      activeTag.value = committedTag
      persistView()
    }
  }
}

watch(activeTag, (tag) => {
  if (tag === restoredTag) {
    restoredTag = null
    return
  }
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
    void reloadFeed()
  }, 320)
})

onMounted(() => {
  void loadCategories()
  if (props.hot)
    void loadHot()
  void reloadFeed()
})

onBeforeUnmount(() => {
  window.clearTimeout(keywordTimer)
})
</script>

<template>
  <section v-if="showHot" class="show-page__inner studio-hot" :aria-label="t('本周热门')">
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

  <header class="show-toolbar">
    <div class="show-page__inner show-feed-bar">
      <div v-if="!hideTitle" class="show-toolbar__title">
        <h2>{{ heading }}</h2>
      </div>
      <div class="show-feed-bar__filters">
        <div class="show-tags" role="group" :aria-label="t('分类')">
          <button
            v-for="tag in tags"
            :key="tag"
            type="button"
            :class="{ 'is-on': activeTag === tag }"
            :aria-pressed="activeTag === tag"
            @click="activeTag = tag"
          >
            {{ t(tag) }}
          </button>
        </div>
        <div class="show-feed-bar__tools">
          <label class="projects-search">
            <UIcon name="i-lucide-search" class="size-4" />
            <input
              v-model="keyword"
              type="search"
              autocomplete="off"
              :placeholder="t('搜索成片')"
            >
          </label>
        </div>
      </div>
    </div>
  </header>

  <div class="show-page__inner">
    <StudioPaging
      grid-class="show-grid"
      :loading="busy || loading"
      :error="failed"
      :loading-more="loadingMore"
      :has-more="hasMore"
      :count="items.length"
      :empty-title="emptyTitle"
      :empty-description="emptyDescription"
      :load-more="loadMore"
      :hide-refresh-indicator="featured"
      :hide-end="featured"
    >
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
        <NuxtLink
          v-for="item in items"
          :key="item.id"
          :to="localePath(`/watch/${item.id}`)"
          class="show-card"
          @mouseenter="playPreview"
          @mouseleave="stopPreview"
        >
          <div class="show-card__cover">
            <video
              :src="resolveMediaUrl(item.video_url)"
              :poster="resolveMediaUrl(item.cover_url)"
              muted
              loop
              playsinline
              preload="metadata"
            />
            <span v-if="item.open_source === 1" class="show-card__open">
              <UIcon name="i-lucide-git-fork" class="size-3" />
              {{ t('开源') }}<template v-if="item.clone_count"> · {{ item.clone_count }}</template>
            </span>
            <StudioWorkLike :work="item" />
          </div>
          <div class="show-card__meta">
            <span class="show-card__avatar show-card__avatar--link" role="link" :aria-label="t('查看作者主页')" @click.prevent.stop="gotoAuthor(item)">
              <img v-if="authorAvatar(item)" :src="authorAvatar(item)" alt="" class="show-card__avatar-img">
              <template v-else>{{ authorName(item).slice(0, 1) }}</template>
              <span class="canvas-tip canvas-tip--up">{{ t('查看作者主页') }}</span>
            </span>
            <div class="show-card__text">
              <strong>{{ item.title }}</strong>
              <span class="show-card__author-link" role="link" @click.prevent.stop="gotoAuthor(item)">{{ authorName(item) }}</span>
            </div>
            <button
              v-if="hasProcess(item)"
              type="button"
              class="show-card__process"
              :aria-label="t('查看创作过程')"
              @click.prevent.stop="gotoProcess(item)"
            >
              <UIcon name="i-lucide-git-fork" class="size-4" />
              <span class="canvas-tip canvas-tip--up">{{ t('查看创作过程') }}</span>
            </button>
          </div>
        </NuxtLink>
      </div>
    </StudioPaging>
  </div>
</template>
