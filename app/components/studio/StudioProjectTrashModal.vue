<script setup lang="ts">
import projectApi, { type ProjectTrashPreview } from '~/api/project'

const props = defineProps<{
  id: number
  name: string
  preferred?: 'keep' | 'trash'
}>()
const emit = defineEmits<{
  close: [choice?: { trashAssets: boolean, remember: boolean }]
}>()
const { t } = useI18n()
const trashAssets = ref(props.preferred === 'trash')
const remember = ref(!!props.preferred)
const preview = ref<ProjectTrashPreview>()
const loading = ref(true)

async function check() {
  loading.value = true
  const result = await projectApi.trashPreview(props.id).catch(() => null)
  const data = result?.data
  if (result?.success && data && [data.generated, data.upload].every(n => Number.isSafeInteger(n) && n >= 0))
    preview.value = data
  loading.value = false
}
onMounted(check)
</script>

<template>
  <UModal :title="t('移到回收站')" :description="t('common.shared.trashConfirm', { name })">
    <template #body>
      <p v-if="loading" role="status" class="text-sm text-muted">{{ t('common.shared.loading') }}</p>
      <div v-else-if="!preview" class="flex items-center justify-between gap-3">
        <p role="alert" class="text-sm text-error">{{ t('projects.trash.previewFailed') }}</p>
        <UButton color="neutral" variant="outline" @click="check">{{ t('projects.purge.recheck') }}</UButton>
      </div>
      <fieldset v-else class="space-y-3 text-sm">
        <legend class="font-medium">{{ t('projects.trash.counts', { ...preview }) }}</legend>
        <label class="flex cursor-pointer items-start gap-2">
          <input v-model="trashAssets" class="mt-1 shrink-0" type="radio" name="project-assets" :value="false">
          {{ t('projects.trash.keep') }}
        </label>
        <label class="flex cursor-pointer items-start gap-2">
          <input v-model="trashAssets" class="mt-1 shrink-0" type="radio" name="project-assets" :value="true">
          {{ t('projects.trash.follow') }}
        </label>
        <p class="text-xs leading-5 text-muted">{{ t('projects.trash.restore') }}</p>
        <label class="flex cursor-pointer items-center gap-2 border-t border-default pt-3 text-muted">
          <input v-model="remember" type="checkbox">
          {{ t('projects.trash.remember') }}
        </label>
      </fieldset>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="outline" @click="emit('close')">{{ t('取消') }}</UButton>
        <UButton color="error" :disabled="!preview" @click="emit('close', { trashAssets, remember })">{{ t('移到回收站') }}</UButton>
      </div>
    </template>
  </UModal>
</template>
