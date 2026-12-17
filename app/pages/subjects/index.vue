<script setup lang="ts">
import subjectApi, { type SubjectSort } from '~/api/subject'
import type { Subject, SubjectKind } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'

definePageMeta({ layout: 'studio', middleware: 'auth', keepalive: true })
const { t } = useI18n()
useHead(() => ({ title: t('主体库') }))

const { teamId, isTeam, canGenerate } = useWorkspace()
const { confirm } = useConfirm()
const toast = useToast()
const keyword = ref('')
const kind = ref<SubjectKind | ''>('')
const folder = ref('')
const tag = ref('')
const favorite = ref(false)
const sort = ref<SubjectSort>('updated')
const filters = ref<{ folders: string[], tags: string[] }>({ folders: [], tags: [] })
const filtered = computed(() => !!(keyword.value.trim() || folder.value || tag.value || favorite.value || kind.value))
const kinds = computed(() => ({
  character: { label: t('角色'), icon: 'i-lucide-user-round' },
  scene: { label: t('场景'), icon: 'i-lucide-mountain' },
  prop: { label: t('道具'), icon: 'i-lucide-box' },
}))
const sorts = computed(() => [
  { label: t('assets.subject.sortUpdated'), value: 'updated' },
  { label: t('assets.subject.sortNewest'), value: 'newest' },
  { label: t('assets.subject.sortUses'), value: 'uses' },
  { label: t('assets.subject.sortName'), value: 'name' },
])
const folders = computed(() => [
  { label: t('assets.subject.allFolders'), value: '' },
  ...filters.value.folders.map(value => ({ label: value, value })),
])
const tags = computed(() => [
  { label: t('assets.subject.allTags'), value: '' },
  ...filters.value.tags.map(value => ({ label: value, value })),
])
const detail = ref<{ row: Subject | null, edit: boolean, draft?: Partial<Subject> }>()
const target = ref<{ row: Subject, lookName?: string }>()
const extract = ref<'script' | 'video'>()
const imports = computed(() => [
  { label: t('assets.subject.fromVideo'), icon: 'i-lucide-film', onSelect: () => { extract.value = 'video' } },
  { label: t('assets.subject.fromScript'), icon: 'i-lucide-scroll-text', onSelect: () => { extract.value = 'script' } },
])
function notify(title: string, color: 'error' | 'success' = 'error') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}
const {
  items: subjects, busy, failed, loadingMore, hasMore, replacing, reload, loadMore, removeById, adopt,
} = useStudioPaged<Subject>({
  pageSize: 30,
  query: () => [teamId.value, kind.value, folder.value, tag.value, favorite.value, sort.value, keyword.value.trim()],
  async fetch(page, pageSize) {
    const scope = teamId.value
    const res = await subjectApi.list({
      page, page_size: pageSize, kind: kind.value || undefined, keyword: keyword.value.trim() || undefined,
      folder: folder.value || undefined, tag: tag.value || undefined, favorite: favorite.value ? 1 : undefined, sort: sort.value,
    })
    if (!res?.success || !res.data) {
      if (scope === teamId.value)
        notify(res?.message || t('主体库加载失败'))
      return null
    }
    return { items: res.data.items || [], total: res.data.total }
  },
})
const { generate, generating, progress, resume, retry, dialog } = useSubjectGeneration(refresh)
watch(subjects, (rows) => {
  resume(rows)
  const current = detail.value
  if (current?.row) {
    const updated = rows.find(row => row.id === current.row?.id)
    if (updated && updated.version !== current.row.version)
      current.row = updated
  }
})

