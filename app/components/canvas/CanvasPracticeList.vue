<script setup lang="ts">
import type { PracticeProgress, PracticeStep } from '~/utils/canvas-practice'

const props = defineProps<{
  steps: PracticeStep[]
  progress: PracticeProgress
  stepIndex: number
  disabled: boolean
}>()

const emit = defineEmits<{ goto: [index: number] }>()
const { t } = useI18n()
const listEl = ref<HTMLElement | null>(null)

function revealStep() {
  listEl.value?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' })
}

onMounted(revealStep)
watch(() => props.stepIndex, revealStep, { flush: 'post' })
</script>

<template>
  <nav ref="listEl" class="lesson-list" :aria-label="t('跟练步骤清单')">
    <button
      v-for="item in progress.items"
      :key="item.id"
      type="button"
      :aria-current="item.index === stepIndex ? 'step' : undefined"
      :class="{ 'is-checked': item.checked }"
      :disabled="disabled"
      :title="t(steps[item.index]!.title)"
      @click="emit('goto', item.index)"
    >
      <span>
        <UIcon v-if="item.checked" name="i-lucide-check" class="size-3.5" />
        <template v-else>{{ String(item.index + 1).padStart(2, '0') }}</template>
      </span>
      <strong>{{ t(steps[item.index]!.title) }}</strong>
      <UIcon v-if="item.index === stepIndex" name="i-lucide-chevron-right" class="size-4" />
    </button>
  </nav>
</template>

<style scoped>
.lesson-list {
  min-height: 0;
  padding: 0 10px;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

button {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 8px 10px;
  border-radius: 10px;
  color: var(--st-muted);
  cursor: pointer;
  text-align: start;
}

button:hover:enabled {
  background: var(--st-hover);
  color: var(--st-text);
}

button:disabled { cursor: default; }
button:focus-visible { outline-offset: -2px; }

button > span:first-child {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  flex: none;
  border: 1px solid var(--st-float-border);
  border-radius: 50%;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

strong {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 500;
}

.is-checked { color: var(--st-text-soft); }

[aria-current] {
  background: var(--st-hover);
  color: var(--st-text);
}

[aria-current] > span:first-child {
  background: var(--st-on);
  color: var(--st-on-text);
  border-color: transparent;
}

[aria-current] strong { font-weight: 650; }

@media (min-width: 861px) and (max-height: 720px) {
  button { padding-block: 6px; }
}
</style>
