<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import StudioRankMedal from '~/components/studio/StudioRankMedal.vue'
import rankApi from '~/api/rank'
import workApi from '~/api/work'
import type { RankAuthorItem, RankPeriod, RankSkillItem, RankWorkItem, Skill, Work } from '~/types/creative'
import { formatAssetDuration } from '~/utils/asset-format'
import { formatCount, resolveMediaUrl } from '~/utils/media'
import { createLatestGuard, createRankCache, rankCacheKey } from '~/utils/rank-cache'
import { workFeedLang } from '~/utils/work-lang'

definePageMeta({ layout: 'studio', keepalive: true })

const { t, locale } = useI18n()
const { exploreTabs } = useStudioNav()
const localePath = useLocalePath()
usePageSeo('rank')

const tabs = [
  { id: 'works', title: '作品榜', label: '作品' },
  { id: 'authors', title: '作者榜', label: '作者' },
  { id: 'skills', title: '技能榜', label: '技能' },
] as const
type Tab = typeof tabs[number]['id']
type RankRows = RankWorkItem[] | RankAuthorItem[] | RankSkillItem[]
const tab = ref<Tab>('works')
const period = ref<RankPeriod>('week')
const lang = computed(() => workFeedLang(locale.value))
const rows = ref<RankRows>([])
const loading = ref(true)
const failed = ref(false)
const cache = createRankCache<RankRows>()
const guard = createLatestGuard()
const page = useTemplateRef('page')

const key = computed(() => {
  const base = rankCacheKey(tab.value, period.value)
  return tab.value === 'works' ? `${base}-${lang.value}` : base
})
let displayedKey = ''
async function load() {
  const token = guard.begin()
  const requestKey = key.value
  const cached = cache.get(requestKey)
  failed.value = false
  loading.value = !cached
  if (cached || displayedKey !== requestKey)
    rows.value = cached ?? []
  displayedKey = requestKey
  if (cached)
    return
  try {
    const res = tab.value === 'works'
      ? await rankApi.works(period.value, lang.value)
      : tab.value === 'authors'
        ? await rankApi.authors(period.value)
        : await rankApi.skills(period.value)
    if (!guard.isCurrent(token))
      return
    if (res?.success && res.data) {
      rows.value = res.data.items ?? []
      cache.set(requestKey, rows.value)
    }
    else {
      failed.value = !rows.value.length
    }
  }
  catch {
    if (guard.isCurrent(token))
      failed.value = !rows.value.length
  }
  finally {
    if (guard.isCurrent(token))
      loading.value = false
  }
}

interface Entry {
  id: number
  title: string
  subtitle: string
  link: string
  first: number
  second: number
  work?: Work
  author?: RankAuthorItem
  skill?: Skill
}

const entries = computed<Entry[]>(() => rows.value.map((row) => {
  if ('work' in row) {
    const { work } = row
    return {
      id: work.id, title: work.title, subtitle: work.author?.nickname || t('创作者'),
      link: localePath(`/watch/${work.id}`), first: row.likes_in_period, second: row.views, work,
    }
  }
  if ('skill' in row) {
    const { skill } = row
    return {
      id: skill.id, title: skill.title, subtitle: skill.category ? t(skill.category) : skill.author_name,
      link: localePath(`/skills?skill=${skill.id}`), first: row.calls, second: row.stars, skill,
    }
  }
  return {
    id: row.user_id, title: row.nickname || `#${row.user_id}`,
    subtitle: t('{n} 部作品', { n: row.works }), link: localePath(`/author/${row.user_id}`),
    first: row.likes, second: row.followers, author: row,
  }
}))
const board = computed(() => tabs.find(item => item.id === tab.value)!)
const metrics = computed(() => [
  tab.value === 'skills' ? { label: t('调用数'), icon: 'i-lucide-zap' } : { label: t('获赞'), icon: 'i-lucide-heart' },
  tab.value === 'skills' ? { label: t('收藏'), icon: 'i-lucide-star' }
    : tab.value === 'authors' ? { label: t('粉丝'), icon: 'i-lucide-users-round' } : { label: t('浏览'), icon: 'i-lucide-play' },
])
const updateHint = computed(() => period.value === 'week' ? t('按近 7 天数据统计，每小时更新') : t('按近 30 天数据统计，每小时更新'))

