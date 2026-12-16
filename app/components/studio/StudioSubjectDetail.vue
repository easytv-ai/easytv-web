<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import subjectApi from '~/api/subject'
import type { Asset, Subject, SubjectBody, SubjectKind } from '~/types/creative'
import { ownsAsset } from '~/utils/asset-library'
import { resolveMediaUrl } from '~/utils/media'
import { restoredSubject, subjectDraft, subjectPayload } from '~/utils/subject-detail'
import StudioSubjectGallery from './StudioSubjectGallery.vue'
import StudioSubjectHistory from './StudioSubjectHistory.vue'

const props = defineProps<{
  open: boolean
  subject: Subject | null
  kind: SubjectKind
  team: boolean
  generating: boolean
  edit?: boolean
  draft?: Partial<Subject>
}>()
const emit = defineEmits<{
  close: []
  saved: [row: Subject]
  use: [row: Subject, lookName?: string]
  generate: [row: Subject]
  remove: [row: Subject]
}>()

const { t } = useI18n()
const toast = useToast()
const { confirm, state: confirmState } = useConfirm()
const { user } = useAuth()
const { teamId, canGenerate } = useWorkspace()
const { refresh: refreshWallet } = useWallet()
const kinds = computed(() => [
  { kind: 'character', name: t('角色'), icon: 'i-lucide-user-round' },
  { kind: 'scene', name: t('场景'), icon: 'i-lucide-mountain' },
  { kind: 'prop', name: t('道具'), icon: 'i-lucide-box' },
] as const)

const dialog = ref<HTMLElement>()
const nameInput = ref<HTMLInputElement>()
const lookInput = ref<HTMLInputElement>()
const gallery = ref<InstanceType<typeof StudioSubjectGallery>>()
const picker = ref<'image' | 'replace' | 'audio'>()
const preview = ref('')
const uploading = ref(false)
const saving = ref(false)
const describing = ref(false)
const busy = computed(() => saving.value || uploading.value || describing.value)
const editable = computed(() => canGenerate.value && !props.generating && (!props.subject || props.subject.mine))
const editing = ref(false)
const history = ref(false)
const version = ref<Subject | null>(null)
const title = computed(() => {
  if (history.value)
    return t('版本历史')
  if (!props.subject)
    return t('新建主体')
  return editing.value ? t('编辑主体') : t('assets.subject.detail')
})

const form = ref(subjectDraft({}, props.kind))
const initial = ref('')
const active = ref(0)
const selected = ref(0)
const appearance = computed(() => form.value.looks[active.value]!)
const image = computed(() => appearance.value.refs[selected.value])
const canCreateRefs = computed(() => editable.value && !active.value && !!(appearance.value.look.trim() || appearance.value.refs.length))

function reset() {
  form.value = subjectDraft(props.subject ?? props.draft ?? {}, props.kind)
  initial.value = JSON.stringify(form.value)
  selectLook(0)
}

let opener: HTMLElement | null = null
watch([() => props.open, () => props.subject?.id], async ([open]) => {
  if (!import.meta.client)
    return
  preview.value = ''
  picker.value = undefined
  history.value = false
  version.value = null
  if (!open) {
    opener?.focus()
    opener = null
    return
  }
  opener = document.activeElement as HTMLElement | null
  reset()
  editing.value = !props.subject || (!!props.edit && editable.value)
  await nextTick()
  ;(nameInput.value ?? dialog.value)?.focus()
}, { immediate: true })

watch(() => props.subject?.version, () => {
  if (props.open && !editing.value)
    reset()
})

async function close() {
  if (busy.value || picker.value || preview.value || confirmState.value.open)
    return
  if (editing.value && initial.value !== JSON.stringify(form.value)) {
    if (!await confirm({ title: t('有未保存的修改'), message: t('assets.subject.discard'), danger: true }))
      return
  }
  emit('close')
}

function back() {
  history.value = false
  version.value = null
  dialog.value?.focus()
}

useEventListener('keydown', (event) => {
  if (!props.open || picker.value || preview.value || confirmState.value.open || event.defaultPrevented)
    return
  if (event.key === 'Escape') {
    if (history.value && !busy.value)
      back()
    else
      void close()
  }
  if (event.key === 'Tab' && dialog.value) {
    const items = dialog.value.querySelectorAll<HTMLElement>('button:enabled, input:enabled:not([hidden]), textarea:enabled, audio[controls]')
    const first = items[0]
    const last = items[items.length - 1]
    const target = event.shiftKey ? last : first
    if (target && (document.activeElement === (event.shiftKey ? first : last) || !dialog.value.contains(document.activeElement))) {
      event.preventDefault()
      target.focus()
    }
  }
})

