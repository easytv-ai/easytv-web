<script setup lang="ts">
import subjectApi from '~/api/subject'
import type { Subject } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'

const props = defineProps<{ subject: Subject, busy: boolean }>()
const emit = defineEmits<{ preview: [url: string] }>()
const selected = defineModel<Subject | null>({ required: true })
const { t, locale } = useI18n()
const loading = ref(true)
const failed = ref(false)
const versions = ref<Subject[]>([])
const kindLabel = computed(() => ({ character: t('角色'), scene: t('场景'), prop: t('道具') }))

async function load() {
  loading.value = true
  failed.value = false
  try {
    const res = await subjectApi.versions(props.subject.id)
    if (!res.success || !res.data) {
      failed.value = true
      return
    }
    const { versions: rows, version } = res.data
    versions.value = (rows ?? []).filter(row => row.version && row.version < version)
    selected.value = versions.value[0] ?? null
  }
  catch {
    failed.value = true
  }
  finally {
    loading.value = false
  }
}

function date(seconds: number) {
  return new Date(seconds * 1000).toLocaleString(locale.value, { dateStyle: 'short', timeStyle: 'short' })
}

onMounted(load)
</script>

<template>
  <div class="subject-history">
    <div v-if="failed" class="notice">
      {{ t('版本历史加载失败') }}
      <button type="button" class="secondary" @click="load">{{ t('重试') }}</button>
    </div>
    <div v-else-if="loading || !selected" class="notice">
      {{ loading ? t('加载中…') : t('assets.subject.noHistory') }}
    </div>
    <template v-else>
      <div class="versions">
        <button v-for="row in versions" :key="row.version" type="button" :disabled="busy" :aria-pressed="row.version === selected.version" @click="selected = row">
          v{{ row.version }}<small v-if="row.created_at">{{ date(row.created_at) }}</small>
        </button>
      </div>
      <div class="compare">
        <article v-for="(row, index) in [subject, selected]" :key="row.version">
          <b>{{ index ? '' : t('当前') }} v{{ row.version }}</b>
          <h3>{{ row.name }} · {{ kindLabel[row.kind] }}</h3>
          <small v-if="row.folder || row.tags?.length">{{ [row.folder, ...row.tags ?? []].filter(Boolean).join(' / ') }}</small>
          <audio v-if="row.voice_url" :src="resolveMediaUrl(row.voice_url)" controls preload="none" :aria-label="t('音色')" />
          <section v-for="(look, i) in [row, ...row.looks ?? []]" :key="i">
            <strong>{{ i ? look.name : t('assets.subject.defaultLook') }}</strong>
            <div v-if="look.refs?.length" class="refs">
              <button v-for="(image, j) in look.refs" :key="image.asset_id" type="button" :title="image.label || t('查看大图')" @click="emit('preview', resolveMediaUrl(image.url))">
                <img :src="resolveMediaUrl(image.url)" :alt="image.label || t('视图 {n}', { n: j + 1 })">
              </button>
            </div>
            <p>{{ look.look || t('assets.subject.noLook') }}</p>
          </section>
          <p v-if="row.prompt && row.prompt !== row.look">{{ row.prompt }}</p>
        </article>
      </div>
    </template>
  </div>
</template>

<style scoped>
.subject-history { min-height: 0; display: flex; flex-direction: column; gap: 16px; padding: 16px 22px; }
.notice { margin: auto; display: grid; justify-items: center; gap: 12px; color: var(--st-muted); }
.versions { display: flex; flex-shrink: 0; gap: 6px; overflow-x: auto; padding-bottom: 4px; }
.versions button { flex: none; }
.versions button[aria-pressed="true"] { background: var(--st-plan-soft); color: var(--st-plan); }
.compare { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); overflow-y: auto; overscroll-behavior: contain; gap: 12px; }
article { padding: 18px; background: var(--st-bg); border-radius: var(--ea-radius-lg); overflow-wrap: anywhere; }
b { color: var(--st-plan); font-size: 13px; }
h3 { margin: 8px 0; font-size: 18px; }
section { margin: 18px 0; }
audio { width: 100%; height: 38px; margin-top: 10px; }
.refs { display: grid; grid-template-columns: repeat(auto-fill,minmax(min(80px,100%),1fr)); gap: 6px; margin-top: 10px; }
.refs button { padding: 0; overflow: hidden; aspect-ratio: 1; cursor: zoom-in; }
img { width: 100%; height: 100%; object-fit: cover; }
p { white-space: pre-wrap; margin-top: 8px; color: var(--st-text-soft); }
@media (max-width: 600px) {
  .subject-history { padding: 12px; }
  .compare { gap: 6px; }
  article { padding: 10px; }
  h3 { font-size: 15px; }
  .refs { grid-template-columns: repeat(2,minmax(0,1fr)); }
}
</style>
