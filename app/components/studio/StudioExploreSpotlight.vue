<script setup lang="ts">
import type { RankWorkItem } from '~/types/creative'
import { formatAssetDuration } from '~/utils/asset-format'
import { formatCount, resolveMediaUrl } from '~/utils/media'

const props = defineProps<{ rows: RankWorkItem[] }>()
const { t } = useI18n()
const localePath = useLocalePath()
const selected = ref(0)
const active = computed(() => props.rows[selected.value] ?? props.rows[0])
const work = computed(() => active.value?.work)

function step(delta: number) {
  selected.value = (selected.value + delta + props.rows.length) % props.rows.length
}

watch(() => props.rows, () => { selected.value = 0 })
</script>

<template>
  <section v-if="work" class="show-page__inner spotlight" :aria-label="t('本周热门')">
    <NuxtLink :to="localePath(`/watch/${work.id}`)" class="spotlight__art" :aria-label="work.title" tabindex="-1">
      <img :key="work.id" :src="resolveMediaUrl(work.cover_url)" alt="" fetchpriority="high">
    </NuxtLink>
    <div class="spotlight__copy">
      <NuxtLink class="spotlight__label" :to="localePath('/rank')">
        <UIcon name="i-lucide-flame" class="size-4" />{{ t('本周热门') }}
        <UIcon name="i-lucide-chevron-right" class="size-3.5" />
      </NuxtLink>
      <h2 aria-live="polite">{{ work.title }}</h2>
      <div class="spotlight__info">
        <span>{{ work.author?.nickname || t('创作者') }}</span>
        <span v-if="work.category">{{ t(work.category) }}</span>
        <span v-if="work.duration">{{ formatAssetDuration(work.duration) }}</span>
        <span><UIcon name="i-lucide-play" class="size-3.5" />{{ formatCount(active?.views ?? work.view_count) }}</span>
      </div>
      <div class="spotlight__actions">
        <NuxtLink class="spotlight__play" :to="localePath(`/watch/${work.id}`)">
          <svg width="15" height="16" viewBox="0 0 15 16" aria-hidden="true"><path fill="currentColor" d="M1 2a1.5 1.5 0 0 1 2.25-1.3L14 6.7a1.5 1.5 0 0 1 0 2.6l-10.75 6A1.5 1.5 0 0 1 1 14Z" /></svg>{{ t('播放') }}
        </NuxtLink>
        <NuxtLink v-if="(work.show_process && work.canvas_id) || work.open_source === 1" :to="localePath(`/process/${work.id}`)">
          <UIcon name="i-lucide-workflow" class="size-4" />{{ t('查看创作过程') }}
        </NuxtLink>
      </div>
    </div>
    <div v-if="rows.length > 1" class="spotlight__reel" @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)">
      <button type="button" :aria-label="t('上一张')" @click="step(-1)">
        <UIcon name="i-lucide-chevron-left" class="size-5" />
      </button>
      <button
        v-for="(row, index) in rows"
        :key="row.work.id"
        class="spotlight__frame"
        type="button"
        :aria-label="row.work.title"
        :aria-pressed="index === selected"
        @click="selected = index"
      >
        <img :src="resolveMediaUrl(row.work.cover_url)" alt="" loading="lazy">
      </button>
      <button type="button" :aria-label="t('下一张')" @click="step(1)">
        <UIcon name="i-lucide-chevron-right" class="size-5" />
      </button>
    </div>
  </section>
</template>