function error(title: string) {
  toast.add({ title, color: 'error' })
}

function selectLook(index: number) {
  active.value = index
  selected.value = 0
}

async function addLook() {
  form.value.looks.push({ name: '', look: '', refs: [] })
  selectLook(form.value.looks.length - 1)
  await nextTick()
  lookInput.value?.focus()
}

async function removeLook() {
  if (!active.value || !await confirm({ message: t('assets.subject.removeLook'), confirmText: t('移除'), danger: true }))
    return
  form.value.looks.splice(active.value, 1)
  selectLook(active.value - 1)
}

function pick(assets: Asset[]) {
  const first = assets[0]
  if (!first || !picker.value)
    return
  if (assets.some(item => !ownsAsset(item, Number(user.value?.id), teamId.value)))
    return error(t('assets.subject.ownOnly'))
  if (picker.value === 'audio')
    form.value.voice = { id: first.id, url: first.url }
  else if (!gallery.value?.insert(assets, picker.value === 'replace'))
    return
  picker.value = undefined
}

async function describe() {
  const id = image.value?.asset_id
  if (!id || busy.value || !editable.value)
    return
  describing.value = true
  const failed = t('识别失败，请稍后重试')
  try {
    const quote = await subjectApi.describeQuote()
    if (!quote.success || !quote.data)
      return error(quote.message || failed)
    const { model, points } = quote.data
    const approved = await confirm({
      title: t('assets.subject.aiDescribe'),
      message: t('assets.subject.aiConfirm', { model, n: points }),
      confirmText: t('确定'),
    })
    if (!approved || !props.open || !editable.value || image.value?.asset_id !== id)
      return
    const res = await subjectApi.describe({ asset_id: id, kind: form.value.kind, expected_points: points, model })
    void refreshWallet()
    if (!res.success || !res.data?.look)
      return error(res.message || failed)
    appearance.value.look = res.data.look
  }
  catch {
    error(failed)
  }
  finally {
    describing.value = false
  }
}

async function persist(body: SubjectBody, generate = false) {
  if (busy.value || !editable.value)
    return
  saving.value = true
  try {
    const res = props.subject ? await subjectApi.update(props.subject.id, body) : await subjectApi.create(body)
    if (!res.success || !res.data)
      return error(res.message || t('保存失败'))
    toast.add({ title: history.value ? t('已恢复') : props.subject ? t('已保存') : t('主体已创建'), color: 'success' })
    emit('saved', res.data)
    emit('close')
    if (generate)
      emit('generate', res.data)
  }
  catch {
    error(t('保存失败'))
  }
  finally {
    saving.value = false
  }
}

function save(generate = false) {
  const body = subjectPayload(form.value)
  if (!body.name) {
    nameInput.value?.focus()
    return error(t('请填写主体名称'))
  }
  if (body.tags && (body.tags.length > 10 || body.tags.some(tag => Array.from(tag).length > 20)))
    return error(t('assets.subject.invalidTags'))
  const names = new Set([t('assets.subject.defaultLook')])
  for (const [index, row] of (body.looks ?? []).entries()) {
    if (!row.name || names.has(row.name)) {
      selectLook(index + 1)
      nextTick(() => lookInput.value?.focus())
      return error(t('assets.subject.invalidLook'))
    }
    names.add(row.name)
  }
  void persist(body, generate)
}

