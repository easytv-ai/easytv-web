<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useIntersectionObserver } from '@vueuse/core'
import StudioHomeCommerce from './StudioHomeCommerce.vue'
import { isCommerceHome } from './home-commerce'
import { homeDoors, homeHeadlineKey, homePlaceholderKey } from './home-intent'
import { useHomeSkills } from './home-scenes'
import type { Work } from '~/types/creative'

const props = defineProps<{ activeTag: string }>()
const emit = defineEmits<{
  openStyle: []
  pickAsset: []
  createSkill: []
}>()

const { t } = useI18n()
const localePath = useLocalePath()
const chat = useTemplateRef('chat')
const commerce = useTemplateRef('commerce')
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
const { shortcuts, items, loading, failed, retry } = useHomeSkills(() => props.activeTag)
const commerceMode = computed(() => isCommerceHome(props.activeTag))
const headlineText = computed(() => t(homeHeadlineKey(props.activeTag)))
const placeholder = computed(() => t(homePlaceholderKey(props.activeTag)))
const doors = computed(() => homeDoors(props.activeTag))

function remixWork(work: Work) {
  remakeOpen.value = false
  commerce.value?.remixWork(work)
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

function pageSkills(dir: 1 | -1) {
  const el = skillRow.value
  if (!el)
    return
  const chip = el.querySelector<HTMLElement>('button')
  const gap = Number.parseFloat(getComputedStyle(el).columnGap || getComputedStyle(el).gap) || 9
  el.scrollBy({ left: dir * ((chip?.offsetWidth || 160) + gap), behavior: 'smooth' })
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
watch([shortcuts, loading], () => nextTick(updateSkillOverflow))
onBeforeUnmount(() => skillResize?.disconnect())
defineExpose({ chat, remixWork })
</script>

<template>
  <Teleport v-if="showCreate" to=".studio-header__home .home-nav__inner">
    <button class="home-nav__create" type="button" :aria-label="t('去创作')" :title="t('去创作')" @click="returnToCreator">
      <UIcon name="i-lucide-square-pen" /><span>{{ t('去创作') }}</span>
    </button>
  </Teleport>
  <h1 ref="headline"><span class="director" aria-hidden="true" />{{ headlineText }}</h1>
  <div class="home-hero" :class="{ 'is-commerce': commerceMode }">
    <div ref="stage" class="stage">
      <div class="composer">
        <div ref="composer" class="agent-slot">
          <div :inert="remakeOpen" class="agent-base">
            <CanvasChat
              ref="chat"
              entry
              :canvas-id="0"
              :work-category="activeTag"
              :entry-placeholder="placeholder"
              @open-style="emit('openStyle')"
              @pick-asset="emit('pickAsset')"
              @create-skill="emit('createSkill')"
            />
          </div>
          <RemakePanel v-if="remakeOpen" @close="remakeOpen = false" />
        </div>
        <div class="skills" :aria-busy="loading">
          <div class="skills__track" :class="{ 'is-overflow': skillsOverflow }">
            <button
              v-if="skillsOverflow && !skillsAtStart"
              type="button"
              class="skills__prev"
              :aria-label="t('向左')"
              @click="pageSkills(-1)"
            >
              <UIcon name="i-lucide-chevron-left" class="size-4" />
            </button>
            <div ref="skillRow" class="skills__list" @scroll.passive="updateSkillOverflow">
              <template v-if="loading && !shortcuts.length">
                <button v-for="n in 4" :key="`loading-${n}`" class="skill-placeholder" type="button" disabled aria-hidden="true">
                  <span /><i />
                </button>
              </template>
              <button v-else-if="failed" type="button" class="skill-retry" :title="t('Skill 加载失败')" @click="retry">
                <UIcon name="i-lucide-refresh-cw" />{{ t('重试') }}
              </button>
              <button
                v-for="item in shortcuts"
                :key="item.id"
                type="button"
                :disabled="loading"
                :title="item.title"
                :aria-pressed="chat?.activeSkill?.id === item.id"
                @click="remakeOpen = false; chat?.selectHomeSkill(item)"
              >
                <span /><b>{{ item.title }}</b>
              </button>
            </div>
            <button
              v-if="skillsOverflow && !skillsAtEnd"
              type="button"
              class="skills__next"
              :aria-label="t('向右')"
              @click="pageSkills(1)"
            >
              <UIcon name="i-lucide-chevron-right" class="size-4" />
            </button>
          </div>
          <NuxtLink :to="localePath('/skills')">
            <span />{{ t('全部技能') }}<UIcon name="i-lucide-chevron-right" />
          </NuxtLink>
        </div>
      </div>
    </div>
    <StudioHomeCommerce v-if="commerceMode" ref="commerce" :skills="items" />
    <div class="doors">
      <template v-for="door in doors" :key="door">
        <button v-if="door === 'remake'" type="button" :aria-expanded="remakeOpen" @click="openRemake">
          <strong>{{ t('home.hero.remake') }}</strong>
          <small>{{ t('home.hero.remakeHint') }}</small>
          <span class="twin" aria-hidden="true"><i /><i /><b><UIcon name="i-lucide-arrow-right-left" /></b></span>
        </button>
        <NuxtLink v-else-if="door === 'canvas'" class="canvas-door" :to="localePath('/canvas')" target="_blank" rel="noopener noreferrer">
          <strong>{{ t('home.hero.canvas') }}<UIcon name="i-lucide-arrow-up-right" /></strong>
          <small>{{ t('home.hero.canvasHint') }}</small>
          <span class="graph" aria-hidden="true">
            <svg viewBox="0 0 180 110" fill="none" stroke="#bca7ff" stroke-width="1.5"><path d="M48 54C80 54 62 25 108 25M48 54C84 54 69 87 108 87" /><circle cx="76" cy="41" r="3" fill="#dcd3ff" /></svg>
            <i /><i /><i />
          </span>
        </NuxtLink>
        <NuxtLink v-else-if="door === 'edit'" :to="localePath('/create')" target="_blank" rel="noopener noreferrer">
          <strong>{{ t('home.hero.edit') }}<UIcon name="i-lucide-arrow-up-right" /></strong>
          <small>{{ t('home.hero.editHint') }}</small>
          <span class="cut" aria-hidden="true">
            <i><img v-for="n in 3" :key="n" :src="n === 2 ? '/images/home/pop-mv.webp' : '/images/home/cyber.webp'" alt=""></i>
            <b><em v-for="i in 59" :key="i" :style="{ height: `${12 + Math.round(Math.abs(60 * Math.sin(i * .41) + 20 * Math.cos(i * 1.19)))}%` }" /></b>
            <u />
          </span>
        </NuxtLink>
      </template>
    </div>
  </div>
</template>

<style scoped>
@import './home-hero.css';
</style>
