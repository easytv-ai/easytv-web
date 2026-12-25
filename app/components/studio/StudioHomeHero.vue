<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useIntersectionObserver } from '@vueuse/core'
import { ossImageDisplayUrl } from '~/utils/canvas-video-frame'
import { resolveMediaUrl } from '~/utils/media'
import { homeIntent } from './home-intent'
import { useHomeSkills } from './home-scenes'

const emit = defineEmits<{
  openViralImage: []
  openStyle: []
  pickAsset: []
  createSkill: []
}>()

const { t } = useI18n()
const localePath = useLocalePath()
const chat = useTemplateRef('chat')
const RemakePanel = defineAsyncComponent(() => import('./StudioRemakePanel.vue'))
const remakeOpen = ref(false)
const stage = useTemplateRef('stage')
const composer = useTemplateRef('composer')
const showCreate = ref(false)
const headline = useTemplateRef('headline')
// 输入区仍在视野内时，直接使用它自带的创作按钮。
useIntersectionObserver(composer, ([entry]) => {
  if (entry)
    showCreate.value = !entry.isIntersecting && entry.boundingClientRect.top < 0
})

onDeactivated(() => {
  showCreate.value = false
  remakeOpen.value = false
})

function returnToCreator() {
  headline.value?.scrollIntoView({ block: 'start' })
  if (remakeOpen.value)
    stage.value?.querySelector<HTMLElement>('.remake')?.focus({ preventScroll: true })
  else
    chat.value?.focusAssist()
}

function openRemake() {
  if (remakeOpen.value)
    return
  remakeOpen.value = true
  nextTick(() => stage.value?.scrollIntoView({ block: 'nearest' }))
}
const { items, busy, failed, reload, hasMore, loadMore, loadingMore } = useHomeSkills()
watch(useSkillChanges(), (event) => {
  if (event?.kind === 'review' || event?.kind === 'remove') void reload()
})
const brokenCovers = reactive(new Set<number>())

function coverError(event: Event, id: number, original: string) {
  const image = event.target as HTMLImageElement
  if (image.getAttribute('src') !== original)
    image.src = original
  else
    brokenCovers.add(id)
}

const skillRow = useTemplateRef<HTMLElement>('skillRow')
const skillsAtStart = ref(true)
const skillsAtEnd = ref(true)
const skillsOverflow = ref(false)

function updateSkillOverflow() {
  const el = skillRow.value
  if (!el) {
    skillsAtStart.value = true
    skillsAtEnd.value = true
    skillsOverflow.value = false
    return
  }
  const max = el.scrollWidth - el.clientWidth
  skillsOverflow.value = max > 1
  skillsAtStart.value = el.scrollLeft <= 1
  skillsAtEnd.value = max <= 1 || el.scrollLeft >= max - 1
}

function scrollSkills() {
  updateSkillOverflow()
  const el = skillRow.value
  if (el && hasMore.value && el.scrollWidth - el.scrollLeft <= el.clientWidth * 2)
    void loadMore()
}

function pageSkills(dir: 1 | -1) {
  const el = skillRow.value
  if (!el)
    return
  const step = el.clientWidth + Number.parseFloat(getComputedStyle(el).columnGap)
  el.scrollBy({ left: dir * step, behavior: 'smooth' })
}

let skillResize: ResizeObserver | undefined
onMounted(() => {
  const el = skillRow.value
  if (!el)
    return
  skillResize = new ResizeObserver(updateSkillOverflow)
  skillResize.observe(el)
  nextTick(updateSkillOverflow)
})
watch([items, busy, hasMore], updateSkillOverflow, { flush: 'post' })
onBeforeUnmount(() => skillResize?.disconnect())
defineExpose({ chat, items })
</script>

