<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { resolveMediaUrl } from '~/utils/media'
import { useHomeIndustries } from './home-scenes'

const emit = defineEmits<{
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
const { industries, selected, current, tools, shortcuts, loading, failed } = useHomeIndustries()
defineExpose({ chat, current })

const icons: Record<string, string> = {
  sparkles: 'i-lucide-sparkles',
  clapperboard: 'i-lucide-clapperboard',
  'shopping-bag': 'i-lucide-shopping-bag',
  aperture: 'i-lucide-aperture',
  music: 'i-lucide-music',
  'gamepad-2': 'i-lucide-gamepad-2',
  film: 'i-lucide-film',
  video: 'i-lucide-video',
  palette: 'i-lucide-palette',
}

const background = computed(() => {
  const src = resolveMediaUrl(current.value?.background)
  return src ? { '--industry-cover': 'url(' + JSON.stringify(src) + ')' } : undefined
})
</script>

<template>
  <div class="home-hero">
    <div ref="stage" class="stage" :style="background">
      <div class="composer">
        <h1><span class="director" aria-hidden="true" />{{ current?.title || t('home.hero.headline') }}</h1>
        <div v-if="industries.length > 1" class="modes" :aria-label="t('home.industry')" role="group">
          <button v-for="item in industries" :key="item.id" type="button" :aria-pressed="current?.id === item.id" @click="selected = item.id">
            <UIcon :name="icons[item.icon] || 'i-lucide-sparkles'" />{{ item.name }}
          </button>
        </div>
        <div class="agent-slot">
          <div :inert="remakeOpen" class="agent-base">
            <CanvasChat
              ref="chat"
              entry
              :canvas-id="0"
              :industry="current"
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
    <div v-if="tools.length" class="doors" :style="{ '--door-count': tools.length }">
      <template v-for="tool in tools" :key="tool">
        <button v-if="tool === 'remake'" type="button" :aria-expanded="remakeOpen" @click="openRemake">
          <strong>{{ t('home.hero.remake') }}</strong>
          <small>{{ t('home.hero.remakeHint') }}</small>
          <span class="twin" aria-hidden="true"><i /><i /><b><UIcon name="i-lucide-arrow-right-left" /></b></span>
        </button>
        <NuxtLink v-else-if="tool === 'canvas'" class="canvas-door" :to="localePath('/canvas')" target="_blank" rel="noopener noreferrer">
          <strong>{{ t('home.hero.canvas') }}<UIcon name="i-lucide-arrow-up-right" /></strong>
          <small>{{ t('home.hero.canvasHint') }}</small>
          <span class="graph" aria-hidden="true">
            <svg viewBox="0 0 180 110" fill="none" stroke="#bca7ff" stroke-width="1.5"><path d="M48 54C80 54 62 25 108 25M48 54C84 54 69 87 108 87" /><circle cx="76" cy="41" r="3" fill="#dcd3ff" /></svg>
            <i /><i /><i />
          </span>
        </NuxtLink>
        <NuxtLink v-else-if="tool === 'edit'" :to="localePath('/create')" target="_blank" rel="noopener noreferrer">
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