// 桌面端右侧是完整榜单，悬停或键盘聚焦可换左侧预览。单栏时榜首独立展示。
const stacked = useMediaQuery('(max-width: 1099px)')
const selected = ref(0)
const index = computed(() => !stacked.value && entries.value[selected.value] ? selected.value : 0)
const active = computed(() => entries.value[index.value])
const hasProcess = computed(() => {
  const work = active.value?.work
  return work && ((work.show_process && work.canvas_id) || work.open_source === 1)
})
let previewTimer: ReturnType<typeof setTimeout> | undefined
function cancelPreview() {
  clearTimeout(previewTimer)
}

function preview(i: number, event?: PointerEvent) {
  if (stacked.value || (event && event.pointerType !== 'mouse'))
    return
  cancelPreview()
  if (event)
    previewTimer = setTimeout(() => { selected.value = i }, 160)
  else
    selected.value = i
}

function step(delta: number) {
  const length = entries.value.length
  preview((index.value + delta + length) % length)
  page.value?.querySelectorAll('.rank-line')[selected.value]?.scrollIntoView({ block: 'nearest' })
}

// 作者榜只返回昵称与统计，预览时再取公开作品，不逐行请求作者主页。
const creatorShots = ref<Record<number, Work | null>>({})
const authorId = computed(() => active.value?.author?.user_id)
const creatorShot = computed(() => authorId.value ? creatorShots.value[authorId.value] : null)
const { change, metrics: workMetrics } = useWorkChanges()
watch([authorId, change], ([id], _, onCleanup) => {
  let cancelled = false
  if (!id || id in creatorShots.value)
    return
  const timer = setTimeout(async () => {
    try {
      const res = await workApi.feed({ user_id: id, page: 1, page_size: 1 })
      if (!cancelled && res?.success)
        creatorShots.value[id] = res.data?.items?.[0] ?? null
    }
    catch {
      // 预览失败时仍显示作者名、首字头像和完整榜单。
    }
  }, 180)
  onCleanup(() => {
    cancelled = true
    clearTimeout(timer)
  })
})

function syncFollow(author: RankAuthorItem, following: boolean, followers: number) {
  author.is_following = following
  author.followers = followers
  const other = cache.get(rankCacheKey('authors', period.value === 'week' ? 'month' : 'week'))
  const match = other?.find(row => 'user_id' in row && row.user_id === author.user_id)
  if (match && 'user_id' in match) {
    match.is_following = following
    match.followers = followers
  }
}

watch(change, (event) => {
  cache.clear()
  creatorShots.value = {}
  const hidden = hiddenWorkId(event)
  if (hidden && tab.value === 'works')
    rows.value = (rows.value as RankWorkItem[]).filter(row => row.work.id !== hidden)
  if (tab.value !== 'skills') void load()
}, { flush: 'sync' })

watch([useSkillChanges(), useState('studio-follow-rev', () => 0)], () => {
  cache.clear()
  if (loading.value) void load()
})
watch(workMetrics, (patch) => {
  if (!patch || !('liked' in patch)) return
  cache.clear()
  if (loading.value && tab.value !== 'skills') void load()
})

watch(key, () => {
  cancelPreview()
  selected.value = 0
  page.value?.closest('.studio-content')?.scrollTo({ top: 0 })
  void load()
})
let firstActivation = true
onMounted(() => { void load() })
onActivated(() => {
  if (!firstActivation)
    void load()
  firstActivation = false
})
onDeactivated(cancelPreview)
onBeforeUnmount(cancelPreview)
</script>

