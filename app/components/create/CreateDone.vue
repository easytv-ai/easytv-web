<script setup lang="ts">
import { resolveMediaUrl } from '~/utils/media'

const { t } = useI18n()

defineProps<{
  outputUrl: string
  title: string
  canvasHref: string
  canPublish: boolean
  aspect?: string
}>()

const emit = defineEmits<{
  publish: []
  restart: []
}>()
</script>

<template>
  <div class="create-card film-result">
    <div class="film-result__stage">
      <video
        :src="resolveMediaUrl(outputUrl)"
        :data-aspect="aspect"
        :aria-label="title || t('一句话成片')"
        controls
        playsinline
        preload="metadata"
      />
    </div>
    <div class="film-result__info">
      <h2>{{ title || t('一句话成片') }}</h2>
      <p v-if="canPublish">{{ t('成片已保存到资产库，可以直接发布为作品，或回到画布继续调整。') }}</p>
      <div class="film-result__actions">
        <button type="button" class="plan-btn plan-btn--solid" :disabled="!canPublish" @click="emit('publish')">
          <UIcon name="i-lucide-send" class="size-4 shrink-0" />
          {{ t('发布为作品') }}
        </button>
        <NuxtLink v-if="canvasHref" :to="canvasHref" class="plan-btn plan-btn--ghost">
          <UIcon name="i-lucide-layout-grid" class="size-4 shrink-0" />
          {{ t('在画布中打开') }}
        </NuxtLink>
        <button type="button" class="plan-btn" @click="emit('restart')">
          <UIcon name="i-lucide-plus" class="size-4 shrink-0" />
          {{ t('再做一条') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.film-result {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(240px, 30%);
  align-items: center;
  gap: clamp(24px, 3vw, 48px);
}

.film-result__stage {
  border-radius: var(--ea-radius-lg);
  background: var(--st-bg-deep);
}

video {
  display: block;
  width: 100%;
  max-height: 56dvh;
  margin-inline: auto;
  aspect-ratio: 16 / 9;
  object-fit: contain;
  border-radius: inherit;
  background: var(--color-black);
}

video[data-aspect="9:16"] {
  max-width: 31.5dvh;
  aspect-ratio: 9 / 16;
}

video[data-aspect="1:1"] {
  max-width: 56dvh;
  aspect-ratio: 1;
}

.film-result__info {
  padding-inline-end: clamp(0px, 2vw, 24px);
  overflow-wrap: anywhere;
}

h2 {
  margin: 0;
  font-size: clamp(20px, 2vw, 28px);
  font-weight: 650;
  letter-spacing: -0.02em;
  line-height: 1.3;
}

p {
  margin: 12px 0 0;
  color: var(--st-text-soft);
  font-size: 14px;
  line-height: 1.7;
}

.film-result__actions {
  display: grid;
  gap: 8px;
  margin-top: 24px;
}

.plan-btn {
  gap: 8px;
  text-decoration: none;
}

.plan-btn:not(.plan-btn--solid):hover {
  background: var(--st-hover);
}

.plan-btn:focus-visible,
video:focus-visible {
  outline: 2px solid var(--st-on);
  outline-offset: 3px;
}

@media (max-width: 760px) {
  .film-result {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
  }

  .film-result__info {
    padding: 0;
  }

  .film-result__actions {
    margin-top: 16px;
  }
}
</style>