let filterRequest = 0
const rev = ref(0)
async function refreshFilters() {
  const id = ++filterRequest
  const res = await subjectApi.filters()
  if (id !== filterRequest || !res?.success || !res.data)
    return
  filters.value = res.data
  if (!res.data.folders.includes(folder.value))
    folder.value = ''
  if (!res.data.tags.includes(tag.value))
    tag.value = ''
}
function refresh() {
  rev.value++
  void refreshFilters()
  void reload()
}
function clearFilters() {
  keyword.value = ''
  kind.value = ''
  tag.value = ''
  folder.value = ''
  favorite.value = false
}
const updating = reactive(new Set<number>())
async function toggleFavorite(item: Subject) {
  if (updating.has(item.id))
    return
  updating.add(item.id)
  try {
    const res = await subjectApi.favorite(item.id, !item.favorited)
    if (teamId.value !== item.team_id)
      return
    if (!res?.success || !res.data) {
      notify(res?.message || t('保存失败'))
      return
    }
    const row = subjects.value.find(s => s.id === item.id)
    if (row)
      row.favorited = res.data.favorited
    if (favorite.value && !res.data.favorited)
      removeById(item.id)
  }
  finally {
    updating.delete(item.id)
  }
}
function createSubject() {
  detail.value = { row: null, edit: true, draft: { folder: folder.value, tags: tag.value ? [tag.value] : [] } }
}
function duplicate(row: Subject) {
  detail.value = { row: null, edit: true, draft: { ...row, name: t('assets.subject.duplicateName', { name: row.name.slice(0, 42) }) } }
}
function useSubject(row: Subject, lookName?: string) {
  detail.value = undefined
  target.value = { row, lookName }
}
function generateRefs(row: Subject) {
  detail.value = undefined
  generate(row)
}
async function removeSubject(item: Subject) {
  if (!(await confirm({
    title: t('删除主体'),
    message: t('删除「{name}」？画布里已生成的内容不受影响。', { name: item.name }),
    confirmText: t('删除'),
    danger: true,
  })) || item.team_id !== teamId.value)
    return
  const res = await subjectApi.remove(item.id)
  if (!res?.success) {
    notify(res?.message || t('删除失败'))
    return
  }
  detail.value = undefined
  removeById(item.id)
  void refreshFilters()
  notify(t('已删除'), 'success')
}
function actions(item: Subject) {
  const disabled = generating(item.id)
  return [
    { label: t('编辑主体'), icon: 'i-lucide-pencil', disabled, onSelect: () => { detail.value = { row: item, edit: true } } },
    { label: t('assets.subject.genTitle'), icon: 'i-lucide-images', disabled, onSelect: () => generateRefs(item) },
    { label: t('assets.subject.duplicate'), icon: 'i-lucide-copy', onSelect: () => duplicate(item) },
    { label: t('删除'), icon: 'i-lucide-trash-2', color: 'error' as const, disabled, onSelect: () => removeSubject(item) },
  ]
}
function cover(row: Subject) {
  return resolveMediaUrl(row.cover_url || row.refs?.[0]?.url || '')
}

let active = false
let timer: ReturnType<typeof setTimeout> | undefined
function activate() {
  if (active)
    return
  active = true
  refresh()
}
function deactivate() {
  active = false
  clearTimeout(timer)
  target.value = undefined
}
watch(teamId, () => {
  filterRequest++
  clearFilters()
  filters.value = { folders: [], tags: [] }
  detail.value = undefined
  target.value = undefined
  extract.value = undefined
  adopt([], 0)
  if (active)
    refresh()
})
watch([kind, tag, folder, sort, favorite, keyword], (next, old) => {
  clearTimeout(timer)
  if (!active)
    return
  if (next[5] !== old[5] && keyword.value)
    timer = setTimeout(reload, 260)
  else
    void reload()
})
onMounted(activate)
onActivated(activate)
onDeactivated(deactivate)
onBeforeUnmount(deactivate)
</script>

