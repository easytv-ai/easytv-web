<script setup lang="ts">
import followApi from '~/api/follow'
import { useStudioPaged } from '~/composables/useStudioPaged'
import type { FollowedAuthor, Work } from '~/types/creative'
import { formatCount, resolveMediaUrl } from '~/utils/media'
import FollowingDiscovery from '~/components/studio/FollowingDiscovery.vue'

definePageMeta({
  layout: 'studio',
  middleware: 'auth',
  keepalive: true,
})

const { t } = useI18n()
const { exploreTabs } = useStudioNav()
const localePath = useLocalePath()
useHead(() => ({ title: t('关注') }))

// 动态按发布时间独立翻页，名单也保留还没有发布作品的作者。
const feed = useStudioPaged<Work>({
  pageSize: 12,
  async fetch(page, page_size) {
    const res = await followApi.following({ page, page_size }).catch(() => null)
    return res?.success ? res.data : null
  },
})
const authorsMoreFailed = ref(false)
const authors = useStudioPaged<FollowedAuthor>({
  pageSize: 20,
  async fetch(page, page_size) {
    const res = await followApi.authors({ page, page_size }).catch(() => null)
    authorsMoreFailed.value = page > 1 && !res?.data
    return res?.success ? res.data : null
  },
})
const { items: works } = feed
const { items: creators, total } = authors
const showRoster = computed(() => authors.busy.value || authors.failed.value || creators.value.length > 0)
const showDiscovery = computed(() => feed.loaded.value && !works.value.length && !feed.failed.value
  && authors.loaded.value && !authors.failed.value && !feed.loading.value && !authors.loading.value)
const avatars = computed(() => {
  const urls = new Map<number, string>()
  for (const work of works.value) {
    if (work.author?.avatar)
      urls.set(work.user_id, resolveMediaUrl(work.author.avatar))
  }
  return urls
})

// 续页失败时暂停自动触底，等用户重试，避免连续请求同一页。
const moreFailed = ref(false)
async function moreWorks() {
  const page = feed.page.value
  await feed.loadMore()
  moreFailed.value = feed.hasMore.value && page === feed.page.value && !feed.loading.value
}

function refresh() {
  moreFailed.value = false
  void authors.reload()
  void feed.reload()
}

function updateAuthor(author: FollowedAuthor, following: boolean, followers: number) {
  author.is_following = following
  author.followers = followers
}

function unfollow(id: number) {
  // 服务端确认后才移除。续页按剩余条数校准，避免漏掉前移的作者。
  authors.removeById(id)
  for (const work of works.value) {
    if (work.user_id === id)
      feed.removeById(work.id)
  }
  if ((authors.hasMore.value && !creators.value.length) || authors.loading.value || authors.loadingMore.value)
    void authors.reload()
  if (feed.hasMore.value || feed.loading.value || feed.loadingMore.value || feed.failed.value) {
    moreFailed.value = false
    void feed.reload()
  }
}

onMounted(refresh)
onActivated(() => {
  // 从作者主页回来同步关注变化，避免初次挂载重复请求。
  if (authors.loaded.value || authors.failed.value)
    refresh()
})
</script>

