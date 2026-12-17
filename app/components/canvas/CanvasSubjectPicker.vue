<script setup lang="ts">
import subjectApi from '~/api/subject'
import type { Subject, SubjectKind } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { subjectRefs } from '~/utils/subject-canvas'

const { t } = useI18n()

/**
 * 主体选择器（API.md 10.2）：给画布节点挑最多 4 个主体，任务请求带 subject_ids，
 * 服务端把主体参考图并入 inputs 并把 look 追加到提示词末尾。
 */
const props = withDefaults(defineProps<{
  open: boolean
  initialKeyword?: string
  selected?: number[]
  rows?: Record<number, Subject>
  looks?: Record<string, string>
  max?: number
}>(), {
  selected: () => [],
  max: 4,
})

const emit = defineEmits<{
  close: []
  /** 选中的主体 id 与对应的主体行（父组件可用来渲染 chip，省一次请求） */
  'update:selected': [ids: number[], rows: Subject[], looks: Record<string, string>]
}>()

const toast = useToast()
const localePath = useLocalePath()

const PAGE_SIZE = 18
const KIND_TABS: { value: SubjectKind | '', label: string }[] = [
  { value: '', label: t('全部') },
  { value: 'character', label: t('角色') },
  { value: 'scene', label: t('场景') },
  { value: 'prop', label: t('道具') },
]
const KIND_LABEL: Record<SubjectKind, string> = {
  character: t('角色'),
  scene: t('场景'),
  prop: t('道具'),
}
const KIND_ICON: Record<SubjectKind, string> = {
  character: 'i-lucide-user-round',
  scene: 'i-lucide-mountain',
  prop: 'i-lucide-box',
}

const kind = ref<SubjectKind | ''>('')
const keyword = ref('')
const picked = ref<number[]>([])
const pickedLooks = ref<Record<string, string>>({})
let keywordTimer: number | undefined

function notify(title: string, color: 'neutral' | 'error' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

const {
  items: subjects,
  busy,
  failed,
  loadingMore,
  hasMore,
  replacing,
  reload,
  loadMore,
} = useStudioPaged<Subject>({
  pageSize: PAGE_SIZE,
  query: () => [kind.value, keyword.value.trim()],
  async fetch(page, pageSize) {
    const q = keyword.value.trim()
    const res = await subjectApi.list({
      page,
      page_size: pageSize,
      keyword: q || undefined,
      ...(kind.value ? { kind: kind.value } : {}),
    })
    if (!res?.success || !res.data) {
      notify(res?.message || t('主体库加载失败'), 'error')
      return null
    }
    return { items: (res.data.items ?? []).map(row => ({ ...row, refs: Array.isArray(row.refs) ? row.refs : [] })), total: res.data.total }
  },
})

const rowById = ref<Record<number, Subject>>({})
// 已经锁过版本的节点使用该版本的造型与参考图，不能被翻页时取回的最新行覆盖。
const pickedRows = computed(() => picked.value.map(id => props.rows?.[id] ?? rowById.value[id]).filter((item): item is Subject => Boolean(item)))

function coverOf(item: Subject) {
  const url = item.cover_url || item.refs?.[0]?.url || ''
  return url ? resolveMediaUrl(url) : ''
}

function remember(item: Subject) {
  rowById.value = { ...rowById.value, [item.id]: item }
}

function toggle(item: Subject) {
  remember(item)
  if (picked.value.includes(item.id)) {
    picked.value = picked.value.filter(id => id !== item.id)
    return
  }
  if (picked.value.length >= props.max) {
    notify(t('最多引用 {n} 个主体', { n: props.max }), 'error')
    return
  }
  picked.value = [...picked.value, item.id]
}

function confirmPick() {
  const looks = Object.fromEntries(picked.value.filter(id => pickedLooks.value[id]).map(id => [id, pickedLooks.value[id]!]))
  emit('update:selected', [...picked.value], [...pickedRows.value], looks)
  emit('close')
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.open) {
    event.stopPropagation()
    emit('close')
  }
}

watch(subjects, (list) => {
  if (!list.length)
    return
  const next = { ...rowById.value }
  for (const row of list)
    next[row.id] = row
  rowById.value = next
})

watch(() => props.open, (open) => {
  if (!open)
    return
  picked.value = [...props.selected]
  pickedLooks.value = { ...props.looks }
  keyword.value = props.initialKeyword || ''
  kind.value = ''
  void reload()
}, { immediate: true })

watch(kind, () => {
  if (props.open)
    void reload()
})

watch(keyword, () => {
  window.clearTimeout(keywordTimer)
  keywordTimer = window.setTimeout(() => {
    if (props.open)
      void reload()
  }, 320)
})