<template>
  <section class="projects-page">
    <div class="show-page__inner">
      <div class="projects-stick">
        <StudioLibraryHeader v-model="keyword" :refresh="rev" :placeholder="t('搜索主体')">
          <UDropdownMenu v-if="canGenerate" :items="imports">
            <button class="extract-link" type="button">
              <UIcon name="i-lucide-scan-line" class="size-4" />{{ t('assets.subject.extract') }}
              <UIcon name="i-lucide-chevron-down" class="size-3" />
            </button>
          </UDropdownMenu>
          <button v-if="canGenerate" type="button" class="library-primary" @click="createSubject">
            <UIcon name="i-lucide-plus" class="size-4" />{{ t('新建主体') }}
          </button>
        </StudioLibraryHeader>
        <div class="projects-toolbar projects-toolbar--filters subject-tools">
          <div class="show-tags" role="group" :aria-label="t('类型')">
            <button :class="{ 'is-on': !kind }" :aria-pressed="!kind" @click="kind = ''">{{ t('全部') }}</button>
            <button v-for="(tab, key) in kinds" :key="key" :class="{ 'is-on': kind === key }" :aria-pressed="kind === key" @click="kind = key">
              {{ tab.label }}
            </button>
          </div>
          <div class="refine">
            <button class="star-filter" :aria-pressed="favorite" @click="favorite = !favorite">
              <UIcon name="i-lucide-star" class="size-4" />
              {{ t('assets.subject.favorites') }}
            </button>
            <StudioSubjectSelect
              v-if="filters.folders.length" v-model="folder" :items="folders" :class="{ filtered: folder }"
              :label="t('assets.subject.folder')" icon="i-lucide-folder" compact :searchable="folders.length > 8"
            />
            <StudioSubjectSelect
              v-if="filters.tags.length" v-model="tag" :items="tags" :class="{ filtered: tag }"
              :label="t('标签')" icon="i-lucide-tag" compact :searchable="tags.length > 8"
            />
            <StudioSubjectSelect
              v-model="sort" :items="sorts" :label="t('assets.library.sort')" icon="i-lucide-arrow-down-up" compact
            />
          </div>
        </div>
      </div>

      <StudioPaging
        grid-class="subject-grid"
        :loading="busy || replacing"
        :error="failed"
        :loading-more="loadingMore"
        :has-more="hasMore"
        :count="subjects.length"
        :load-more="loadMore"
      >
        <template #skeleton>
          <USkeleton v-for="n in 12" :key="n" class="aspect-[4/5] rounded-xl" />
        </template>
        <template #empty>
          <StudioEmpty
            compact
            :title="filtered ? t('common.shared.noMatch') : t('还没有主体')"
            :description="filtered ? t('换个关键词试试') : t('把常用的角色、场景与道具存成主体，之后生成时一键引用，人物和场景更稳定。')"
          />
          <div class="flex justify-center">
            <button v-if="filtered" class="extract-link" @click="clearFilters">{{ t('assets.subject.resetFilters') }}</button>
            <button v-else-if="canGenerate" class="extract-link" @click="createSubject">
              <UIcon name="i-lucide-plus" class="size-4" />{{ t('新建主体') }}
            </button>
          </div>
        </template>

        <div class="subject-grid">
          <article v-for="item in subjects" :key="item.id" class="tile">
            <button class="portrait" :aria-label="item.name" @click="detail = { row: item, edit: false }">
              <img v-if="cover(item)" :src="cover(item)" alt="" loading="lazy" decoding="async">
              <span v-else class="placeholder">
                <UIcon :name="kinds[item.kind].icon" class="size-10" />
                <span>{{ item.look || item.prompt || item.name }}</span>
              </span>
              <span class="category">{{ kinds[item.kind].label }}</span>
              <span v-if="item.refs?.length" class="ref-count" :title="t('assets.subject.refCount', { n: item.refs.length })">
                <UIcon v-if="item.voice_asset_id" name="i-lucide-audio-lines" />
                <UIcon name="i-lucide-images" />{{ item.refs.length }}
              </span>
            </button>
            <button
              class="fav" :aria-pressed="!!item.favorited" :disabled="updating.has(item.id)"
              :aria-label="item.favorited ? t('取消收藏') : t('收藏')" @click="toggleFavorite(item)"
            >
              <UIcon name="i-lucide-star" class="size-4" />
            </button>
            <div class="tile-body">
              <div class="tile-title">
                <button class="truncate" :title="item.name" @click="detail = { row: item, edit: false }">{{ item.name }}</button>
                <UDropdownMenu v-if="canGenerate && item.mine" :items="actions(item)">
                  <button class="more" :aria-label="t('assets.subject.moreActions')"><UIcon name="i-lucide-ellipsis" class="size-5" /></button>
                </UDropdownMenu>
              </div>
              <div v-if="generating(item.id)" class="status" role="status">
                <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />
                {{ t('生成中') }} {{ progress(item.id)?.done || 0 }}/{{ progress(item.id)?.total || item.generation_task_ids?.length }}
              </div>
              <button v-else-if="progress(item.id)?.error || progress(item.id)?.failed.length" class="status retry" :title="progress(item.id)?.error" @click="retry(item)">
                <UIcon name="i-lucide-refresh-cw" class="size-4" />
                {{ progress(item.id)?.failed.length ? t('assets.subject.genRetry') : t('assets.subject.retry') }}
              </button>
              <div v-else class="tile-bottom">
                <span class="truncate" :title="[item.folder, ...(item.tags || [])].filter(Boolean).join(' · ')">
                  {{ item.looks?.length ? t('assets.subject.lookCount', { n: item.looks.length + 1 }) : item.folder || item.tags?.[0] || t('assets.subject.useCount', { n: item.uses }) }}
                </span>
                <button v-if="canGenerate" class="use" @click="useSubject(item)">
                  {{ t('assets.subject.use') }}<UIcon name="i-lucide-arrow-up-right" class="size-3.5" />
                </button>
              </div>
            </div>
          </article>
        </div>
      </StudioPaging>
      <button v-if="failed" class="extract-link mx-auto" @click="refresh">{{ t('重试') }}</button>
    </div>

    <StudioSubjectDetail
      :open="!!detail" :subject="detail?.row ?? null" :edit="detail?.edit" :draft="detail?.draft"
      :kind="kind || 'character'" :team="isTeam" :generating="!!detail?.row && generating(detail.row.id)"
      @close="detail = undefined" @saved="refresh" @use="useSubject" @generate="generateRefs" @remove="removeSubject"
    />
    <StudioSubjectGenerate :dialog="dialog" />
    <StudioSubjectTarget v-if="target" :subject="target.row" :look-name="target.lookName" @close="target = undefined" />
    <StudioSubjectExtract v-if="extract" :mode="extract" :folder="folder" @close="extract = undefined" @saved="refresh" />
  </section>
