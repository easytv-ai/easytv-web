<script setup lang="ts">
import { activeAssetUploads } from '~/utils/asset-upload-progress'

const { t } = useI18n()
</script>

<template>
  <div
    v-if="activeAssetUploads.size"
    class="pointer-events-none fixed bottom-16 left-1/2 z-[1000] grid w-80 max-w-[90vw] -translate-x-1/2 grid-cols-1 gap-2"
  >
    <div
      v-for="[id, upload] in activeAssetUploads"
      :key="id"
      class="rounded-xl bg-[#2c2c30] px-4 py-3 text-[13px] text-white shadow-xl"
    >
      <div class="flex items-center gap-2">
        <UIcon :name="upload.percent === 100 ? 'i-lucide-loader-circle' : 'i-lucide-upload'" class="size-4 shrink-0" :class="{ 'animate-spin': upload.percent === 100 }" />
        <span class="truncate">{{ upload.name }}</span>
        <span v-if="upload.percent === 100" class="ml-auto shrink-0" role="status">
          {{ t('assets.library.uploadProcessing') }}
        </span>
        <span v-else class="ml-auto shrink-0 tabular-nums" aria-hidden="true">
          {{ t('assets.library.uploadProgress', { percent: upload.percent }) }}
        </span>
      </div>
      <progress
        v-if="upload.percent < 100"
        class="mt-2 block h-1 w-full overflow-hidden rounded-full"
        :aria-label="upload.name"
        :value="upload.percent"
        max="100"
      />
    </div>
  </div>
</template>

<style scoped>
progress {
  appearance: none;
  background: #ffffff30;
}
progress::-webkit-progress-bar {
  background: transparent;
}
progress::-webkit-progress-value {
  background: white;
}
progress::-moz-progress-bar {
  background: white;
}
</style>
