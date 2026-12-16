<script setup lang="ts">
import canvasApi from '~/api/canvas'
import type { CanvasSummary, Subject } from '~/types/creative'
import { subjectCanvasQuery } from '~/utils/subject-canvas'

const props = defineProps<{ subject: Subject, lookName?: string }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const localePath = useLocalePath()
const toast = useToast()
const { teamId } = useWorkspace()
const selected = ref(0)
const look = ref(props.lookName || '')
const looks = computed(() => [
  { value: '', label: t('assets.subject.defaultLook') },
  ...(props.subject.looks ?? []).map(({ name }) => ({ value: name, label: name })),
])
const kind = ref<'image' | 'video'>('image')
const opening = ref(false)
const { items, loading, loadingMore, hasMore, reload, loadMore, failed } = useStudioPaged<CanvasSummary>({
  pageSize: 50,
  async fetch(page, pageSize) {
    const res = await canvasApi.list({ page, page_size: pageSize })
    return res?.success ? res.data : null
  },
})
const canvases = computed(() => [
  { value: 0, label: t('assets.subject.newCanvas') },
  ...items.value.map(({ id, name }) => ({ value: id, label: `${name} · #${id}` })),
])
onMounted(reload)
async function open() {
  if (opening.value || props.subject.team_id !== teamId.value)
    return
  opening.value = true
  try {
    const query = subjectCanvasQuery(props.subject, kind.value, selected.value, look.value)
    const failed = await navigateTo(localePath({ path: '/canvas', query }))
    if (failed)
      throw failed
    emit('close')
  }
  catch {
    toast.add({ title: t('assets.subject.canvasOpenFailed'), color: 'error' })
  }
  finally {
    opening.value = false
  }
}
</script>

<template>
  <UModal :open="true" :title="t('assets.subject.use')" :description="subject.name" @update:open="!$event && emit('close')">
    <template #body>
      <div class="grid gap-5">
        <div class="grid grid-cols-2 gap-2">
          <UButton color="neutral" :variant="kind === 'image' ? 'solid' : 'outline'" :aria-pressed="kind === 'image'" icon="i-lucide-image" class="justify-center" @click="() => { kind = 'image' }">
            {{ t('assets.subject.imageNode') }}
          </UButton>
          <UButton color="neutral" :variant="kind === 'video' ? 'solid' : 'outline'" :aria-pressed="kind === 'video'" icon="i-lucide-video" class="justify-center" @click="() => { kind = 'video' }">
            {{ t('assets.subject.videoNode') }}
          </UButton>
        </div>
        <p v-if="kind === 'video' && subject.voice_asset_id" class="text-sm text-muted">{{ t('assets.subject.voiceHint') }}</p>
        <div v-if="subject.looks?.length" class="target-field">
          {{ t('assets.subject.pickLook') }}
          <StudioSubjectSelect v-model="look" :items="looks" :label="t('assets.subject.pickLook')" :disabled="opening" />
        </div>
        <div class="target-field">
          {{ t('assets.subject.canvasTarget') }}
          <StudioSubjectSelect
            v-model="selected" :items="canvases" :label="t('assets.subject.chooseCanvas')"
            :searchable="canvases.length > 8" :disabled="opening"
          />
        </div>
        <UButton v-if="failed || hasMore || loading" color="neutral" variant="link" :loading="loading || loadingMore" @click="failed ? void reload() : void loadMore()">
          {{ failed ? t('assets.subject.retry') : t('assets.subject.nextPage') }}
        </UButton>
      </div>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" class="ml-auto" @click="emit('close')">{{ t('取消') }}</UButton>
      <UButton color="neutral" :loading="opening" trailing-icon="i-lucide-arrow-up-right" @click="open">{{ t('assets.subject.startCanvas') }}</UButton>
    </template>
  </UModal>
</template>

<style scoped>
.target-field { display: grid; gap: 8px; min-width: 0; font-size: 14px; }
</style>
