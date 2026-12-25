<script setup lang="ts">
import contentApi from '~/api/content'
import workApi from '~/api/work'
import { resolveMediaUrl } from '~/utils/media'
import { workPreviewUrl } from '~/utils/work-playback'

const props = defineProps<{ compact?: boolean }>()
const { t } = useI18n()

const localePath = useLocalePath()

type HeroItem = {
  key: string
  title: string
  tag: string
  subtitle: string
  cta: string
  cover: string
  src: string
  /** 站内路径或外链，交给 NuxtLink 处理 */
  to: string
}

const featured = ref<HeroItem[]>([])

function applyFeatured(items: HeroItem[]) {
  featured.value = items
  index.value = 0
  playCurrentVideo()
}

function bannerLink(link: string) {
  const url = link?.trim()
  if (!url)
    return props.compact ? '' : localePath('/studio')
  return /^https?:\/\//i.test(url) ? url : localePath(url)
}

async function loadFeatured() {
  try {
    const res = await contentApi.banners()
    const banners = res?.success ? res.data?.filter(b => b.cover_url || workPreviewUrl(b)) : []
    if (banners?.length) {
      applyFeatured(banners.map(b => ({
        key: `banner-${b.id}`,
        title: b.title,
        tag: b.tag,
        subtitle: b.subtitle,
        cta: b.cta || t('立即观看'),
        cover: resolveMediaUrl(b.cover_url),
        src: resolveMediaUrl(workPreviewUrl(b)),
        to: bannerLink(b.link_url),
      })))
      return
    }
  }
  catch {
    // 使用下方的备用内容
  }
  // 首页下方已有作品流，空 Banner 直接提供探索入口，避免再拉一次作品。
  if (props.compact) {
    applyFeatured([{
      key: 'explore',
      title: t('探索'),
      subtitle: t('精选成片推荐'),
      cover: '/images/showcase/neon-rain.jpg',
      to: localePath('/explore'),
      tag: '', cta: '', src: '',
    }])
    return
  }
  fallback = true
  await loadWorks()
}

let fallback = false
let request = 0
watch(useWorkChanges().change, (event) => {
  if (!fallback) return
  const hidden = hiddenWorkId(event)
  if (hidden)
    featured.value = featured.value.filter(item => item.key !== `work-${hidden}`)
  void loadWorks()
})

async function loadWorks() {
  const token = ++request
  try {
    const feed = await workApi.feed({ page: 1, page_size: 30 })
    if (token === request && feed?.success && feed.data) {
      applyFeatured([...feed.data.items]
        .sort((a, b) => b.like_count - a.like_count)
        .slice(0, 5)
        .map(w => ({
          key: `work-${w.id}`,
          title: t('概念短片《{title}》', { title: w.title }),
          tag: w.category,
          subtitle: `${w.author?.nickname || t('创作者')} · ${w.like_count} ${t('喜欢')}`,
          cta: t('立即观看'),
          cover: resolveMediaUrl(w.cover_url),
          src: resolveMediaUrl(workPreviewUrl(w)),
          to: localePath(`/watch/${w.id}`),
        })))
    }
  }
  catch {
    // 保留已有精选
  }
}

const index = ref(0)
const hovering = ref(false)
let active = true
const videoRef = ref<HTMLVideoElement | null>(null)
let rotateTimer: ReturnType<typeof setInterval> | undefined

const current = computed(() => featured.value[index.value] ?? featured.value[0])
const total = computed(() => featured.value.length)

function playCurrentVideo() {
  nextTick(() => {
    const video = videoRef.value
    if (!video || !active)
      return
    video.muted = true
    video.playsInline = true
    void video.play().catch(() => {})
  })
}

function goTo(next: number) {
  if (!total.value)
    return
  index.value = (next + total.value) % total.value
}

function prev() {
  goTo(index.value - 1)
  restartRotate()
}

function next() {
  goTo(index.value + 1)
  restartRotate()
}

function select(nextIndex: number) {
  goTo(nextIndex)
  restartRotate()
}

