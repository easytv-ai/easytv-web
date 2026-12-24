<script setup lang="ts">
import type { Asset } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'

const props = defineProps<{
  projectId: number
  name: string
  save: (url: string) => Promise<void>
}>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const toast = useToast()
const url = ref('')
const ready = ref(false)
const saving = ref(false)

function pick([asset]: Asset[]) {
  const value = asset?.url?.trim()
  // 项目接口最多保留 500 个字符，避免长地址截断后留下坏图。
  if (asset?.type !== 'image' || !value || [...value].length > 500) {
    toast.add({ title: t('assets.lifecycle.reselect'), color: 'error' })
    return
  }
  url.value = value
}

function reselect() {
  ready.value = false
  url.value = ''
}

function onImageError() {
  reselect()
  toast.add({ title: t('加载失败，请稍后重试'), color: 'error' })
}

async function submit() {
  if (saving.value || !ready.value) return
  saving.value = true
  try {
    await props.save(url.value)
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <CanvasAssetPicker
    v-if="!url"
    open
    single
    :project-id="projectId"
    :project-name="name"
    upload-source="cover"
    :accept="['image']"
    :title="t('选择封面')"
    @close="emit('close')"
    @pick="pick"
  />
  <UModal
    v-else
    open
    :title="t('更换封面')"
    :description="name"
    :dismissible="!saving"
    :close="!saving"
    :ui="{ content: 'max-w-md', description: 'break-all line-clamp-2' }"
    @update:open="!$event && !saving && emit('close')"
  >
    <template #body>
      <img
        class="aspect-[16/10] w-full rounded-xl bg-elevated object-cover"
        :src="resolveMediaUrl(url)"
        :alt="name"
        @load="ready = true"
        @error="onImageError"
      >
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap justify-end gap-2">
        <UButton class="me-auto" color="neutral" variant="soft" icon="i-lucide-images" :disabled="saving" @click="reselect">
          {{ t('选择封面') }}
        </UButton>
        <UButton color="neutral" variant="outline" :disabled="saving" @click="emit('close')">{{ t('取消') }}</UButton>
        <UButton color="neutral" :loading="saving" :disabled="!ready" @click="submit">{{ t('保存') }}</UButton>
      </div>
    </template>
  </UModal>
</template>

<style>
@import '~/assets/css/studio-parts/panels.css';
</style>
