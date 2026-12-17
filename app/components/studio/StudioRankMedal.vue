<script setup lang="ts">
defineProps<{ rank?: number }>()
const { t } = useI18n()
</script>

<template>
  <span class="rank-medal">
    <svg viewBox="0 0 112 78" fill="currentColor" aria-hidden="true">
      <g v-for="side in [1, -1]" :key="side" :transform="side < 0 ? 'translate(112 0) scale(-1 1)' : ''">
        <path d="M27 11Q-8 52 49 73" fill="none" stroke="currentColor" stroke-width="1.5" />
        <path d="M20 22Q21 8 36 3Q32 16 20 22M15 33Q8 21 16 9Q19 21 15 33M14 45Q3 40 3 23Q13 33 14 45M20 56Q7 57 0 42Q14 45 20 56M32 66Q18 70 7 58Q21 58 32 66M48 72Q32 81 20 71Q36 68 48 72"/>
        <path d="M15 32Q18 20 31 17Q25 29 15 32M14 44Q14 34 25 28Q22 40 14 44M20 56Q15 47 23 37Q25 48 20 56M32 66Q22 59 28 46Q35 57 32 66M47 72Q34 70 34 56Q46 64 47 72"/>
      </g>
    </svg>
    <template v-if="rank"><span class="sr-only">{{ t('名次') }}</span>{{ rank }}</template>
    <UIcon v-else name="i-lucide-trophy" />
  </span>
</template>

<style scoped>
.rank-medal {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 2.8em;
  aspect-ratio: 112 / 78;
  font: 600 32px/1 Georgia, serif;
  font-variant-numeric: lining-nums;
}
svg { position: absolute; inset: 0; width: 100%; }
</style>
