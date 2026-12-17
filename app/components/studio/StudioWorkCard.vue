<script setup lang="ts">
import type { Work } from '~/types/creative'
import { formatAssetDuration } from '~/utils/asset-format'
import { formatCount, resolveMediaUrl } from '~/utils/media'

const props = defineProps<{ work: Work, shelf?: boolean, featured?: boolean }>()
const { t } = useI18n()
const localePath = useLocalePath()
const watchPath = computed(() => localePath(`/watch/${props.work.id}`))
const author = computed(() => props.work.author?.nickname || t('创作者'))
const authorPath = computed(() => props.work.user_id ? localePath(`/author/${props.work.user_id}`) : '')
const duration = computed(() => formatAssetDuration(props.work.duration))
const hasProcess = computed(() => (props.work.show_process && props.work.canvas_id) || props.work.open_source === 1)
</script>

<template>
  <article class="show-card">
    <div class="show-card__cover">
      <NuxtLink :to="watchPath" class="work-link" :aria-label="work.title" tabindex="-1">
        <StudioWorkCover :work="work" />
        <span v-if="!featured" class="work-stats">
          <UIcon name="i-lucide-play" class="size-3" />{{ formatCount(work.view_count) }}
          <span v-if="duration" class="work-duration">{{ duration }}</span>
        </span>
        <span v-if="work.open_source === 1" class="show-card__open">
          <UIcon name="i-lucide-git-fork" class="size-3" />
          {{ t('开源') }}<template v-if="work.clone_count"> · {{ work.clone_count }}</template>
        </span>
      </NuxtLink>
      <StudioWorkLike :work="work" />
    </div>
    <div class="show-card__meta">
      <NuxtLink v-if="!shelf && authorPath" :to="authorPath" class="show-card__avatar" :aria-label="t('查看作者主页')" :title="author">
        <img v-if="work.author?.avatar" :src="resolveMediaUrl(work.author.avatar)" alt="" class="show-card__avatar-img" loading="lazy">
        <template v-else>{{ author.slice(0, 1) }}</template>
      </NuxtLink>
      <div class="show-card__text">
        <NuxtLink :to="watchPath" :title="work.title"><strong>{{ work.title }}</strong></NuxtLink>
        <NuxtLink v-if="!shelf && authorPath" :to="authorPath" class="show-card__author-link">{{ author }}</NuxtLink>
        <span v-else-if="!shelf">{{ author }}</span>
      </div>
      <NuxtLink
        v-if="hasProcess"
        :to="localePath(`/process/${work.id}`)"
        class="show-card__process"
        :aria-label="t('查看创作过程')"
      >
        <UIcon name="i-lucide-git-fork" class="size-4" />
        <span class="canvas-tip canvas-tip--up">{{ t('查看创作过程') }}</span>
      </NuxtLink>
    </div>
  </article>
</template>

<style scoped>
.work-link { display: block; height: 100%; }
.work-stats {
  position: absolute;
  inset: auto 0 0;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 26px 12px 9px;
  color: var(--color-white);
  background: linear-gradient(transparent, color-mix(in srgb, var(--color-black) 66%, transparent));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}
.work-duration { margin-left: auto; }
.show-card__open { pointer-events: none; }
.show-card__author-link {
  align-self: flex-start;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--st-muted);
}
.show-card__text a:hover { text-decoration: underline; }
.show-card__process .canvas-tip { left: auto; right: 0; transform: none; }
.show-card__process .canvas-tip::after { left: auto; right: 10px; transform: none; }
</style>
