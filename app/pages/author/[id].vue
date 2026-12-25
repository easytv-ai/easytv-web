<script setup lang="ts">
import workApi from '~/api/work'
import type { AuthorProfile, Work } from '~/types/creative'
import type { ShareAuthor } from '~/components/studio/StudioShareModal.vue'
import { formatCount, resolveMediaUrl } from '~/utils/media'

const { t } = useI18n()

/**
 * 作者主页：GET /author/:id + GET /work?user_id=，匿名可看；
 * 本人额外有赞过（GET /user/work/likes），仅自己可见。
 */
definePageMeta({
  layout: 'studio',
})

type Tab = 'published' | 'likes'

const route = useRoute()
const localePath = useLocalePath()
const { user } = useAuth()
const { openSettings } = useSettingsModal()

const authorId = computed(() => Number(Array.isArray(route.params.id) ? route.params.id[0] : route.params.id) || 0)
const profile = ref<AuthorProfile | null>(null)
const error = ref('')
const PAGE_SIZE = 24
const profileLoading = ref(true)
const tab = ref<Tab>('published')

const published = useStudioPaged<Work>({
  pageSize: PAGE_SIZE,
  async fetch(page, pageSize) {
    const res = await workApi.feed({ user_id: authorId.value, page, page_size: pageSize })
    if (!res?.success || !res.data)
      return null
    return res.data
  },
})

const likes = useStudioPaged<Work>({
  pageSize: PAGE_SIZE,
  async fetch(page, pageSize) {
    const res = await workApi.likes({ page, page_size: pageSize })
    if (!res?.success || !res.data)
      return null
    return res.data
  },
})

const lists = { published, likes }

const name = computed(() => profile.value?.nickname || t('创作者'))
const mine = computed(() => Boolean(profile.value?.mine))
const avatar = computed(() => (mine.value && user.value?.avatar) ? String(user.value.avatar) : profile.value?.avatar || '')
/** 关注按钮只对别人的主页显示（后端 mine 为真时隐藏） */
const canFollow = computed(() => !!profile.value && !mine.value && authorId.value > 0)
const current = computed(() => lists[tab.value])

const followListOpen = ref(false)

const stats = computed(() => {
  const p = profile.value
  if (!p)
    return []
  return [
    { key: 'followers', label: t('粉丝'), value: p.followers ?? 0, open: false },
    { key: 'following', label: t('关注'), value: p.following_count ?? 0, open: mine.value },
    { key: 'likes', label: t('获赞'), value: p.like_total, open: false },
    { key: 'views', label: t('播放'), value: p.view_total, open: false },
  ]
})

function openFollowList() {
  followListOpen.value = true
}

function onStatClick(event: Event, open: boolean) {
  if (!open)
    return
  ;(event.currentTarget as HTMLElement | null)?.blur()
  openFollowList()
}

function onFollowingCount(delta: number) {
  if (!profile.value)
    return
  profile.value = {
    ...profile.value,
    following_count: Math.max(0, (profile.value.following_count ?? 0) + delta),
  }
}

function onFollowChange(following: boolean, followers: number) {
  if (!profile.value)
    return
  profile.value = { ...profile.value, is_following: following, followers }
}

useHead({
  title: computed(() => profile.value ? t('{name} 的作品', { name: profile.value.nickname }) : t('作者主页')),
})
useSeoMeta({
  description: computed(() => profile.value ? t('{name} 在 EasyTV 发布了 {n} 部作品', { name: profile.value.nickname, n: profile.value.work_count }) : ''),
})

