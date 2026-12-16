<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useHomeSkills } from './home-scenes'

const props = defineProps<{ tags: string[], activeTag: string }>()
const emit = defineEmits<{
  selectTag: [tag: string]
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
function openRemake() {
  if (remakeOpen.value)
    return
  remakeOpen.value = true
  nextTick(() => stage.value?.scrollIntoView({ block: 'nearest' }))
}
onDeactivated(() => { remakeOpen.value = false })
const { shortcuts, loading, failed } = useHomeSkills(() => props.activeTag)
defineExpose({ chat })

const icons: Record<string, string> = {
  '电影美学': 'i-lucide-film',
  '商业广告': 'i-lucide-shopping-bag',
  '短剧': 'i-lucide-clapperboard',
  '动画游戏': 'i-lucide-gamepad-2',
  '音乐 MV': 'i-lucide-music',
}
</script>

<template>
  <div class="home-hero">
    <div ref="stage" class="stage">
      <div class="composer">
        <h1><span class="director" aria-hidden="true" />{{ t('home.hero.headline') }}</h1>
        <div v-if="tags.length" class="modes" :aria-label="t('分类')" role="group">
          <button v-for="tag in tags" :key="tag" type="button" :aria-pressed="activeTag === tag" @click="emit('selectTag', tag)">
            <UIcon :name="icons[tag] || 'i-lucide-sparkles'" />{{ t(tag) }}
          </button>
        </div>
        <div class="agent-slot">
          <div :inert="remakeOpen" class="agent-base">
            <CanvasChat
              ref="chat"
              entry
              :canvas-id="0"
              :work-category="activeTag"
              @open-style="emit('openStyle')"
              @pick-asset="emit('pickAsset')"
              @create-skill="emit('createSkill')"
            />
          </div>
          <RemakePanel v-if="remakeOpen" @close="remakeOpen = false" />
        </div>
        <div class="skills" :aria-busy="loading">
          <template v-if="loading">
            <USkeleton v-for="n in 4" :key="n" class="h-9 w-28 rounded-full" />
          </template>
          <span v-else-if="failed">{{ t('Skill 加载失败') }}</span>
          <button
            v-for="item in shortcuts"
            :key="item.id"
            type="button"
            :title="item.title"
            :aria-pressed="chat?.activeSkill?.id === item.id"
            @click="remakeOpen = false; chat?.selectHomeSkill(item)"
          >
            <span /><b>{{ item.title }}</b>
          </button>
          <NuxtLink :to="localePath('/skills')">
            <span />{{ t('全部技能') }}<UIcon name="i-lucide-chevron-right" />
          </NuxtLink>
        </div>
      </div>
    </div>
    <div class="doors">
      <button type="button" :aria-expanded="remakeOpen" @click="openRemake">
        <strong>{{ t('home.hero.remake') }}</strong>
        <small>{{ t('home.hero.remakeHint') }}</small>
        <span class="twin" aria-hidden="true"><i /><i /><b><UIcon name="i-lucide-arrow-right-left" /></b></span>
      </button>
      <NuxtLink class="canvas-door" :to="localePath('/canvas')" target="_blank" rel="noopener noreferrer">
        <strong>{{ t('home.hero.canvas') }}<UIcon name="i-lucide-arrow-up-right" /></strong>
        <small>{{ t('home.hero.canvasHint') }}</small>
        <span class="graph" aria-hidden="true">
          <svg viewBox="0 0 180 110" fill="none" stroke="#bca7ff" stroke-width="1.5"><path d="M48 54C80 54 62 25 108 25M48 54C84 54 69 87 108 87" /><circle cx="76" cy="41" r="3" fill="#dcd3ff" /></svg>
          <i /><i /><i />
        </span>
      </NuxtLink>
      <NuxtLink :to="localePath('/create')" target="_blank" rel="noopener noreferrer">
        <strong>{{ t('home.hero.edit') }}<UIcon name="i-lucide-arrow-up-right" /></strong>
        <small>{{ t('home.hero.editHint') }}</small>
        <span class="cut" aria-hidden="true">
          <i><img v-for="n in 3" :key="n" :src="n === 2 ? '/images/home/pop-mv.webp' : '/images/home/cyber.webp'" alt=""></i>
          <b><em v-for="i in 59" :key="i" :style="{ height: `${12 + Math.round(Math.abs(60 * Math.sin(i * .41) + 20 * Math.cos(i * 1.19)))}%` }" /></b>
          <u />
        </span>
      </NuxtLink>
    </div>
  </div>
</template>

<style scoped>
@import './home-hero.css';
</style>
