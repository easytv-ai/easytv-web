<script setup lang="ts">
import canvasApi from '~/api/canvas'
import type { CanvasSummary } from '~/types/creative'

const emit = defineEmits<{ restored: [] }>()
const { t } = useI18n()
const toast = useToast()
const open = ref(false)
const restoring = ref(false)
const { items, busy, failed, hasMore, loadMore, loadingMore, reload } = useStudioPaged<CanvasSummary & { deleted_at: number }>({
  pageSize: 20,
  async fetch(page, pageSize) {
    const res = await canvasApi.trash({ page, page_size: pageSize })
    return res?.success && res.data ? res.data : null
  },
})
watch(open, (v) => {
  if (v)
    void reload()
})
async function recover(id: number) {
  if (restoring.value)
    return
  restoring.value = true
  try {
    const res = await canvasApi.restore(id)
    if (!res?.success) {
      toast.add({ title: res?.message || t('恢复失败'), color: 'error' })
      return
    }
    emit('restored')
    toast.add({ title: t('已恢复') })
    await reload()
  }
  finally {
    restoring.value = false
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="t('projects.page.restoreCanvas')" :description="t('projects.page.restoreCanvasHint')">
    <UButton color="neutral" variant="outline" icon="i-lucide-workflow">{{ t('projects.page.canvasTrash') }}</UButton>
    <template #body>
      <div class="max-h-[50vh] overflow-y-auto">
        <button v-if="failed" type="button" class="text-sm text-primary" @click="reload()">{{ t('common.shared.reload') }}</button>
        <p v-else-if="busy || !items.length" class="text-sm text-muted">{{ busy ? t('common.shared.loading') : t('回收站是空的') }}</p>
        <div v-for="cv in items" :key="cv.id" class="flex items-center gap-3 py-2">
          <div class="min-w-0 flex-1">
            <p class="truncate">{{ cv.name }}</p>
            <small class="text-muted">{{ new Date(cv.deleted_at * 1000).toLocaleString() }} · #{{ cv.project_id }}</small>
          </div>
          <UButton variant="subtle" :disabled="restoring" @click="recover(cv.id)">{{ t('恢复') }}</UButton>
        </div>
        <UButton v-if="hasMore" variant="ghost" :loading="loadingMore" @click="loadMore()">{{ t('加载更多') }}</UButton>
      </div>
    </template>
  </UModal>
</template>