function fmtDate(ts: number) {
  if (!ts)
    return ''
  const d = new Date(ts * 1000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

let profileRequest = 0
async function loadProfile() {
  const request = ++profileRequest
  const res = await workApi.author(authorId.value)
  if (request !== profileRequest)
    return
  if (!res?.success || !res.data) {
    if (!profile.value)
      error.value = res?.message || t('作者不存在')
    return
  }
  error.value = ''
  profile.value = res.data
}

function selectTab(next: Tab) {
  if (tab.value === next)
    return
  tab.value = next
  const list = lists[next]
  if (!list.loaded.value)
    void list.reload()
}

const shareOpen = ref(false)
const shareAuthor = computed<ShareAuthor | null>(() => {
  const p = profile.value
  if (!p)
    return null
  return {
    id: p.id,
    nickname: name.value,
    workCount: p.work_count,
    followers: p.followers ?? 0,
    cover: published.items.value[0]?.cover_url,
    avatar: avatar.value,
  }
})

// 管理弹窗删除或上下架作品时，主页仍挂载着，已打开过的赞过列表也需要同步。
const { change, metrics } = useWorkChanges()
watch(change, (event) => {
  if (!mine.value && String(user.value?.id) !== String(authorId.value))
    return
  const hidden = hiddenWorkId(event)
  if (hidden) {
    published.removeById(hidden)
    likes.removeById(hidden)
  }
  void loadProfile()
  void published.reload()
  if (likes.loaded.value || likes.loading.value)
    void likes.reload()
})

watch(metrics, (patch) => {
  if (!patch) return
  const work = published.items.value.find(row => row.id === patch.id)
  if (work) {
    Object.assign(work, patch)
    if ('liked' in patch) void loadProfile()
  }
  if (!mine.value || !('liked' in patch)) return
  if (!patch.liked)
    likes.removeById(patch.id)
  if (likes.loading.value || likes.loadingMore.value || (likes.loaded.value && patch.liked))
    void likes.reload()
})

onMounted(async () => {
  profileLoading.value = true
  await Promise.all([loadProfile(), published.reload()])
  profileLoading.value = false
})

const previewingId = ref(0)
function playPreview(item: Work) {
  previewingId.value = item.id
}
function stopPreview() {
  previewingId.value = 0
}
</script>

<template>
  <section class="author-page">
    <StudioBack v-if="error" fallback="/explore" />
    <div v-if="error" class="asset-picker__empty author-page__error">
      <UIcon name="i-lucide-user-x" class="size-8" />
      {{ error }}
    </div>
    <div v-else class="author-layout">
      <aside class="author-side" :aria-busy="!profile && profileLoading">
        <template v-if="profile">
          <div class="author-side__id">
            <span class="author-side__avatar" aria-hidden="true">
              <StudioAvatar :src="avatar" :name="name" />
            </span>
            <div class="author-side__name">
              <h1 :title="name">{{ name }}</h1>
              <p>{{ t('{time} 加入 EasyTV', { time: fmtDate(profile.joined_at) }) }}</p>
            </div>
          </div>
          <div class="author-side__stats">
            <component
              :is="s.open ? 'button' : 'div'"
              v-for="s in stats"
              :key="s.key"
              :type="s.open ? 'button' : undefined"
              class="author-side__stat"
              :class="{ 'is-btn': s.open }"
              :title="s.value.toLocaleString()"
              @click="onStatClick($event, s.open)"
            >
              <strong>{{ formatCount(s.value) }}</strong>
              <span>{{ s.label }}</span>
            </component>
          </div>
          <div class="author-side__actions">
            <ClientOnly>
              <StudioFollowButton
                v-if="canFollow"
                :author-id="authorId"
                :name="name"
                :following="!!profile.is_following"
                :followers="profile.followers ?? 0"
                @change="onFollowChange"
              />
            </ClientOnly>
            <button v-if="mine" type="button" class="author-side__btn" @click="openSettings('profile')">
              <UIcon name="i-lucide-user-pen" class="size-4" />
              {{ t('author.editProfile') }}
            </button>
            <button type="button" class="author-side__btn" @click="shareOpen = true">
              <UIcon name="i-lucide-share-2" class="size-4" />
              {{ t('author.share') }}
            </button>
          </div>
          <button v-if="mine" type="button" class="author-side__link" @click="openSettings('works')">
            <i class="author-side__link-icon"><UIcon name="i-lucide-layout-list" class="size-4" /></i>
            <span class="author-side__link-text">
              <strong>{{ t('管理我的作品') }}</strong>
              <small>{{ t('author.manageHint') }}</small>
            </span>
            <UIcon name="i-lucide-chevron-right" class="author-side__link-arrow size-4" />
          </button>
        </template>
        <template v-else-if="profileLoading">
          <div class="author-side__id" aria-hidden="true">
            <USkeleton class="size-16 shrink-0 rounded-full" />
            <div class="author-side__name">
              <USkeleton class="h-4 w-28" />
              <USkeleton class="mt-2 h-3 w-24" />
            </div>
          </div>
          <div class="author-side__stats" aria-hidden="true">
            <div v-for="n in 4" :key="n" class="author-side__stat">
              <USkeleton class="my-1 h-4 w-8" />
              <USkeleton class="my-0.5 h-3.5 w-6" />
            </div>
          </div>
          <div class="author-side__actions" aria-hidden="true">
            <USkeleton v-for="n in 2" :key="n" class="h-9 w-20 rounded-[10px]" />
          </div>
        </template>
      </aside>

      <div class="author-main">
        <nav class="author-tabs" :aria-label="t('作品')">
          <StudioBack fallback="/explore" variant="icon" />
          <button type="button" :class="{ 'is-on': tab === 'published' }" @click="selectTab('published')">
            {{ t('author.published') }}
            <small v-if="profile">{{ profile.work_count }}</small>
          </button>
          <button
            v-if="mine"
            type="button"
            :class="{ 'is-on': tab === 'likes' }"
            :title="t('author.onlyMe')"
            @click="selectTab('likes')"
          >
            {{ t('author.likes') }}
            <UIcon name="i-lucide-lock" class="size-3.5" />
          </button>
        </nav>

        <StudioPaging
          :key="tab"
          grid-class="show-grid"
          :loading="current.busy.value"
          :error="current.failed.value"
          :loading-more="current.loadingMore.value"
          :has-more="current.hasMore.value"
          :count="current.items.value.length"
          :load-more="current.loadMore"
        >
          <template #skeleton>
            <article v-for="n in 8" :key="n" class="show-card show-card--skeleton">
              <USkeleton class="show-card__cover" />
              <div class="show-card__meta">
                <div class="show-card__text">
                  <USkeleton class="h-3.5 w-32" />
                  <USkeleton class="mt-1.5 h-3 w-24" />
                </div>
              </div>
            </article>
          </template>
          <template #empty>
            <StudioEmpty
              v-if="tab === 'likes'"
              :title="t('author.likesEmpty')"
              :description="t('author.likesEmptyHint')"
            >
              <NuxtLink :to="localePath('/explore')" class="plan-btn plan-btn--solid">{{ t('去逛逛成片') }}</NuxtLink>
            </StudioEmpty>
            <StudioEmpty
              v-else-if="mine"
              :title="t('还没有公开作品')"
              :description="t('author.mineEmptyHint')"
            >
              <NuxtLink :to="localePath('/create')" class="plan-btn plan-btn--solid">{{ t('开始创作') }}</NuxtLink>
            </StudioEmpty>
            <StudioEmpty
              v-else
              :title="t('还没有公开作品')"
              :description="t('作者发布作品后会显示在这里。')"
            />
          </template>

          <div class="show-grid">
            <NuxtLink
              v-for="item in current.items.value"
              :key="item.id"
              :to="localePath(`/watch/${item.id}`)"
              class="show-card"
              @mouseenter="playPreview(item)"
              @mouseleave="stopPreview"
            >
              <div class="show-card__cover">
                <img
                  v-if="item.cover_url"
                  :src="resolveMediaUrl(item.cover_url)"
                  :alt="item.title"
                  loading="lazy"
                  decoding="async"
                >
                <video
                  v-if="item.video_url && (previewingId === item.id || !item.cover_url)"
                  :src="resolveMediaUrl(item.video_url)"
                  :poster="item.cover_url ? resolveMediaUrl(item.cover_url) : undefined"
                  muted
                  loop
                  playsinline
                  :preload="previewingId === item.id ? 'auto' : 'metadata'"
                  :autoplay="previewingId === item.id"
                />
                <i class="show-card__play" aria-hidden="true">
                  <span><UIcon name="i-lucide-play" class="size-5" /></span>
                </i>
                <span v-if="item.open_source === 1" class="show-card__open">
                  <UIcon name="i-lucide-git-fork" class="size-3" />
                  {{ t('开源') }}<template v-if="item.clone_count"> · {{ item.clone_count }}</template>
                </span>
                <StudioWorkLike :work="item" />
              </div>
              <div class="show-card__meta">
                <div class="show-card__text">
                  <strong>{{ item.title }}</strong>
                  <span v-if="tab === 'likes'">{{ item.author?.nickname || t('创作者') }}</span>
                  <span v-else>{{ item.category ? t(item.category) : '' }}<template v-if="item.category && item.comment_count"> · </template><template v-if="item.comment_count">{{ t('{n} 条评论', { n: item.comment_count }) }}</template></span>
                </div>
              </div>
            </NuxtLink>
          </div>
        </StudioPaging>
      </div>
    </div>
    <StudioShareModal :open="shareOpen" :author="shareAuthor" @close="shareOpen = false" />
    <StudioFollowListModal :open="followListOpen" @close="followListOpen = false" @change="onFollowingCount" />
  </section>
</template>

<style>
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio-parts/growth-pages.css';
</style>