<template>
  <section class="show-page follow-page">
    <div class="show-tabs-bar">
      <div class="show-page__inner show-tabs-bar__row">
        <h1 class="sr-only">{{ t('关注') }}</h1>
        <StudioSectionTabs :items="exploreTabs" :label="t('探索')" />
      </div>
    </div>

    <div class="show-page__inner">
      <div class="following-layout" :class="{ 'has-roster': showRoster, 'has-works': works.length }">
        <section class="following-stream">
          <h2 v-if="works.length">{{ t('studio.following.latest') }}</h2>
          <StudioPaging
            grid-class="following-skeleton"
            hide-end
            hide-refresh-indicator
            :loading="feed.busy.value || (authors.busy.value && !works.length)"
            :error="feed.failed.value"
            :loading-more="feed.loadingMore.value"
            :has-more="feed.hasMore.value && !moreFailed && !feed.loading.value"
            :count="works.length"
            :load-more="moreWorks"
          >
            <template #skeleton>
              <USkeleton class="banner-skeleton" />
            </template>
            <template #error>
              <div class="following-retry">
                {{ t('成片加载失败') }}
                <button type="button" :disabled="feed.loading.value" @click="feed.reload()">{{ t('重试') }}</button>
              </div>
            </template>
            <template #empty>
              <section class="follow-intro">
                <h2>{{ showRoster ? t('studio.following.feed') : t('还没有关注的作者') }}</h2>
                <p>{{ showRoster ? t('studio.following.emptyFeed') : t('在成片列表里点头像进作者主页，关注后新作会出现在这里。') }}</p>
                <NuxtLink :to="localePath('/explore')">
                  {{ t('去逛逛成片') }}
                  <UIcon name="i-lucide-arrow-up-right" class="size-4" />
                </NuxtLink>
              </section>
            </template>
            <div class="following-grid">
              <StudioWorkCard v-for="work in works" :key="work.id" :work="work" />
            </div>
            <div v-if="moreFailed" class="following-retry">
              {{ t('成片加载失败') }}
              <button type="button" :disabled="feed.loadingMore.value" @click="moreWorks">{{ t('重试') }}</button>
            </div>
          </StudioPaging>
        </section>

        <aside v-if="showRoster" class="roster" :class="{ 'is-single': total === 1 }">
          <h2>{{ t('studio.following.creators') }} <span v-if="total">{{ total }}</span></h2>
          <USkeleton v-if="authors.busy.value" class="roster-skeleton" />
          <div v-else-if="authors.failed.value" class="following-retry">
            {{ t('加载失败，请稍后重试') }}
            <button type="button" :disabled="authors.loading.value" @click="authors.reload()">{{ t('重试') }}</button>
          </div>
          <div v-else class="roster-list">
            <div v-for="row in creators" :key="row.id" class="creator">
              <NuxtLink :to="localePath(`/author/${row.id}`)" class="creator-link" :title="t('查看作者主页')">
                <span class="creator-avatar">
                  <img v-if="avatars.has(row.id)" :src="avatars.get(row.id)" alt="" loading="lazy">
                  <template v-else>{{ (row.nickname || '#').slice(0, 1) }}</template>
                </span>
                <span class="creator-info">
                  <strong>
                    <span>{{ row.nickname || `#${row.id}` }}</span>
                    <UIcon name="i-lucide-arrow-up-right" class="size-4" />
                  </strong>
                  <small>
                    <template v-if="total === 1 || row.works">{{ t('{n} 部作品', { n: row.works }) }} · </template>
                    {{ t('{n} 位粉丝', { n: formatCount(row.followers) }) }}
                  </small>
                </span>
              </NuxtLink>
              <StudioFollowButton
                :author-id="row.id"
                :name="row.nickname"
                :following="row.is_following"
                :followers="row.followers"
                :size="total === 1 ? 'compact' : 'mini'"
                @change="(on, followers) => updateAuthor(row, on, followers)"
                @unfollowed="unfollow(row.id)"
              />
            </div>
            <button
              v-if="authors.hasMore.value"
              type="button"
              class="roster-more"
              :disabled="authors.loadingMore.value"
              @click="authors.loadMore()"
            >
              {{ authors.loadingMore.value ? t('加载中…') : authorsMoreFailed ? t('重试') : t('加载更多') }}
            </button>
          </div>
        </aside>
      </div>

      <FollowingDiscovery v-if="showDiscovery" :creators="creators" @followed="refresh" />
    </div>
  </section>
</template>

<style>
@import '~/assets/css/studio-parts/growth-pages.css';
</style>

