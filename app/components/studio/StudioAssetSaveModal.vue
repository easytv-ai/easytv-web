<script setup lang="ts">
import assetApi from '~/api/asset'
import { useStudioRemovalScope } from '~/composables/useStudioRemovalScope'
import type { Asset, AssetLibraryCategory } from '~/types/creative'
import { assetCategories, assetInProjectTrash, canRequestFileCleanup, defaultLibraryCategory, fileCleanupSummary } from '~/utils/asset-library'
import { resolveMediaUrl } from '~/utils/media'

const props = defineProps<{ assetId: number, expectedUrl?: string }>()
const emit = defineEmits<{ close: [], changed: [] }>()
const { t } = useI18n()
const { teamId } = useWorkspace()
const capture = useStudioRemovalScope(() => String(props.assetId))
const { valid, owns } = capture()
const toast = useToast()
const item = shallowRef<Asset>()
const category = ref<AssetLibraryCategory>('other')
const saving = ref(false)
const error = ref('')
const removing = ref(false)
const protectedByTrash = computed(() => !!item.value && assetInProjectTrash(item.value))
const lastEntry = computed(() => removing.value && !!item.value && canRequestFileCleanup(item.value, 'library'))
const title = computed(() => {
  if (removing.value) return t('assets.library.unsave')
  if (item.value?.library_category) return t('assets.library.manageSaved')
  return teamId.value ? t('assets.library.saveTeam') : t('assets.library.savePersonal')
})

onMounted(async () => {
  const res = await assetApi.get(props.assetId).catch(() => null)
  const row = res?.data
  if (!res?.success || !row || row.id !== props.assetId || !valid()
    || !owns(row) || row.purpose === 'auxiliary' || row.retention_status === 'expired'
    || (props.expectedUrl && resolveMediaUrl(props.expectedUrl) !== resolveMediaUrl(row.url))) {
    error.value = t('assets.library.notAllowed')
    return
  }
  category.value = row.library_category || defaultLibraryCategory(row.type)
  item.value = row
})

async function submit() {
  const asset = item.value
  if (!asset || saving.value || error.value || (removing.value && protectedByTrash.value)) return
  if (!valid() || !owns(asset)) {
    error.value = t('assets.library.notAllowed')
    item.value = undefined
    return
  }
  saving.value = true
  try {
    const res = await assetApi.setLibrary(asset.id, removing.value ? '' : category.value, asset.library_category || '', lastEntry.value).catch(() => null)
    if (!valid()) {
      emit('close')
      return
    }
    if (!res?.success) {
      if (res?.data?.reason === 'library_changed') {
        error.value = t('assets.library.categoryChanged')
        item.value = undefined
        emit('changed')
      }
      else {
        toast.add({ title: res?.message || t('保存失败'), color: 'error' })
      }
      return
    }
    const files = fileCleanupSummary(t)
    if (removing.value && res.data) files.add(res.data, [asset.id])
    toast.add({
      title: removing.value ? t('assets.library.unsaved') : t('assets.library.saved'),
      description: files.description(),
      duration: files.paused() ? 8000 : undefined,
      color: 'success',
    })
    emit('changed')
    emit('close')
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <UModal :open="true" :title="title" :description="removing ? t('assets.library.unsaveHint') : t('assets.library.saveHint')" :dismissible="!saving" :ui="{ content: 'max-w-md' }" @update:open="!$event && !saving && emit('close')">
    <template #body>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else-if="!item" role="status">{{ t('加载中…') }}</p>
      <template v-else>
        <div class="flex items-center gap-3">
          <img v-if="item.type === 'image' || item.cover_url" :src="resolveMediaUrl(item.type === 'image' ? item.url : item.cover_url)" class="size-14 rounded-lg object-cover" alt="">
          <UIcon v-else :name="item.type === 'audio' ? 'i-lucide-audio-lines' : 'i-lucide-file'" class="size-7 shrink-0" />
          <p class="truncate font-medium" :title="item.name">{{ item.name }}</p>
        </div>
        <p v-if="item.library_category && protectedByTrash" class="mt-4 text-sm text-warning" role="alert">{{ t('assets.removal.recovering') }}</p>
        <p v-if="lastEntry" class="mt-4 text-sm text-warning" role="alert">{{ t('assets.lifecycle.lastEntry') }}</p>
        <div v-if="!removing" class="mt-5 grid grid-cols-3 gap-2" role="group" :aria-label="t('assets.library.categories')">
          <button
            v-for="option in assetCategories" :key="option.value" type="button"
            class="flex flex-col items-center gap-1.5 rounded-xl border px-1 py-3 text-sm transition-colors"
            :class="category === option.value ? 'border-inverted bg-inverted text-inverted' : 'border-default hover:bg-elevated'"
            :disabled="saving" :aria-pressed="category === option.value" @click="category = option.value"
          >
            <UIcon :name="option.icon" class="size-5" />
            {{ t(option.label) }}
          </button>
        </div>
      </template>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap items-center justify-end gap-2">
        <UButton v-if="item?.library_category && !removing" class="mr-auto" variant="ghost" color="error" :disabled="saving || protectedByTrash" @click="() => { removing = true }">{{ t('assets.library.unsave') }}</UButton>
        <UButton color="neutral" variant="outline" :disabled="saving" @click="emit('close')">{{ t('取消') }}</UButton>
        <UButton v-if="item" :color="removing ? 'error' : 'neutral'" :disabled="!removing && category === item.library_category" :loading="saving" @click="submit">{{ removing ? t('assets.library.unsave') : t('保存') }}</UButton>
      </div>
    </template>
  </UModal>
</template>