async function restore() {
  const snapshot = version.value
  if (!props.subject || !snapshot || !editable.value)
    return
  if (await confirm({ title: t('恢复版本'), message: t('assets.subject.restoreConfirm', { n: snapshot.version }), confirmText: t('恢复') }))
    await persist(restoredSubject(snapshot, props.subject))
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="studio-modal-mask" @click.self="close">
      <div ref="dialog" class="studio-modal subject-detail" role="dialog" aria-modal="true" aria-labelledby="subject-title" tabindex="-1">
        <header>
          <button v-if="history" type="button" class="icon" :title="t('返回')" :disabled="busy" @click="back">
            <UIcon name="i-lucide-arrow-left" />
          </button>
          <h2 id="subject-title">{{ title }}</h2>
          <span v-if="subject?.version" class="version">v{{ subject.version }}</span>
          <div class="spacer" />
          <button v-if="subject && !editing && !history" type="button" @click="history = true">
            <UIcon name="i-lucide-history" />{{ t('版本历史') }}
          </button>
          <button type="button" class="icon" :aria-label="t('关闭')" :disabled="busy" @click="close">
            <UIcon name="i-lucide-x" />
          </button>
        </header>

        <StudioSubjectHistory v-if="history && subject" v-model="version" :subject="subject" :busy="busy" @preview="preview = $event" />
        <div v-else class="panes">
          <StudioSubjectGallery
            ref="gallery" v-model="appearance.refs" v-model:selected="selected" v-model:uploading="uploading"
            :editing="editing" :busy="busy" @pick="picker = $event ? 'replace' : 'image'" @preview="preview = $event"
          />
          <div class="fields">
            <div class="row space">
              <UIcon :name="team ? 'i-lucide-users' : 'i-lucide-lock-keyhole'" />
              {{ team ? t('assets.subject.teamSpace') : t('assets.subject.mySpace') }}
              <span v-if="!editing && subject">{{ t('引用 {n} 次', { n: subject.uses }) }}</span>
            </div>
            <template v-if="editing">
              <div class="row kinds" :aria-label="t('类型')" role="group">
                <button v-for="kindItem in kinds" :key="kindItem.kind" type="button" :aria-pressed="form.kind === kindItem.kind" :disabled="busy" @click="form.kind = kindItem.kind">
                  <UIcon :name="kindItem.icon" />{{ kindItem.name }}
                </button>
              </div>
              <label>
                {{ t('名称') }}
                <input ref="nameInput" v-model="form.name" maxlength="50" :disabled="busy" :placeholder="t('例如：橘猫阿橘')">
              </label>
            </template>
            <div v-else class="identity">
              <h3>{{ form.name }}</h3>
              <span class="chip">{{ kinds.find(item => item.kind === form.kind)?.name }}</span>
            </div>
            <section v-if="editing || form.looks.length > 1">
              <div class="row">
                <strong>{{ t('assets.subject.looks') }}</strong>
                <button v-if="editing && form.looks.length <= 12" type="button" class="link" :disabled="busy" @click="addLook">
                  <UIcon name="i-lucide-plus" />{{ t('assets.subject.addLook') }}
                </button>
              </div>
              <div class="row looks">
                <button v-for="(look, i) in form.looks" :key="i" type="button" :disabled="busy" :aria-pressed="active === i" @click="selectLook(i)">
                  <img v-if="look.refs[0]?.url" :src="resolveMediaUrl(look.refs[0].url)" alt="">
                  <span>{{ i ? look.name || t('assets.subject.lookName') : t('assets.subject.defaultLook') }}</span>
                </button>
              </div>
              <div v-if="editing && active" class="row look-name">
                <input ref="lookInput" v-model="appearance.name" maxlength="30" :disabled="busy" :placeholder="t('assets.subject.lookName')" :aria-label="t('assets.subject.lookName')">
                <button type="button" class="icon danger" :title="t('移除')" :disabled="busy" @click="removeLook">
                  <UIcon name="i-lucide-trash-2" />
                </button>
              </div>
            </section>
            <section>
              <div class="row">
                <strong>{{ t('外观描述') }}</strong>
                <button v-if="editing" type="button" class="link" :disabled="!image?.asset_id || busy || !editable" :title="image ? t('assets.subject.aiDescribe') : t('选择参考图片')" @click="describe">
                  <UIcon :name="describing ? 'i-lucide-loader-circle' : 'i-lucide-sparkles'" :class="{ 'animate-spin': describing }" />{{ t('assets.subject.aiDescribe') }}
                </button>
              </div>
              <textarea v-if="editing" v-model="appearance.look" :aria-label="t('外观描述')" :disabled="busy" :placeholder="t('外貌、服装、材质与配色，用于文生图')" maxlength="1000" rows="4" />
              <p v-else>{{ appearance.look || t('assets.subject.noLook') }}</p>
            </section>
            <section v-if="!active && (subject?.prompt || draft?.prompt)">
              <strong>{{ t('提示词') }}</strong>
              <textarea v-if="editing" v-model="form.prompt" :aria-label="t('提示词')" :disabled="busy" maxlength="1000" rows="2" />
              <p v-else>{{ form.prompt }}</p>
            </section>
            <section v-if="form.kind === 'character' && (editing || form.voice.id)">
              <div class="row">
                <strong>{{ t('音色') }}</strong>
                <button v-if="editing" type="button" class="link" :disabled="busy" @click="picker = 'audio'">
                  <UIcon name="i-lucide-audio-lines" />{{ form.voice.id ? t('更换') : t('选择音色') }}
                </button>
                <button v-if="editing && form.voice.id" type="button" class="icon danger" :title="t('移除')" :disabled="busy" @click="form.voice = { id: 0, url: '' }">
                  <UIcon name="i-lucide-trash-2" />
                </button>
              </div>
              <audio v-if="form.voice.url" :src="resolveMediaUrl(form.voice.url)" controls preload="none" :aria-label="t('音色')" />
            </section>
            <div v-if="editing" class="classification">
              <label>{{ t('assets.subject.folder') }}
                <input v-model="form.folder" maxlength="50" :disabled="busy">
              </label>
              <label>{{ t('标签') }}
                <input v-model="form.tags" :placeholder="t('assets.subject.tagsHint')" :disabled="busy">
              </label>
            </div>
            <div v-else-if="form.folder || subject?.tags?.length" class="row labels">
              <span v-if="form.folder" class="row"><UIcon name="i-lucide-folder" />{{ form.folder }}</span>
              <span v-for="tag in subject?.tags" :key="tag" class="chip">{{ tag }}</span>
            </div>
            <small v-if="subject && !subject.mine">{{ t('团队成员共享的主体，只能引用') }}</small>
          </div>
        </div>

        <footer>
          <template v-if="history">
            <button type="button" class="secondary" :disabled="busy" @click="back">{{ t('返回') }}</button>
            <button v-if="subject?.mine" type="button" class="primary" :disabled="!version || busy || !editable" @click="restore">
              <UIcon name="i-lucide-rotate-ccw" />{{ saving ? t('恢复中…') : t('恢复版本') }}
            </button>
          </template>
          <template v-else-if="editing">
            <button type="button" :disabled="busy" @click="close">{{ t('取消') }}</button>
            <button v-if="canCreateRefs" type="button" class="secondary" :disabled="busy" @click="save(true)">
              <UIcon name="i-lucide-sparkles" />{{ t('assets.subject.saveGenerate') }}
            </button>
            <button type="button" class="primary" :disabled="busy || !editable" @click="save()">
              {{ saving ? t('保存中…') : t('保存') }}
            </button>
          </template>
          <template v-else-if="subject">
            <button v-if="subject.mine" type="button" class="icon danger" :disabled="!editable" :title="t('删除主体')" @click="emit('remove', subject)">
              <UIcon name="i-lucide-trash-2" />
            </button>
            <div class="spacer" />
            <button v-if="subject.mine" type="button" :disabled="!editable" @click="editing = true">
              <UIcon name="i-lucide-pencil" />{{ t('编辑') }}
            </button>
            <button v-if="subject.mine && !active" type="button" class="secondary" :disabled="!canCreateRefs" :title="canCreateRefs || generating ? '' : t('assets.subject.genNeedLook')" @click="emit('generate', subject)">
              <UIcon name="i-lucide-sparkles" />{{ generating ? t('生成中…') : t('生成参考图') }}
            </button>
            <button type="button" class="primary" @click="emit('use', subject, active ? appearance.name : undefined)">
              {{ t('assets.subject.use') }}<UIcon name="i-lucide-arrow-up-right" />
            </button>
          </template>
        </footer>
      </div>
    </div>
  </Teleport>
  <CanvasAssetPicker
    :open="!!picker" :accept="picker === 'audio' ? ['audio'] : ['image']"
    :single="picker !== 'image'" :title="picker === 'audio' ? t('选择音色') : t('选择参考图片')"
    @pick="pick" @close="picker = undefined"
  />
  <CanvasMediaPreview :open="!!preview" :src="preview" kind="image" @close="preview = ''" />
</template>

<style scoped>
.subject-detail {
  width: min(1040px, calc(100vw - 40px));
  height: min(732px, calc(100dvh - 48px));
  display: grid;
  grid-template-rows: auto minmax(0,1fr) auto;
  padding: 0;
  border-radius: var(--ea-radius-2xl);
  box-shadow: var(--st-shadow);
  color: var(--st-text);
  outline: none;
  font-size: 14px;
  overflow: hidden;
}
header, footer, .row, .identity { display: flex; align-items: center; gap: 8px; }
header, footer { padding: 14px 22px; }
header { border-bottom: 1px solid var(--st-border); }
header h2 { margin: 0; font-weight: 600; }
footer { border-top: 1px solid var(--st-border); justify-content: flex-end; flex-wrap: wrap; }
.spacer, strong { flex: 1; }
strong, label { font-size: 13px; font-weight: 550; }
.version, small, .space { font-size: 12px; color: var(--st-muted); }
.space span { margin-left: auto; }
.subject-detail :deep(:where(button)) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 8px 12px;
  border-radius: var(--ea-radius-md);
  cursor: pointer;
  font-weight: 500;
  font-size: 13px;
  color: var(--st-text-soft);
  transition: background 150ms, color 150ms;
}
.subject-detail :deep(button:disabled) { opacity: .45; cursor: default; }
.subject-detail :deep(button:hover:enabled) { background: var(--st-hover); color: var(--st-text); }
.subject-detail :deep(button:focus-visible) { outline: 2px solid var(--st-plan); outline-offset: -2px; }
.subject-detail :deep(.icon) { flex: none; width: 32px; height: 32px; padding: 0; }
.subject-detail :deep(.iconify) { flex: none; font-size: 16px; }
.subject-detail :deep(.secondary) { border: 1px solid var(--st-chip-border); color: var(--st-text); background: var(--st-card); }
.subject-detail :deep(.danger:enabled:hover) { color: var(--ui-error); }
.subject-detail .primary { background: var(--st-on); color: var(--st-on-text); padding: 10px 20px; min-width: 92px; }
.subject-detail .primary:enabled:hover { color: var(--st-on-text); background: var(--st-on); filter: brightness(1.07); }
.subject-detail .link { padding: 4px 6px; color: var(--st-plan); }
.panes { display: grid; grid-template-columns: minmax(0,1.04fr) minmax(0,1fr); padding: 22px; gap: 24px; overflow-y: auto; overscroll-behavior: contain; }
.fields { display: flex; flex-direction: column; gap: 16px; padding: 2px 8px 2px 0; overflow-y: auto; overscroll-behavior: contain; }
.fields > * { flex-shrink: 0; }
.identity h3 { font-size: 24px; line-height: 1.3; font-weight: 650; overflow-wrap: anywhere; }
.chip { background: var(--st-plan-soft); color: var(--st-plan); border-radius: var(--ea-radius-sm); padding: 4px 8px; font-size: 12px; overflow-wrap: anywhere; }
.identity .chip { flex: none; }
.labels { flex-wrap: wrap; color: var(--st-muted); overflow-wrap: anywhere; font-size: 13px; }
.kinds { padding: 4px; gap: 3px; background: var(--st-bg); border-radius: var(--ea-radius-lg); }
.kinds button { flex: 1; }
.kinds button[aria-pressed="true"] { background: var(--st-pop); color: var(--st-plan); box-shadow: var(--st-shadow-soft); }
section, label { display: grid; gap: 8px; min-width: 0; }
.looks { gap: 6px; flex-wrap: wrap; }
.looks button { border: 1px solid var(--st-border); font-size: 12px; padding: 6px 10px; min-height: 32px; min-width: 0; }
.looks img { width: 22px; height: 22px; object-fit: cover; border-radius: var(--ea-radius-sm); }
.looks span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.looks button[aria-pressed="true"] { color: var(--st-plan); background: var(--st-plan-soft); border-color: var(--st-plan); }
.fields p { white-space: pre-wrap; color: var(--st-text-soft); line-height: 1.75; overflow-wrap: anywhere; }
.classification { display: grid; grid-template-columns: 2fr 3fr; gap: 12px; }
.subject-detail :deep(input:not([hidden])), textarea { min-width: 0; width: 100%; background: var(--st-bg); color: var(--st-text); border: 1px solid var(--st-border); border-radius: var(--ea-radius-md); font-size: 14px; font-weight: 400; padding: 9px 12px; outline: none; }
.subject-detail :deep(input:focus), textarea:focus { border-color: var(--st-plan); }
textarea { line-height: 1.6; min-height: 74px; resize: vertical; }
audio { width: 100%; height: 36px; }
@media (max-width: 860px) {
  .panes { gap: 14px; padding: 14px; }
  .subject-detail :deep(.secondary) { padding: 8px; }
}
@media (max-width: 760px), (max-height: 560px) {
  .subject-detail { width: calc(100vw - 16px); height: calc(100dvh - 16px); }
  header, footer { padding: 10px 12px; gap: 4px; }
  .panes { display: flex; flex-direction: column; padding: 12px; gap: 20px; }
  .panes > * { flex-shrink: 0; }
  .fields { padding: 0; overflow: visible; }
  .subject-detail :deep(:where(button)), .subject-detail .primary { font-size: 12px; gap: 4px; padding: 8px; }
  .subject-detail .primary { min-width: 70px; }
}
</style>
