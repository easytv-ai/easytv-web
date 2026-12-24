<script setup lang="ts">
import projectApi from '~/api/project'
import type { Project } from '~/types/creative'

const props = defineProps<{
  current?: number
  currentName?: string
  workspaceCurrent: () => boolean
}>()
const choice = defineModel<number>({ required: true })
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
const projects = shallowRef<Pick<Project, 'id' | 'name'>[]>([])
const loading = ref(false)
const failed = ref(false)
let loaded = false
let disposed = false

// 只在展开时读项目。当前项目与全部资产始终可选，即使项目列表暂时不可用。
watch(open, (visible) => { if (visible) void loadProjects() })

async function loadProjects() {
  if (loaded || loading.value || !props.workspaceCurrent()) return
  loading.value = true
  failed.value = false
  try {
    const rows: typeof projects.value = []
    for (let page = 1; ; page++) {
      const res = await projectApi.list({ page, page_size: 100 })
      if (disposed || !props.workspaceCurrent()) return
      if (!res?.success || !res.data) {
        failed.value = true
        return
      }
      const batch = res.data.items ?? []
      rows.push(...batch.map(({ id, name }) => ({ id, name })))
      if (!batch.length || rows.length >= res.data.total) break
    }
    projects.value = rows
    loaded = true
  }
  catch {
    failed.value = true
  }
  finally {
    loading.value = false
  }
}
onBeforeUnmount(() => { disposed = true })

const items = computed(() => {
  const counts = new Map<string, number>()
  for (const { name } of projects.value) counts.set(name, (counts.get(name) ?? 0) + 1)
  const options = projects.value.map(({ id, name }) => ({
    value: id, label: (counts.get(name) ?? 0) > 1 ? `${name} · #${id}` : name || `#${id}`,
  }))
  const pinned = [{ value: -1, label: t('全部资产') }]
  if (props.current) {
    const name = options.find(item => item.value === props.current)?.label || props.currentName
    pinned.unshift({ value: props.current, label: [t('assets.library.currentProject'), name].filter(Boolean).join(' · ') })
  }
  return [pinned, options.filter(item => item.value !== props.current)]
})
const label = computed(() => items.value.flat().find(item => item.value === choice.value)?.label)
</script>

<template>
  <USelectMenu
    v-model="choice"
    v-model:open="open"
    :items="items"
    value-key="value"
    :portal="false"
    :title="label"
    :aria-label="label"
    :search-input="{ placeholder: t('搜索项目'), icon: 'i-lucide-search', autocomplete: 'off' }"
    :icon="choice === -1 ? 'i-lucide-folders' : 'i-lucide-folder'"
    trailing-icon="i-lucide-chevron-down"
    variant="none"
    size="sm"
    :loading="loading"
    :content="{ align: 'start', sideOffset: 6, collisionPadding: 12 }"
    :ui="{
      base: 'h-9 min-w-0 w-full cursor-pointer rounded-[10px] bg-elevated hover:bg-accented text-[13px]',
      leadingIcon: 'size-4 text-current',
      trailingIcon: 'size-4 text-current',
      content: 'z-50 w-72 max-w-[calc(100vw-48px)]',
      item: 'cursor-pointer rounded-lg px-2.5 py-2 text-[13px]',
      itemLabel: 'whitespace-normal wrap-anywhere',
      viewport: 'overscroll-contain',
    }"
  >
    <template #empty>{{ loading ? t('加载中…') : t('common.shared.noMatch') }}</template>
    <template #content-bottom>
      <UButton v-if="failed" block variant="ghost" color="neutral" icon="i-lucide-refresh-cw" @click="loadProjects">
        {{ t('assets.library.projectFailed') }}
      </UButton>
    </template>
  </USelectMenu>
</template>