<template>
  <section ref="page" class="show-page rank-page">
    <div class="show-sticky">
      <div class="show-tabs-bar">
        <div class="show-page__inner show-tabs-bar__row">
          <h1 class="sr-only">{{ t('榜单') }}</h1>
          <StudioSectionTabs :items="exploreTabs" :label="t('探索')" />
        </div>
      </div>
      <div class="show-toolbar rank-toolbar">
        <div class="show-page__inner rank-filters">
          <div class="show-tags show-tags--scroll" role="group" :aria-label="t('榜单')">
            <button
              v-for="item in tabs" :key="item.id" type="button"
              :aria-pressed="tab === item.id" :class="{ 'is-on': tab === item.id }"
              @click="tab = item.id"
            >
              {{ t(item.title) }}
            </button>
          </div>
          <span class="rank-hint"><UIcon name="i-lucide-clock-3" class="size-3.5" />{{ updateHint }}</span>
          <div class="rank-period" role="group" :aria-label="updateHint">
            <button type="button" :aria-pressed="period === 'week'" @click="period = 'week'">{{ t('周') }}</button>
            <button type="button" :aria-pressed="period === 'month'" @click="period = 'month'">{{ t('月') }}</button>
          </div>
        </div>
      </div>
    </div>

    <div class="show-page__inner" :aria-busy="loading">
      <div v-if="loading && !active" class="rank-board" aria-hidden="true">
        <USkeleton class="rank-poster" />
        <div class="rank-chart">
          <USkeleton class="mb-3 h-5 w-28" />
          <div v-for="i in 7" :key="i" class="rank-line">
            <USkeleton class="size-5" />
            <USkeleton class="rank-thumb" />
            <div><USkeleton class="h-4 w-3/4" /><USkeleton class="mt-2 h-3 w-1/3" /></div>
          </div>
        </div>
      </div>
      <StudioEmpty v-else-if="failed" :title="t('加载失败，请稍后重试')">
        <button type="button" class="plan-btn plan-btn--solid" @click="load()">{{ t('重试') }}</button>
      </StudioEmpty>
      <div v-else-if="!active" class="rank-empty">
        <StudioRankMedal />
        <h2>{{ t('榜单还在统计中') }}</h2>
        <p>{{ t('有足够的数据后这里会显示排名，先去创作或看看成片吧。') }}</p>
        <NuxtLink :to="localePath('/explore')" class="plan-btn plan-btn--solid">{{ t('去逛逛成片') }}</NuxtLink>
      </div>

      <div v-else class="rank-board" :class="{ 'is-single': entries.length === 1 }">
        <article class="rank-poster" :data-rank="index + 1">
          <NuxtLink :key="active.link" :to="active.link" class="rank-art" tabindex="-1" :aria-label="active.title">
            <StudioWorkCover v-if="active.work" :work="active.work" />
            <StudioCoverImage
              v-else-if="active.skill?.cover_url || creatorShot?.cover_url"
              :src="resolveMediaUrl(active.skill?.cover_url || creatorShot?.cover_url || '')" alt=""
            />
            <span v-else-if="active.author" class="rank-monogram">{{ active.title.slice(0, 1) }}</span>
            <UIcon v-else name="i-lucide-sparkles" class="size-14" />
          </NuxtLink>
          <div class="rank-poster__top">
            <StudioRankMedal :rank="index + 1" />
            <div v-if="!stacked && entries.length > 1" class="rank-step">
              <button type="button" :aria-label="t('上一张')" @click="step(-1)"><UIcon name="i-lucide-chevron-left" /></button>
              <button type="button" :aria-label="t('下一张')" @click="step(1)"><UIcon name="i-lucide-chevron-right" /></button>
            </div>
          </div>
          <div class="rank-copy">
            <div class="rank-byline">
              <NuxtLink v-if="active.work?.user_id" :to="localePath(`/author/${active.work.user_id}`)">
                <img v-if="active.work.author?.avatar" :src="resolveMediaUrl(active.work.author.avatar)" alt="">
                {{ active.subtitle }}
              </NuxtLink>
              <span v-else>{{ active.subtitle }}</span>
              <span v-if="active.work?.category">{{ t(active.work.category) }}</span>
              <span v-if="active.work?.duration">{{ formatAssetDuration(active.work.duration) }}</span>
            </div>
            <h2 :title="active.title">{{ active.title }}</h2>
            <p v-if="active.skill?.description" class="rank-description">{{ active.skill.description }}</p>
            <div class="rank-numbers">
              <span v-for="(metric, i) in metrics" :key="metric.icon">
                <UIcon :name="metric.icon" />{{ metric.label }} {{ formatCount(i === 0 ? active.first : active.second) }}
              </span>
            </div>
            <div class="rank-actions">
              <NuxtLink :to="active.link">
                <UIcon :name="active.work ? 'i-lucide-play' : 'i-lucide-arrow-up-right'" />
                {{ active.work ? t('播放') : active.author ? t('查看作者主页') : t('查看') }}
              </NuxtLink>
              <NuxtLink v-if="hasProcess" :to="localePath(`/process/${active.id}`)">
                <UIcon name="i-lucide-workflow" />{{ t('查看创作过程') }}
              </NuxtLink>
              <StudioFollowButton
                v-if="active.author && (stacked || entries.length === 1)" :key="active.id"
                :author-id="active.id" :name="active.title" :following="active.author.is_following"
                :followers="active.author.followers" size="compact"
                @change="(on, followers) => active?.author && syncFollow(active.author, on, followers)"
              />
            </div>
          </div>
        </article>

        <div v-if="entries.length > 1" class="rank-chart" :class="{ 'is-people': tab === 'authors' }">
          <div class="rank-heading" aria-hidden="true">
            <span>{{ t('名次') }}</span>
            <span>{{ t(board.label) }}</span>
            <span v-for="metric in metrics" :key="metric.icon">{{ metric.label }}</span>
          </div>
          <ol>
            <li
              v-for="(entry, i) in entries" :key="entry.link"
              class="rank-line" :class="{ 'is-current': index === i }" :data-rank="i + 1"
              @pointerenter="preview(i, $event)" @pointerleave="cancelPreview"
              @focusin="preview(i)"
            >
              <span class="rank-place">{{ String(i + 1).padStart(2, '0') }}</span>
              <span v-if="entry.author" class="rank-avatar">
                <img v-if="creatorShots[entry.id]?.author?.avatar" :src="resolveMediaUrl(creatorShots[entry.id]?.author?.avatar || '')" alt="">
                <template v-else>{{ entry.title.slice(0, 1) }}</template>
              </span>
              <span v-else class="rank-thumb">
                <StudioCoverImage
                  v-if="entry.work?.cover_url || entry.skill?.cover_url"
                  :src="resolveMediaUrl(entry.work?.cover_url || entry.skill?.cover_url || '')" alt=""
                />
                <UIcon v-else :name="entry.work ? 'i-lucide-clapperboard' : 'i-lucide-sparkles'" />
              </span>
              <NuxtLink class="rank-link" :to="entry.link" :title="entry.title">
                <b>{{ entry.title }}</b>
                <small>{{ entry.subtitle }}</small>
              </NuxtLink>
              <div class="rank-values">
                <span v-for="(metric, n) in metrics" :key="metric.icon" :title="metric.label">
                  <UIcon :name="metric.icon" /><span class="sr-only">{{ metric.label }}</span>
                  {{ formatCount(n === 0 ? entry.first : entry.second) }}
                </span>
              </div>
              <StudioFollowButton
                v-if="entry.author" :author-id="entry.id" :name="entry.title"
                :following="entry.author.is_following" :followers="entry.author.followers" size="mini"
                @change="(on, followers) => entry.author && syncFollow(entry.author, on, followers)"
              />
            </li>
          </ol>
        </div>
      </div>
    </div>
  </section>
</template>

<style>
@import '~/assets/css/studio-parts/growth-pages.css';
</style>
