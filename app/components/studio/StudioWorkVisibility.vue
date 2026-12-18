<script setup lang="ts">
import type { WorkVisibility } from '~/utils/work-visibility'

const props = defineProps<{ canvasId?: number, sourceCanvasId?: number }>()
const hasCanvas = computed(() => !!(props.canvasId || props.sourceCanvasId))
const mode = defineModel<WorkVisibility>({ required: true })
const { t } = useI18n()
const { growth } = useStudioAppConfig()
const options = computed(() => ([
  { value: 'video', label: t('studio.publish.videoOnly') },
  { value: 'process', label: t('studio.publish.process') },
  { value: 'clone', label: t('studio.publish.clone') },
] as const).filter(option => option.value !== 'process' || props.canvasId))
const points = computed(() => Number(growth.value?.work_clone_points) || 0)
</script>

<template>
  <div class="publish-field">
    <span>{{ t('studio.publish.visibility') }}</span>
    <div v-if="hasCanvas" class="publish-tags" role="group" :aria-label="t('studio.publish.visibility')">
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        :class="{ 'is-on': mode === option.value }"
        :aria-pressed="mode === option.value"
        @click="mode = option.value"
      >
        {{ option.label }}
      </button>
    </div>
    <p class="text-xs leading-relaxed opacity-75" aria-live="polite">
      {{ mode === 'video' || !hasCanvas ? t('studio.publish.videoHint') : t('studio.publish.processHint') }}
      <template v-if="hasCanvas && mode === 'clone'">
        {{ t('studio.publish.cloneHint') }}
        {{ points > 0 ? t('开源作品可被做同款，每次被做同款作者得 {n} 积分', { n: points }) : t('开源作品可被做同款，获得推荐加权与积分') }}
      </template>
    </p>
  </div>
</template>