<style scoped>
.spotlight {
  position: relative;
  display: flex;
  align-items: center;
  overflow: hidden;
  color: #fff;
  background: #101319;
  isolation: isolate;
}
.spotlight__art,
.spotlight__art::after {
  position: absolute;
  inset: 0;
}
.spotlight__art { z-index: -1; }
.spotlight__art img {
  width: 77%;
  margin-left: auto;
  height: 100%;
  object-fit: cover;
  object-position: center 33%;
  mask-image: linear-gradient(90deg, transparent, black 38%);
}
.spotlight__art::after {
  content: '';
  background: linear-gradient(90deg, #101319 6%, rgb(16 19 25 / 68%) 30%, transparent 64%),
    linear-gradient(0deg, rgb(3 5 10 / 70%), transparent 45%);
}
.spotlight__copy {
  padding-inline: clamp(28px, 3.4vw, 60px) 0;
  width: 46%;
}
.spotlight__label,
.spotlight__info,
.spotlight__actions,
.spotlight__actions a,
.spotlight__info span { display: flex; align-items: center; }
.spotlight__label {
  width: fit-content;
  gap: 5px;
  font-weight: 600;
  font-size: 14px;
  color: #ffb491;
}
.spotlight__label:hover { color: #fff; }
.spotlight h2 {
  margin: 12px 0;
  font-size: clamp(28px, 2.65vw, 44px);
  line-height: 1.24;
  font-weight: 750;
  overflow-wrap: break-word;
  word-break: keep-all;
  text-wrap: pretty;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.spotlight__info {
  font-size: 13px;
  color: rgb(255 255 255 / 78%);
  gap: 10px;
}
.spotlight__info span { gap: 5px; white-space: nowrap; }
.spotlight__info span:first-child {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
}
.spotlight__info span + span::before {
  content: '';
  height: 10px;
  width: 1px;
  margin-right: 5px;
  background: rgb(255 255 255 / 26%);
}
.spotlight__actions { gap: 10px; margin-top: 26px; }
.spotlight__actions a {
  gap: 7px;
  min-height: 40px;
  padding: 8px 16px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  color: white;
  background: rgb(255 255 255 / 16%);
  backdrop-filter: blur(14px);
}
.spotlight__actions .spotlight__play { color: #14151a; background: white; padding-inline: 24px; }
.spotlight__actions a:hover { opacity: .84; }
.spotlight__reel {
  position: absolute;
  bottom: 24px;
  right: 24px;
  display: flex;
  gap: 9px;
  align-items: center;
}
.spotlight__reel button {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: rgb(0 0 0 / 46%);
  cursor: pointer;
}
.spotlight__reel .spotlight__frame {
  overflow: hidden;
  border-radius: 7px;
  width: clamp(46px, 4.65vw, 78px);
  height: auto;
  aspect-ratio: 1.6;
  opacity: .68;
  outline: 1px solid rgb(255 255 255 / 30%);
  outline-offset: -1px;
}
.spotlight__frame img { width: 100%; height: 100%; object-fit: cover; object-position: center 33%; min-height: 0; }
.spotlight__reel .spotlight__frame[aria-pressed="true"],
.spotlight__reel .spotlight__frame:focus-visible { opacity: 1; outline: 2px solid white; outline-offset: 2px; }
.spotlight__reel button:hover { opacity: 1; background: rgb(0 0 0 / 72%); }
@media (prefers-reduced-motion: no-preference) {
  .spotlight__art img { animation: reveal .35s ease both; }
  .spotlight__frame { transition: opacity .2s; }
  @keyframes reveal { from { opacity: .4; } }
}
@media (max-width: 1060px) {
  .spotlight__copy { width: 58%; }
  .spotlight__reel { bottom: 18px; right: 18px; gap: 6px; }
  .spotlight__reel .spotlight__frame { width: 34px; aspect-ratio: 1; }
}
@media (max-width: 700px) {
  .spotlight { align-items: flex-end; }
  .spotlight__art img { width: 100%; mask-image: none; }
  .spotlight__art::after { background: linear-gradient(0deg, rgb(7 8 13 / 95%), rgb(7 8 13 / 55%) 43%, transparent 90%); }
  .spotlight__copy { width: 100%; padding: 0 16px 18px; }
  .spotlight__label { font-size: 12px; }
  .spotlight h2 { font-size: 23px; margin: 6px 0; }
  .spotlight__info { font-size: 12px; gap: 7px; }
  .spotlight__actions { margin-top: 14px; gap: 8px; }
  .spotlight__actions a, .spotlight__actions .spotlight__play { min-height: 34px; padding: 7px 12px; font-size: 12px; }
  .spotlight__reel { top: 12px; bottom: auto; right: 12px; }
  .spotlight__reel .spotlight__frame { display: none; }
}
</style>