onMounted(() => window.addEventListener('keydown', onKeydown, true))
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown, true)
  window.clearTimeout(keywordTimer)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="studio-modal-mask asset-picker-mask" @click.self="emit('close')" @pointerdown.stop @keydown.stop>
      <div class="studio-modal asset-picker subject-picker" role="dialog" aria-modal="true" aria-labelledby="subject-picker-title">
        <header class="asset-picker__head">
          <div>
            <h2 id="subject-picker-title">{{ t('引用主体') }}</h2>
            <p>{{ t('引用主体后会自动带上参考图并补充描述') }}</p>
          </div>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" @click="emit('close')">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>

        <div class="asset-picker__bar">
          <div class="show-tags show-tags--filters show-tags--scroll">
            <button
              v-for="tab in KIND_TABS"
              :key="tab.value"
              type="button"
              :class="{ 'is-on': kind === tab.value }"
              :aria-pressed="kind === tab.value"
              @click="kind = tab.value"
            >
              {{ tab.label }}
            </button>
          </div>
          <label class="projects-search asset-picker__search">
            <UIcon name="i-lucide-search" class="size-4" />
            <input v-model="keyword" type="search" autocomplete="off" :placeholder="t('搜索主体')">
          </label>
          <NuxtLink :to="localePath('/subjects')" class="subject-picker__manage" target="_blank">
            <UIcon name="i-lucide-library" class="size-4" />
            {{ t('管理主体库') }}
          </NuxtLink>
        </div>

        <div class="asset-picker__body">
          <StudioPaging
            root=".asset-picker__body"
            grid-class="asset-picker__grid"
            compact
            :loading="busy || replacing"
            :error="failed"
            :loading-more="loadingMore"
            :has-more="hasMore"
            :count="subjects.length"
            :empty-title="keyword.trim() ? t('common.shared.noMatch') : t('还没有主体')"
            :empty-description="keyword.trim()
              ? t('换个关键词试试')
              : t('把常用的角色、场景与道具存成主体，之后生成时一键引用，人物和场景更稳定。')"
            :load-more="loadMore"
          >
            <template #skeleton>
              <div v-for="n in 6" :key="n" class="asset-picker__item asset-picker__item--skeleton" aria-hidden="true">
                <USkeleton class="asset-picker__thumb" />
                <USkeleton class="mt-2 h-3 w-3/5" />
              </div>
            </template>
            <template #empty>
              <div class="subject-picker__empty">
                <span class="subject-picker__empty-mark">
                  <UIcon name="i-lucide-users-round" class="size-7" />
                </span>
                <strong>{{ keyword.trim() ? t('common.shared.noMatch') : t('还没有主体') }}</strong>
                <p>{{ keyword.trim()
                  ? t('换个关键词试试')
                  : t('把常用的角色、场景与道具存成主体，之后生成时一键引用，人物和场景更稳定。') }}</p>
                <NuxtLink v-if="!keyword.trim()" :to="localePath('/subjects')" class="subject-picker__empty-btn" target="_blank">
                  <UIcon name="i-lucide-plus" class="size-4" />
                  {{ t('去主体库新建') }}
                </NuxtLink>
              </div>
            </template>
            <div class="asset-picker__grid">
              <button
                v-for="item in subjects"
                :key="item.id"
                type="button"
                class="asset-picker__item"
                :class="{ 'is-on': picked.includes(item.id) }"
                :aria-pressed="picked.includes(item.id)"
                :title="item.look || item.name"
                @click="toggle(item)"
              >
                <span class="asset-picker__thumb">
                  <img v-if="coverOf(item)" :src="coverOf(item)" :alt="item.name" loading="lazy">
                  <UIcon v-else :name="KIND_ICON[item.kind]" class="size-8" />
                  <i>{{ KIND_LABEL[item.kind] }}</i>
                  <span class="asset-picker__check" :class="{ 'is-on': picked.includes(item.id) }">
                    <UIcon v-if="picked.includes(item.id)" name="i-lucide-check" class="size-3.5" />
                  </span>
                </span>
                <span class="asset-picker__name">{{ item.name }}</span>
              </button>
            </div>
          </StudioPaging>
        </div>

        <div v-if="pickedRows.length" class="subject-options nowheel" @wheel.stop>
          <div v-for="row in pickedRows" :key="row.id" class="subject-options__item">
            <span class="subject-options__name" :title="row.name">{{ row.name }}</span>
            <small v-if="row.version">v{{ row.version }}</small>
            <span class="subject-options__refs" :title="t('assets.subject.selectedRefs')">
              <img
                v-for="ref in subjectRefs(row, pickedLooks[row.id])"
                :key="ref.asset_id || ref.url"
                :src="resolveMediaUrl(ref.url)"
                :alt="ref.label"
              >
            </span>
            <UIcon v-if="row.voice_asset_id" name="i-lucide-audio-lines" class="size-4" :title="t('assets.subject.voiceHint')" />
            <StudioSubjectSelect
              v-if="row.looks?.length" class="appearance-select" :model-value="pickedLooks[row.id] ?? ''"
              :label="t('assets.subject.pickLook') + ' · ' + row.name"
              :items="[{ value: '', label: t('assets.subject.defaultLook') }, ...row.looks.map(look => ({ value: look.name, label: look.name }))]"
              @update:model-value="pickedLooks[row.id] = String($event)"
            />
            <button type="button" :aria-label="t('移除') + ' · ' + row.name" @click="toggle(row)">
              <UIcon name="i-lucide-x" class="size-3.5" />
            </button>
          </div>
        </div>
        <footer class="subject-picker__foot">
          <div class="subject-picker__picked">
            <span class="subject-picker__count">{{ t('已选 {n}/{max}', { n: picked.length, max: max }) }}</span>
          </div>
          <button type="button" class="subject-picker__clear" :disabled="!picked.length" @click="picked = []">{{ t('清空') }}</button>
          <button type="button" class="asset-picker__ok" @click="confirmPick">{{ t('确定') }}</button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.subject-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr));
  gap: 6px 16px;
  max-height: 22vh;
  overflow-y: auto;
  padding: 10px 20px;
  border-top: 1px solid color-mix(in srgb, currentColor 10%, transparent);
}
.subject-options__item, .subject-options__refs, .subject-options button {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}
.subject-options__name {
  min-width: 0;
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.subject-options small { opacity: .65; }
.subject-options__refs img {
  width: 30px;
  height: 30px;
  border-radius: 5px;
  object-fit: cover;
}
.subject-options .appearance-select { max-width: 36%; }
.subject-options button:not(.appearance-select) { padding: 5px; cursor: pointer; }
</style>