function prefersReducedMotion() {
  return import.meta.client
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function startRotate() {
  stopRotate()
  if (!active || total.value < 2 || prefersReducedMotion())
    return
  rotateTimer = setInterval(() => {
    index.value = (index.value + 1) % total.value
  }, 6500)
}

function stopRotate() {
  if (rotateTimer) {
    clearInterval(rotateTimer)
    rotateTimer = undefined
  }
}

function restartRotate() {
  if (hovering.value)
    return
  startRotate()
}

watch(index, playCurrentVideo)

watch(hovering, (hover) => {
  if (hover)
    stopRotate()
  else
    startRotate()
})

watch(() => featured.value.length, () => startRotate())

onMounted(() => {
  void loadFeatured()
})

onDeactivated(() => {
  active = false
  stopRotate()
  videoRef.value?.pause()
})

onActivated(() => {
  if (active)
    return
  active = true
  hovering.value = false
  startRotate()
  playCurrentVideo()
})

onUnmounted(stopRotate)
</script>

<template>
  <section
    class="show-hero"
    :class="{ 'is-compact': compact, 'has-arrows': total > 1 }"
    aria-roledescription="carousel"
    :aria-label="t('精选成片推荐')"
    @mouseenter="hovering = true"
    @mouseleave="hovering = false"
  >
    <NuxtLink
      v-if="current"
      :to="current.to || undefined"
      class="show-hero__hit"
    >
      <div
        class="show-hero__track"
        :style="{ backgroundImage: current.cover ? `url(${current.cover})` : undefined }"
      >
        <img
          v-for="(item, i) in featured"
          :key="item.key"
          :src="item.cover || undefined"
          alt=""
          :class="{ 'is-on': i === index }"
        >
        <video
          v-if="current.src"
          :key="current.key"
          ref="videoRef"
          :src="current.src"
          :poster="current.cover"
          muted
          loop
          playsinline
          preload="metadata"
        />
      </div>
      <div class="show-hero__shade" />
      <div class="show-hero__copy">
        <span v-if="!compact && current.tag" class="show-hero__tag">{{ current.tag }}</span>
        <h2>{{ current.title }}</h2>
        <p v-if="current.subtitle">{{ current.subtitle }}</p>
        <span v-if="!compact" class="show-hero__cta">
          <UIcon name="i-lucide-play" class="size-4" />
          {{ current.cta }}
        </span>
      </div>
    </NuxtLink>

    <NuxtLink v-if="!compact" :to="localePath('/create')" class="show-hero__create" @click.stop>
      <UIcon name="i-lucide-wand-sparkles" class="size-4" />
      {{ t('一句话成片') }}
    </NuxtLink>

    <button
      v-if="total > 1"
      type="button"
      class="show-hero__arrow is-prev"
      :aria-label="t('上一张')"
      @click.stop="prev"
    >
      <UIcon name="i-lucide-chevron-left" class="size-5" />
    </button>
    <button
      v-if="total > 1"
      type="button"
      class="show-hero__arrow is-next"
      :aria-label="t('下一张')"
      @click.stop="next"
    >
      <UIcon name="i-lucide-chevron-right" class="size-5" />
    </button>

    <div v-if="!compact && total > 1" class="show-hero__dots">
      <button
        v-for="(item, i) in featured"
        :key="item.key"
        type="button"
        :class="{ 'is-on': i === index }"
        :aria-label="`${t('查看')} ${item.title}`"
        :aria-current="i === index ? 'true' : undefined"
        @click.stop="select(i)"
      />
    </div>
  </section>
</template>

<style scoped>
.show-hero.is-compact {
  container-type: inline-size;
  height: 100%;
  aspect-ratio: auto;
}

.is-compact .show-hero__copy {
  padding: 0 5% 4%;
  max-width: none;
  text-shadow: 0 1px 6px #0007;
}

.is-compact.has-arrows .show-hero__copy { padding-right: 84px; }
.is-compact .show-hero__copy h2 {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  margin: 0;
  font-size: clamp(16px, 5.6cqw, 24px);
  letter-spacing: normal;
}

.is-compact .show-hero__copy p {
  display: block;
  margin: 4px 0 0;
  font-size: clamp(11px, 3.4cqw, 14px);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.is-compact .show-hero__arrow {
  inset: auto 3% 5% auto;
  transform: none;
  width: 30px;
  height: 30px;
  opacity: 1;
}

.is-compact .show-hero__arrow.is-prev { right: calc(3% + 34px); }
.is-compact .show-hero__arrow .iconify { width: 16px; }
</style>