<template>
  <Teleport v-if="showCreate" to=".studio-header__home">
    <button class="home-nav__create" type="button" :aria-label="t('去创作')" :title="t('去创作')" @click="returnToCreator">
      <UIcon name="i-lucide-square-pen" /><span>{{ t('去创作') }}</span>
    </button>
  </Teleport>
  <h1 ref="headline"><span class="director" aria-hidden="true" />{{ t(homeIntent.headline) }}</h1>
  <div class="home-hero">
    <div ref="stage" class="stage">
      <div class="composer">
        <div ref="composer" class="agent-slot">
          <div :inert="remakeOpen" class="agent-base">
            <CanvasChat
              ref="chat"
              entry
              :canvas-id="0"
              :entry-placeholder="t(homeIntent.placeholder)"
              @open-style="emit('openStyle')"
              @pick-asset="emit('pickAsset')"
              @create-skill="emit('createSkill')"
            />
          </div>
          <RemakePanel v-if="remakeOpen" @close="remakeOpen = false" />
        </div>
        <div class="skills" :aria-busy="busy || loadingMore">
          <div class="skills__track" :class="{ 'is-overflow': skillsOverflow }">
            <button
              v-if="skillsOverflow"
              :disabled="skillsAtStart"
              type="button"
              class="skills__prev"
              :aria-label="t('向左')"
              @click="pageSkills(-1)"
            >
              <UIcon name="i-lucide-chevron-left" class="size-4" />
            </button>
            <div ref="skillRow" class="skills__list" @scroll.passive="scrollSkills">
              <template v-if="busy">
                <button v-for="n in 4" :key="`loading-${n}`" class="skill-placeholder" type="button" disabled aria-hidden="true">
                  <span /><i />
                </button>
              </template>
              <button v-else-if="failed" type="button" class="skill-retry" :title="t('Skill 加载失败')" @click="reload()">
                <UIcon name="i-lucide-refresh-cw" />{{ t('重试') }}
              </button>
              <button
                v-for="item in items"
                :key="item.id"
                type="button"
                :title="item.title"
                :aria-pressed="chat?.activeSkill?.id === item.id"
                @click="remakeOpen = false; chat?.selectHomeSkill(item)"
              >
                <span class="skill-cover">
                  <img
                    v-if="item.cover_url && !brokenCovers.has(item.id)"
                    :src="ossImageDisplayUrl(resolveMediaUrl(item.cover_url), 96)"
                    alt="" loading="lazy" decoding="async"
                    @error="coverError($event, item.id, resolveMediaUrl(item.cover_url))"
                  >
                  <UIcon v-else name="i-lucide-sparkles" />
                </span>
                <b>{{ item.title }}</b>
              </button>
              <button v-if="hasMore" type="button" :disabled="loadingMore" @click="loadMore()">
                <UIcon :name="loadingMore ? 'i-lucide-loader-circle' : 'i-lucide-plus'" />
                {{ t('加载更多') }}
              </button>
            </div>
            <button
              v-if="skillsOverflow"
              :disabled="skillsAtEnd"
              type="button"
              class="skills__next"
              :aria-label="t('向右')"
              @click="pageSkills(1)"
            >
              <UIcon name="i-lucide-chevron-right" class="size-4" />
            </button>
          </div>
          <NuxtLink :to="localePath('/skills')">
            <UIcon name="i-lucide-layout-grid" />{{ t('全部技能') }}
          </NuxtLink>
        </div>
      </div>
    </div>
    <div class="home-actions">
      <StudioHeroCarousel compact />
      <div class="doors">
        <template v-for="door in homeIntent.doors" :key="door">
          <button v-if="door === 'remake'" type="button" :aria-expanded="remakeOpen" @click="openRemake">
            <span class="door-copy">
              <strong>{{ t('home.hero.remake') }}</strong>
              <small>{{ t('home.hero.remakeHint') }}</small>
            </span>
            <span class="door-art twin" aria-hidden="true"><i /><i /></span>
          </button>
          <button v-else-if="door === 'viralImage'" type="button" class="viral-image-door" aria-haspopup="dialog" @click="emit('openViralImage')">
            <span class="door-copy">
              <strong>{{ t('home.commerce.tools.viralImage.title') }}</strong>
              <small>{{ t('home.hero.viralImageHint') }}</small>
            </span>
            <span class="door-art viral-image" aria-hidden="true" />
          </button>
          <NuxtLink v-else-if="door === 'canvas'" class="canvas-door" :to="localePath('/canvas')" target="_blank" rel="noopener noreferrer">
            <span class="door-copy">
              <strong>{{ t('home.hero.canvas') }}<UIcon name="i-lucide-arrow-up-right" /></strong>
              <small>{{ t('home.hero.canvasHint') }}</small>
            </span>
            <span class="door-art graph" aria-hidden="true"><i /><i /><i /></span>
          </NuxtLink>
          <NuxtLink v-else-if="door === 'edit'" class="edit-door" :to="localePath('/canvas?from=timeline')" target="_blank" rel="noopener noreferrer">
            <span class="door-copy">
              <strong>{{ t('home.hero.edit') }}<UIcon name="i-lucide-arrow-up-right" /></strong>
              <small>{{ t('home.hero.editHint') }}</small>
            </span>
            <span class="door-art cut" aria-hidden="true">
              <i />
              <b><em v-for="i in 39" :key="i" :style="{ height: `${12 + Math.round(Math.abs(60 * Math.sin(i * .41) + 20 * Math.cos(i * 1.19)))}%` }" /></b>
              <u />
            </span>
          </NuxtLink>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './home-hero.css';
</style>
