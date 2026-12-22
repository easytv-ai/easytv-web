<script setup lang="ts">
defineProps<{ list?: boolean, loading?: boolean }>()
</script>

<template>
  <div class="asset-grid-container">
    <div class="media-grid" :class="{ 'in-list': list }">
      <template v-if="loading">
        <div v-for="n in 12" :key="n" class="asset-placeholder" aria-hidden="true">
          <USkeleton v-if="list" class="size-[18px] rounded-md" />
          <USkeleton class="placeholder-art" />
          <div class="placeholder-info">
            <USkeleton class="h-3.5 w-2/3" />
            <USkeleton class="h-3 w-2/5" />
            <USkeleton class="placeholder-project h-3 w-1/3" />
          </div>
          <template v-if="list">
            <USkeleton class="placeholder-column h-3 w-3/4" />
            <USkeleton class="placeholder-size h-3 w-3/5" />
            <USkeleton class="placeholder-column h-3 w-3/5" />
          </template>
        </div>
      </template>
      <slot v-else />
    </div>
  </div>
</template>

<style scoped>
.asset-grid-container { container: assets / inline-size; }
.media-grid {
  --asset-ratio: 1.62;
  --asset-row-columns: 22px 76px minmax(0, 1fr) minmax(0, 16%) 80px 95px 30px;
  --asset-row-gap: 14px;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(min(245px,100%), 1fr)); gap: 26px 18px;
}
.media-grid.in-list { grid-template-columns: minmax(0,1fr); gap: 0; }
.asset-placeholder {
  --ui-bg-elevated: var(--st-skel);
  display: grid; min-width: 0; gap: 10px; align-items: start;
}
.placeholder-art { width: 100%; aspect-ratio: var(--asset-ratio); border-radius: 13px; }
.placeholder-info { display: grid; align-items: center; grid-template-rows: 20px 18px 18px; gap: 3px; }
.in-list .asset-placeholder {
  grid-template-columns: var(--asset-row-columns); gap: var(--asset-row-gap); align-items: center;
  padding: 11px 8px; border-bottom: 1px solid var(--st-border);
}
.in-list .placeholder-art { border-radius: 7px; }
.in-list .placeholder-info { grid-template-rows: 20px 18px; }
.in-list .placeholder-project { display: none; }
@container assets (max-width: 780px) {
  .media-grid { --asset-row-columns: 20px 60px minmax(0,1fr) 75px 30px; --asset-row-gap: 8px; }
  .placeholder-column { display: none; }
  .in-list .placeholder-info { grid-template-rows: 20px 18px 18px; }
  .in-list .placeholder-project { display: block; }
}
@container assets (max-width: 520px) {
  .media-grid { --asset-ratio: 1.25; --asset-row-columns: 18px 48px minmax(0,1fr) 28px; --asset-row-gap: 6px; }
  .placeholder-size { display: none; }
}
@container assets (max-width: 510px) {
  .media-grid:not(.in-list) { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 18px 12px; }
}
</style>