<style scoped>
.follow-page > .show-page__inner { container-type: inline-size; }
.following-layout {
  --panel-height: clamp(260px, 27cqw, 344px);
  --panel-radius: 18px;
  display: grid;
  gap: clamp(16px, 2cqw, 28px);
}
.has-roster { grid-template-columns: minmax(0, 1fr) clamp(264px, 29cqw, 350px); }
.following-stream, .roster, .creator-info { min-width: 0; }
.following-stream > h2 { margin: 0 0 16px; font-size: 20px; font-weight: 700; }
.following-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 26px 18px;
}
.follow-intro, .banner-skeleton {
  min-height: var(--panel-height);
  border-radius: var(--panel-radius);
}
.follow-intro {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  padding: clamp(26px, 3.6cqw, 54px);
  background: linear-gradient(90deg, rgb(6 15 19 / 76%), rgb(13 20 24 / 49%) 48%, transparent 76%),
    var(--color-neutral-900) url('/images/create/dusk.webp') 82% 32% / cover;
  color: var(--color-white);
}
.follow-intro h2 {
  margin: 0;
  max-width: 75%;
  font-size: clamp(26px, 3.4cqw, 44px);
  font-weight: 720;
  line-height: 1.2;
  text-wrap: balance;
}
.follow-intro p {
  margin: 10px 0 24px;
  max-width: min(64%, 420px);
  text-wrap: balance;
  font-size: 14px;
  line-height: 1.7;
  color: rgb(255 255 255 / 88%);
}
.follow-intro a {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 0 18px;
  height: 40px;
  border-radius: 999px;
  background: var(--color-white);
  color: var(--color-zinc-900);
  font-size: 14px;
  font-weight: 620;
}
.follow-intro a:hover { background: var(--color-zinc-100); }
.roster {
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: var(--panel-height);
  padding: 18px;
  border: 1px solid var(--st-border);
  border-radius: var(--panel-radius);
  background: var(--st-card);
}
.has-works .roster {
  position: sticky;
  top: var(--discover-head);
  height: auto;
  max-height: max(260px, calc(100dvh - var(--discover-head) - 96px));
  align-self: start;
}
.has-works .roster.is-single { min-height: var(--panel-height); }
.roster h2 {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  font-size: 16px;
  line-height: 1.4;
  font-weight: 680;
}
.roster h2 span { color: var(--st-muted); font-size: 14px; font-weight: 500; }
.roster-list {
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.roster-skeleton { flex: 1; border-radius: 12px; }
.creator, .creator-link {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.creator { padding: 10px 0; justify-content: space-between; }
.creator + .creator { border-top: 1px solid var(--st-border); }
.creator-avatar {
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--color-amber-700) 16%, var(--st-card));
  color: color-mix(in srgb, var(--color-amber-700) 55%, var(--st-text));
  border-radius: 50%;
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  font-size: 16px;
  font-weight: 650;
}
.creator-avatar img { border-radius: inherit; width: 100%; height: 100%; object-fit: cover; }
.creator-info strong { display: flex; gap: 4px; align-items: center; font-size: 14px; font-weight: 630; }
.creator-info strong > span:first-child, .creator-info small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.creator-info strong > :last-child { display: none; flex-shrink: 0; color: var(--st-muted); }
.creator-info small { margin-top: 4px; font-size: 12px; color: var(--st-text-soft); }
.creator-link:hover strong { text-decoration: underline; }
.roster-more { width: 100%; padding: 10px; color: var(--st-text-soft); font-size: 13px; }
.roster-more:hover { color: var(--st-text); }
.following-retry {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  min-height: 100px;
  color: var(--st-text-soft);
}
.following-retry button { color: var(--st-text); text-decoration: underline; }
@container (min-width: 1150px) {
  .following-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (width > 740px) {
  .is-single .roster-list { display: grid; align-items: center; grid-template-columns: minmax(0, 1fr); }
  .is-single .creator, .is-single .creator-link { flex-direction: column; gap: 14px; max-width: 100%; }
  .is-single .creator { padding: 6px 0; }
  .is-single .creator-avatar {
    width: 60px;
    height: 60px;
    font-size: 24px;
    outline: 1px solid var(--st-border);
    outline-offset: 3px;
  }
  .is-single .creator-info { max-width: 100%; text-align: center; }
  .is-single .creator-info strong { justify-content: center; font-size: 16px; }
  .is-single .creator-info strong > :last-child { display: block; }
  .is-single .creator-info small { font-size: 13px; }
}
@container (max-width: 740px) {
  .following-layout { --panel-height: 214px; --panel-radius: 14px; grid-template-columns: minmax(0, 1fr); }
  .following-grid { gap: 20px 12px; }
  .follow-intro { padding: 22px; background-position: 78% 33%; }
  .follow-intro h2 { font-size: 24px; }
  .follow-intro p { font-size: 13px; margin: 8px 0 18px; }
  .follow-intro a { height: 36px; padding-inline: 14px; font-size: 13px; }
  .roster, .has-works .roster {
    position: static;
    align-self: stretch;
    height: auto;
    padding: 14px;
    gap: 10px;
  }
  .has-works .roster { grid-row: 1; }
  .has-works .roster.is-single { min-height: 0; }
  .roster h2 { font-size: 14px; }
  .roster-list {
    --visible-creators: 3;
    display: flex;
    overflow-x: auto;
    gap: 10px;
    scroll-snap-type: x mandatory;
  }
  .creator { flex: 1; padding: 0; }
  .creator + .creator { border: 0; }
  .roster:not(.is-single) .creator {
    flex: 1 0 calc((100% + 10px) / var(--visible-creators) - 10px);
    scroll-snap-align: start;
  }
  .roster:not(.is-single) :is(.creator, .creator-link) { flex-direction: column; gap: 6px; }
  .roster:not(.is-single) :is(.creator-link, .creator-info) { max-width: 100%; }
  .roster:not(.is-single) .creator-info strong { font-size: 13px; }
  .roster:not(.is-single) .creator-info small { display: none; }
  .roster-more { flex-shrink: 0; width: auto; }
  .following-stream > h2 { font-size: 17px; margin-bottom: 12px; }
}
</style>
