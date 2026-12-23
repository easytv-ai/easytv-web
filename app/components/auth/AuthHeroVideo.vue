<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import contentApi from '~/api/content'
import { resolveMediaUrl } from '~/utils/media'

const { t, locale } = useI18n()
const visible = useMediaQuery('(min-width: 861px)')
const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')

type Slide = {
  id: number
  cover: string
  src: string
}

const slides = ref<Slide[]>([])
const heroIndex = ref(0)
const current = computed(() => slides.value[heroIndex.value])

function step(offset: number) {
  const count = slides.value.length
  if (count > 1)
    heroIndex.value = (heroIndex.value + offset + count) % count
}

watch([heroIndex, () => slides.value.length, reducedMotion], ([, count, reduce], _, onCleanup) => {
  if (count < 2 || reduce)
    return
  const timer = setTimeout(() => step(1), 5000)
  onCleanup(() => clearTimeout(timer))
})

// 切换语言或收起左侧展示区后，旧请求不能覆盖当前素材。
watch([visible, locale], async ([show, lang], _, onCleanup) => {
  slides.value = []
  heroIndex.value = 0
  if (!show || !import.meta.client)
    return
  let stale = false
  onCleanup(() => { stale = true })
  try {
    const res = await contentApi.loginShowcase(lang)
    if (!stale && res?.success && res.data?.length) {
      slides.value = res.data.map(item => ({
        id: item.id,
        cover: resolveMediaUrl(item.cover_url),
        src: resolveMediaUrl(item.video_url),
      })).filter(item => item.cover || item.src)
    }
  }
  catch {
    // 与未配置时一样，展示本地默认图。
  }
}, { immediate: true })

// 视频失败时先退回封面，无可用媒体的条目退出本次轮播。
function mediaFailed(id: number) {
  const slide = current.value
  if (!slide || slide.id !== id)
    return
  if (slide.src && slide.cover) {
    slide.src = ''
    return
  }
  slides.value.splice(heroIndex.value, 1)
  if (heroIndex.value >= slides.value.length)
    heroIndex.value = 0
}
</script>

<template>
  <div class="xyq-split__visual">
    <img v-if="current?.cover" class="xyq-split__backdrop" :src="current.cover" alt="" aria-hidden="true">
    <video
      v-if="current?.src && (!reducedMotion || !current.cover)"
      :key="`video-${current.id}`"
      class="xyq-split__video"
      :src="current.src"
      :poster="current.cover"
      muted
      loop
      :autoplay="!reducedMotion"
      playsinline
      preload="metadata"
      @error="mediaFailed(current.id)"
    />
    <img
      v-else-if="current?.cover"
      class="xyq-split__video"
      :key="current.id"
      :src="current.cover"
      alt=""
      @error="mediaFailed(current.id)"
    >
    <button
      v-if="slides.length > 1"
      type="button"
      class="xyq-split__arrow is-prev"
      :aria-label="t('上一张')"
      @click="step(-1)"
    >
      <UIcon name="i-lucide-chevron-left" class="size-5" />
    </button>
    <button
      v-if="slides.length > 1"
      type="button"
      class="xyq-split__arrow is-next"
      :aria-label="t('下一张')"
      @click="step(1)"
    >
      <UIcon name="i-lucide-chevron-right" class="size-5" />
    </button>
    <div v-if="slides.length > 1" class="xyq-split__meta">
      <div class="xyq-split__dots">
        <button
          v-for="(slide, index) in slides"
          :key="slide.id"
          type="button"
          :class="{ 'is-on': index === heroIndex }"
          :aria-label="String(index + 1)"
          :aria-pressed="index === heroIndex"
          @click="heroIndex = index"
        />
      </div>
    </div>
  </div>
</template>
