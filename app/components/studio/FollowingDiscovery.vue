<script setup lang="ts">
import rankApi from '~/api/rank'
import type { FollowedAuthor, Work } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { workFeedLang } from '~/utils/work-lang'

const props = defineProps<{ creators: FollowedAuthor[] }>()
const emit = defineEmits<{ followed: [] }>()
const { t, locale } = useI18n()
const { user } = useAuth()
const localePath = useLocalePath()
const weekly = ref<Work[]>([])
const loading = ref(true)
const failed = ref(false)

// 每位创作者展示一部代表作。周榜里只有自己或已关注的人时，直接显示作品榜。
const suggestions = computed(() => {
  const seen = new Set([Number(user.value?.id), ...props.creators.map(row => row.id)])
  const picks: Work[] = []
  for (const work of weekly.value) {
    if (!work.user_id || seen.has(work.user_id))
      continue
    seen.add(work.user_id)
    picks.push(work)
    if (picks.length === 4)
      break
  }
  return picks
})
const single = computed(() => suggestions.value.length === 1 ? suggestions.value[0] : undefined)
const gallery = computed(() => {
  if (single.value)
    return weekly.value.filter(work => work.user_id === single.value?.user_id).slice(0, 4)
  return suggestions.value.length ? suggestions.value : weekly.value.slice(0, 4)
})

const lang = computed(() => workFeedLang(locale.value))
let seq = 0
async function load() {
  const current = ++seq
  loading.value = true
  const res = await rankApi.works('week', lang.value).catch(() => null)
  if (current !== seq)
    return
  weekly.value = res?.data?.items?.map(item => item.work) ?? []
  failed.value = !res?.success || !res.data
  loading.value = false
}
onMounted(load)
watch([lang, useWorkChanges().change], load)
</script>

<template>
  <section v-if="loading || failed || gallery.length" class="discovery">
    <div v-if="loading" class="gallery" aria-busy="true">
      <USkeleton v-for="n in 4" :key="n" class="placeholder" />
    </div>
    <div v-else-if="failed" class="discovery-retry">
      {{ t('成片加载失败') }}
      <button type="button" @click="load">{{ t('重试') }}</button>
    </div>
    <template v-else>
      <header>
        <h2>{{ suggestions.length ? t('studio.following.discover') : t('本周热门') }}</h2>
        <div v-if="single" class="byline">
          <NuxtLink :to="localePath(`/author/${single.user_id}`)">{{ single.author?.nickname || `#${single.user_id}` }}</NuxtLink>
          <StudioFollowButton :author-id="single.user_id" :name="single.author?.nickname" size="compact" @followed="emit('followed')" />
        </div>
        <NuxtLink v-else class="rank-link" :to="localePath('/rank')">
          {{ t('查看榜单') }}
          <UIcon name="i-lucide-chevron-right" class="size-4" />
        </NuxtLink>
      </header>
      <div class="gallery" :style="{ '--columns': gallery.length }">
        <div v-for="item in gallery" :key="item.id" class="pick">
          <StudioWorkCard :work="item" shelf />
          <div v-if="suggestions.length > 1" class="byline">
            <NuxtLink :to="localePath(`/author/${item.user_id}`)">
              <img v-if="item.author?.avatar" :src="resolveMediaUrl(item.author.avatar)" alt="" loading="lazy">
              <span>{{ item.author?.nickname || `#${item.user_id}` }}</span>
            </NuxtLink>
            <StudioFollowButton :author-id="item.user_id" :name="item.author?.nickname" size="mini" @followed="emit('followed')" />
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.discovery { margin-top: clamp(24px, 3cqw, 40px); }
header, .byline, .rank-link, .discovery-retry {
  display: flex;
  align-items: center;
  gap: 10px;
}
header { margin-bottom: 14px; justify-content: space-between; }
h2 { margin: 0; font-size: 20px; font-weight: 700; flex-shrink: 0; }
.rank-link { gap: 3px; color: var(--st-text-soft); font-size: 13px; }
.rank-link:hover { color: var(--st-text); }
.gallery {
  display: grid;
  grid-template-columns: repeat(var(--columns, 4), minmax(0, 1fr));
  gap: clamp(14px, 1.6cqw, 24px);
}
.pick:only-child { max-width: 540px; }
.pick :deep(.show-card__meta) { align-items: flex-start; }
.pick :deep(.show-card__process) { height: 22px; width: 24px; }
.pick :deep(.show-card__text strong) { -webkit-line-clamp: 1; }
.pick, .byline { min-width: 0; }
.placeholder { border-radius: var(--ea-radius-lg); aspect-ratio: 16 / 9; }
.byline { justify-content: space-between; }
.pick .byline { margin-top: 8px; font-size: 13px; color: var(--st-text-soft); }
.byline a { min-width: 0; }
.byline img { width: 24px; height: 24px; flex-shrink: 0; border-radius: 50%; object-fit: cover; }
.pick .byline a { display: flex; align-items: center; gap: 8px; }
header .byline a, .pick .byline span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.byline a:hover, .discovery-retry button { text-decoration: underline; }
@container (max-width: 740px) {
  .gallery { grid-template-columns: repeat(min(2, var(--columns, 4)), minmax(0, 1fr)); gap: 18px 12px; }
  h2 { font-size: 17px; }
  .byline { gap: 6px; }
  .pick :deep(.show-card__process) { height: 18px; }
  .byline img { display: none; }
}
</style>
