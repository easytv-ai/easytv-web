<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import { useWorkFeedView } from './work-feed-view'

const { t } = useI18n()
const { featuredTags, selectedTag, activeTag } = useWorkFeedView(true)
const modes = useTemplateRef('modes')

function revealCategory() {
  const strip = modes.value
  const active = strip?.querySelector<HTMLElement>('[aria-pressed=true]')
  if (!strip || !active || strip.scrollWidth <= strip.clientWidth)
    return
  // 已经可见的按钮留在手指下，只补齐被左右边缘截断的部分。
  const left = active.offsetLeft
  const right = left + active.offsetWidth
  if (left < strip.scrollLeft)
    strip.scrollLeft = left
  else if (right > strip.scrollLeft + strip.clientWidth)
    strip.scrollLeft = right - strip.clientWidth
}
useResizeObserver(modes, revealCategory)
watch(activeTag, revealCategory, { flush: 'post' })

const icons: Record<string, string> = {
  '电影美学': 'i-lucide-film',
  '商业广告': 'i-lucide-shopping-bag',
  '短剧': 'i-lucide-clapperboard',
  '动画游戏': 'i-lucide-gamepad-2',
  '音乐 MV': 'i-lucide-music',
}
</script>

<template>
  <div class="studio-header__home">
    <div class="home-nav__inner">
      <div ref="modes" class="modes" :aria-label="t('分类')" role="group">
        <button v-for="tag in featuredTags" :key="tag" type="button" :aria-pressed="activeTag === tag" @click="selectedTag = tag">
          <UIcon :name="icons[tag] || 'i-lucide-sparkles'" />{{ t(tag) }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.home-nav__inner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  max-width: var(--st-page-max);
  height: 100%;
  margin: auto;
}

.modes {
  display: flex;
  align-items: center;
  overflow-x: auto;
  scrollbar-width: none;
  white-space: nowrap;
  font-weight: 500;
  position: relative;
  width: fit-content;
  min-width: 0;
  margin-right: auto;
  gap: clamp(16px, 3.4cqw, 36px);
  font-size: clamp(14px, 2cqw, 16px);
}

.modes button {
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  position: relative;
  flex: none;
  height: 48px;
  padding-inline: 1px;
  color: color-mix(in srgb, var(--st-text-soft) 75%, var(--st-muted));
  gap: 6px;
}

.modes button:focus-visible { outline: 2px solid var(--st-on); outline-offset: -2px; }

.iconify {
  flex: none;
  font-size: 16px;
}

.modes button:hover { color: var(--st-text); }

.modes button[aria-pressed=true] {
  color: var(--st-text);
}

.modes button[aria-pressed=true]::after {
  content: '';
  position: absolute;
  bottom: 2px;
  width: 28px;
  height: 3px;
  border-radius: var(--ea-radius-sm);
  background: var(--st-plan);
}

@container (width < 560px) {
  .modes { gap: 16px; }
  .modes button { gap: 4px; }
}

@container (width < 460px) {
  .modes { font-size: 13px; gap: 12px; }
  .modes button .iconify { display: none; }
}

@container (width < 410px) {
  .home-nav__inner { gap: 6px; }
  .modes { gap: 10px; }
}

@container (width < 326px) {
  .modes { gap: 5px; font-size: 12px; }
  .modes button { padding-inline: 0; }
}
</style>