</template>
<style>
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio-parts/growth-pages.css';
</style>
<style scoped>
.subject-tools { margin: 16px 0 8px; gap: 12px; flex-wrap: wrap; justify-content: space-between; }
.subject-tools .show-tags { flex: 1 0 auto; max-width: 100%; }
.refine, .star-filter, .extract-link, .tile-title, .tile-bottom, .use, .status, .ref-count { display: flex; align-items: center; }
.refine { gap: 6px; flex-wrap: wrap; }
.star-filter, .extract-link { gap: 6px; border-radius: var(--ea-radius-md); color: var(--st-text-soft); font-size: 13px; font-weight: 500; min-height: 34px; padding: 0 8px; }
.extract-link { border: 1px solid var(--st-chip-border); min-height: 38px; padding: 0 14px; color: var(--st-text); }
.extract-link:hover, .star-filter:hover, .more:hover { background: var(--st-card); color: var(--st-text); }
.star-filter[aria-pressed="true"] { color: var(--st-plan); background: var(--st-plan-soft); }
.tile { min-width: 0; position: relative; border-radius: var(--ea-radius-xl, 16px); overflow: hidden; background: var(--st-card); border: 1px solid var(--st-border); transition: border-color .18s, box-shadow .18s; }
.tile:hover, .tile:focus-within { border-color: var(--st-chip-border); box-shadow: var(--st-shadow-soft); }
.portrait { display: grid; width: 100%; position: relative; aspect-ratio: 1.08; overflow: hidden; background: var(--st-bg); }
.portrait img { position: absolute; inset: 0; height: 100%; width: 100%; object-fit: cover; object-position: center 35%; }
@media (prefers-reduced-motion: no-preference) {
  .portrait img { transition: transform .26s; }
  .portrait:hover img { transform: scale(1.035); }
}
.placeholder { position: absolute; inset: 0; color: var(--st-muted); display: grid; justify-items: center; align-content: center; padding: 16% 14%; gap: 10px; background: linear-gradient(150deg, var(--st-plan-soft), var(--st-card)); }
.placeholder span { font-size: 13px; line-height: 1.6; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; overflow-wrap: anywhere; }
.fav, .category, .ref-count { position: absolute; background: rgb(10 11 14 / 54%); color: white; backdrop-filter: blur(12px); font-size: 12px; }
.fav, .more { width: 30px; height: 30px; display: grid; place-items: center; border-radius: 50%; }
.fav { top: 10px; right: 10px; }
.fav[aria-pressed="true"] { color: #ffcf52; background: #292316d9; }
.fav:hover { background: rgb(10 11 14 / 78%); }
.category, .ref-count { border-radius: 7px; padding: 3px 8px; gap: 5px; }
.category { top: 12px; left: 12px; }
.ref-count { bottom: 10px; right: 10px; }
.tile-body { padding: 9px 14px 13px; }
.tile-title, .tile-bottom { justify-content: space-between; gap: 6px; min-height: 30px; }
.tile-title { font-size: 15px; font-weight: 600; }
.more { flex: none; color: var(--st-muted); margin-right: -6px; }
.tile-bottom, .status { font-size: 12px; color: var(--st-muted); }
.status, .use { gap: 4px; min-height: 30px; }
.use { color: var(--st-text); font-weight: 550; flex-shrink: 0; }
.use:hover, .tile-title button:hover { color: var(--st-plan); }
.retry { color: var(--ui-error); }
@media (max-width: 720px) {
  .tile-body { padding: 6px 10px 8px; }
  .refine { flex-wrap: nowrap; overflow-x: auto; max-width: 100%; scrollbar-width: none; }
  .refine > * { flex-shrink: 0; }
  .star-filter { padding: 0 5px; font-size: 12px; }
  .tile-bottom { flex-wrap: wrap; gap: 0 5px; }
  .tile-title { font-size: 14px; }
  .placeholder span { -webkit-line-clamp: 1; }
  .extract-link { padding: 0 9px; }
  :deep(.library-actions) { flex-wrap: wrap; }
  :deep(.library-search) { min-width: 138px; }
}
</style>
