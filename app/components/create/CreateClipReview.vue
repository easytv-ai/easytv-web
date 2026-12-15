<script setup lang="ts">
const props = defineProps<{
  clips: { id: string, url: string, shot: number, seconds: number }[]
  aspect?: string
  disabled?: boolean
}>()

const { t } = useI18n()
const player = ref<HTMLVideoElement | null>(null)
const list = ref<HTMLOListElement | null>(null)
const index = ref(0)
const current = computed(() => props.clips[index.value])

watch(() => props.clips, () => {
  index.value = 0
})
watch(() => props.disabled, (disabled) => {
  if (disabled)
    player.value?.pause()
})

async function playClip(next: number) {
  if (props.disabled || !props.clips[next])
    return
  index.value = next
  await nextTick()
  if (props.disabled || !player.value || index.value !== next)
    return

  // 连播时只滚动镜头列表，避免把手机上的播放器滚出视口。
  const rail = list.value
  const item = rail?.children[next] as HTMLElement | undefined
  if (rail && item) {
    const bottom = item.offsetTop + item.offsetHeight
    if (item.offsetTop < rail.scrollTop)
      rail.scrollTop = item.offsetTop
    else if (bottom > rail.scrollTop + rail.clientHeight)
      rail.scrollTop = bottom - rail.clientHeight
  }
  try {
    await player.value.play()
  }
  catch {
    // 快速切换或浏览器阻止连播时，仍可用原生控件播放当前镜头。
  }
}
</script>

<template>
  <div v-if="current" class="clip-review">
    <div class="clip-review__stage">
      <video
        ref="player"
        :src="current.url"
        :data-aspect="aspect"
        :aria-label="t('create.timeline.clip.shot', { n: current.shot || index + 1 })"
        :inert="disabled"
        controls
        muted
        playsinline
        preload="metadata"
        @ended="playClip(index + 1)"
      />
    </div>
    <div class="clip-review__rail">
      <header>
        <h3>{{ t('镜头') }}</h3>
        <span aria-live="polite">{{ index + 1 }} / {{ clips.length }}</span>
      </header>
      <ol ref="list" :aria-label="t('镜头')">
        <li v-for="(clip, i) in clips" :key="clip.id">
          <button
            type="button"
            :aria-current="index === i ? 'true' : undefined"
            :disabled="disabled"
            @click="playClip(i)"
          >
            <UIcon name="i-lucide-circle-play" class="size-4 shrink-0" />
            <span>{{ t('create.timeline.clip.shot', { n: clip.shot || i + 1 }) }}</span>
            <small v-if="clip.seconds > 0">{{ t('create.timeline.clip.seconds', { s: clip.seconds }) }}</small>
          </button>
        </li>
      </ol>
    </div>
  </div>
</template>

<style scoped>
.clip-review {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(212px, 26%);
  gap: 20px;
}

.clip-review__stage {
  min-width: 0;
  border-radius: var(--ea-radius-lg);
  background: var(--st-bg-deep);
}

video {
  display: block;
  width: 100%;
  max-height: 48dvh;
  margin-inline: auto;
  aspect-ratio: 16 / 9;
  object-fit: contain;
  border-radius: inherit;
  background: var(--color-black);
}

video[data-aspect="9:16"] {
  max-width: 27dvh;
  aspect-ratio: 9 / 16;
}

video[data-aspect="1:1"] {
  max-width: 48dvh;
  aspect-ratio: 1;
}

.clip-review__rail {
  display: flex;
  min-height: 0;
  flex-direction: column;
  gap: 12px;
  font-variant-numeric: tabular-nums;
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

header span {
  color: var(--st-text-soft);
  font-size: 13px;
}

ol {
  position: relative;
  flex: 1;
  height: 0;
  overflow-y: auto;
  margin: 0;
  padding: 0;
  list-style: none;
}

li + li {
  margin-top: 4px;
}

button {
  display: flex;
  width: 100%;
  min-height: 44px;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: var(--ea-radius-md);
  text-align: start;
  color: var(--st-text);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

button small {
  margin-inline-start: auto;
  font-size: 12px;
  opacity: 0.8;
}

button:enabled:hover {
  background: var(--st-hover);
}

button[aria-current="true"],
button[aria-current="true"]:hover {
  color: var(--st-on-text);
  background: var(--st-on);
}

button:disabled {
  cursor: default;
}

button:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -4px;
}

video:focus-visible {
  outline: 2px solid var(--st-on);
  outline-offset: 3px;
}

@media (max-width: 760px) {
  .clip-review {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }

  ol {
    flex: none;
    height: auto;
    max-height: min(28dvh, 236px);
  }
}
</style>
