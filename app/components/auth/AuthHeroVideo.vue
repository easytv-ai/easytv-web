<script setup lang="ts">
import contentApi from '~/api/content'
import { resolveMediaUrl } from '~/utils/media'

/**
 * 登录框左侧轮播：用运营配置的 Banner（GET /banner），封面作海报，有视频就播视频。
 */
const { t } = useI18n()

type Slide = {
  id: number
  title: string
  cover: string
  src: string
}

const slides = ref<Slide[]>([])
const heroIndex = ref(0)
let heroTimer: ReturnType<typeof setTimeout> | undefined

const current = computed(() => slides.value[heroIndex.value])

function stopHeroRotate() {
  if (heroTimer) {
    clearTimeout(heroTimer)
    heroTimer = undefined
  }
}

function go(index: number) {
  heroIndex.value = index
}

function nextHeroClip() {
  if (slides.value.length < 2)
    return
  heroIndex.value = (heroIndex.value + 1) % slides.value.length
}

function prevHeroClip() {
  if (slides.value.length < 2)
    return
  heroIndex.value = (heroIndex.value - 1 + slides.value.length) % slides.value.length
}

function startHeroRotate() {
  stopHeroRotate()
  if (slides.value.length < 2)
    return
  heroTimer = setTimeout(nextHeroClip, 5000)
}

watch(heroIndex, () => {
  startHeroRotate()
})

watch(() => slides.value.length, () => {
  heroIndex.value = 0
  startHeroRotate()
})

onMounted(async () => {
  try {
    const res = await contentApi.banners()
    if (res?.success && res.data?.length) {
      slides.value = res.data.map(item => ({
        id: item.id,
        title: item.title,
        cover: resolveMediaUrl(item.cover_url),
        src: resolveMediaUrl(item.video_url),
      }))
    }
  }
  catch {
    // 接口失败时左侧留空，不拿占位片顶上
  }
})

onUnmounted(() => {
  stopHeroRotate()
})
</script>

<template>
  <div class="xyq-split__visual">
    <video
      v-if="current?.src"
      :key="current.id"
      class="xyq-split__video"
      :src="current.src"
      :poster="current.cover"
      muted
      loop
      autoplay
      playsinline
      preload="metadata"
    />
    <img
      v-else-if="current?.cover"
      class="xyq-split__video"
      :src="current.cover"
      :alt="current.title"
    >
    <button
      v-if="slides.length > 1"
      type="button"
      class="xyq-split__arrow is-prev"
      :aria-label="t('上一张')"
      @click="prevHeroClip"
    >
      <UIcon name="i-lucide-chevron-left" class="size-5" />
    </button>
    <button
      v-if="slides.length > 1"
      type="button"
      class="xyq-split__arrow is-next"
      :aria-label="t('下一张')"
      @click="nextHeroClip"
    >
      <UIcon name="i-lucide-chevron-right" class="size-5" />
    </button>
    <div v-if="current" class="xyq-split__meta">
      <p class="xyq-split__caption">{{ current.title }}</p>
      <div v-if="slides.length > 1" class="xyq-split__dots" role="tablist">
        <button
          v-for="(slide, index) in slides"
          :key="slide.id"
          type="button"
          :class="{ 'is-on': index === heroIndex }"
          :aria-label="slide.title"
          @click="go(index)"
        />
      </div>
    </div>
  </div>
</template>
