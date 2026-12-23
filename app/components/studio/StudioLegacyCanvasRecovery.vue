<script setup lang="ts">
import projectApi from '~/api/project'
import type { Project } from '~/types/creative'

const props = defineProps<{ project: Project }>()
const emit = defineEmits<{ close: [], restored: [] }>()
const { t } = useI18n()
const toast = useToast()
const busy = ref(false)
const capture = useStudioRemovalScope(() => String(props.project.id))
const { valid, owns } = capture()

async function recover() {
  if (busy.value)
    return
  if (!valid() || !owns(props.project)) {
    toast.add({ title: t('common.shared.purgeReload'), color: 'error' })
    emit('close')
    return
  }
  busy.value = true
  try {
    const res = await projectApi.recoverCanvases(props.project.id)
    if (!valid())
      return
    if (!res?.success) {
      toast.add({ title: res?.message || t('恢复失败'), color: 'error' })
      return
    }
    toast.add({ title: t('已恢复') })
    emit('restored')
    emit('close')
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <UModal
    open :dismissible="!busy" :close="!busy"
    :title="t('projects.page.recoverLegacy', { n: project.legacy_canvases })"
    :description="project.name" @update:open="!$event && emit('close')"
  >
    <template #body>
      <p>{{ t('projects.page.recoverLegacyHint') }}</p>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" :disabled="busy" @click="emit('close')">{{ t('取消') }}</UButton>
      <UButton :loading="busy" @click="recover">{{ t('恢复') }}</UButton>
    </template>
  </UModal>
</template>
