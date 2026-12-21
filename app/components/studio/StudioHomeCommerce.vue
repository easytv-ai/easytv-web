<script setup lang="ts">
import assetApi from '~/api/asset'
import type { Asset, Skill, Work } from '~/types/creative'
import { dropChatEntry, stashChatEntry, writeChatEntry, type ChatEntryDraft } from '~/utils/chat-entry'
import { resolveMediaUrl } from '~/utils/media'
import {
  COMMERCE_COUNTRIES,
  COMMERCE_LANGUAGES,
  COMMERCE_TOOLS,
  commerceReady,
  commerceSkillMap,
  composeCommercePrompt,
  viralImageBrief,
  viralVideoBrief,
  productSetBrief,
  emptyCommerceForm,
  extraShotMax,
  isExtraShotField,
  togglePick,
  type CommerceForm,
  type CommerceNeed,
  type CommerceTool,
  type CommerceToolId,
  type ExtraShotKey,
} from './home-commerce'

type Shot = { key: string, name: string, url: string, file?: File, asset?: Asset }
type PickKind = 'product' | 'reference' | 'video' | ExtraShotKey

const props = defineProps<{ skills: Skill[] }>()
const { t } = useI18n()
const localePath = useLocalePath()
const { requireLogin } = useRequireLogin()
const scroller = useTemplateRef<HTMLElement>('scroller')
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
const refInput = useTemplateRef<HTMLInputElement>('refInput')
const videoInput = useTemplateRef<HTMLInputElement>('videoInput')
const extraInput = useTemplateRef<HTMLInputElement>('extraInput')
const active = ref<CommerceTool | null>(null)
const form = ref<CommerceForm>(emptyCommerceForm(COMMERCE_TOOLS[0]!))
const images = ref<Shot[]>([])
const extraShots = ref<Record<ExtraShotKey, Shot[]>>({ logo: [], modelRef: [], personRef: [], bgRef: [] })
const extraTarget = ref<ExtraShotKey>('logo')
const reference = ref<Shot | null>(null)
const video = ref<Shot | null>(null)
const picking = ref<PickKind>()
const linkOpen = ref(false)
const TOOL_ICONS: Record<CommerceToolId, string> = {
  viralImage: 'i-lucide-images',
  productSet: 'i-lucide-layout-grid',
  promoHero: 'i-lucide-badge-percent',
  socialSell: 'i-lucide-smartphone',
  shopDrama: 'i-lucide-clapperboard',
  viralVideo: 'i-lucide-video',
  detailPage: 'i-lucide-panels-top-left',
  poster: 'i-lucide-megaphone',
  outfitTryon: 'i-lucide-shirt',
  talkingSell: 'i-lucide-mic',
}
const busy = ref(false)
const error = ref('')
const atStart = ref(true)
const atEnd = ref(true)
const matched = computed(() => commerceSkillMap(props.skills))

function titleOf(tool: CommerceTool) {
  return t(`home.commerce.tools.${tool.id}.title`)
}

function descOf(tool: CommerceTool) {
  return t(`home.commerce.tools.${tool.id}.desc`)
}

function coverOf(tool: CommerceTool) {
  return tool.cover
}

function productLabel() {
  return toolText('productLabel', active.value?.id === 'outfitTryon' ? 'home.commerce.garment' : 'home.commerce.products')
}

function toolText(name: string, fallback: string) {
  const id = active.value?.id
  if (!id)
    return t(fallback)
  const key = `home.commerce.tools.${id}.${name}`
  const label = t(key)
  return label === key ? t(fallback) : label
}

function isRequired(need: CommerceNeed) {
  return Boolean(active.value?.required.includes(need))
}

function bumpQty(key: 'count' | 'screens', delta: number) {
  const tool = active.value
  const min = tool?.countMin ?? 1
  const max = tool?.countMax ?? 10
  const current = Number(form.value[key]) || min
  form.value[key] = String(Math.min(max, Math.max(min, current + delta)))
}

function clampQty(key: 'count' | 'screens') {
  const tool = active.value
  const min = tool?.countMin ?? 1
  const max = tool?.countMax ?? 10
  const current = Number(form.value[key])
  form.value[key] = String(Math.min(max, Math.max(min, Number.isFinite(current) ? Math.round(current) : min)))
}

function sellingLabel() {
  const id = active.value?.id
  if (!id)
    return t('home.commerce.selling')
  const key = `home.commerce.tools.${id}.selling`
  const label = t(key)
  return label === key ? t('home.commerce.selling') : label
}

function extraLabel(field: ExtraShotKey) {
  const id = active.value?.id
  if (id) {
    const key = `home.commerce.tools.${id}.${field}`
    const label = t(key)
    if (label !== key)
      return label
  }
  return t(`home.commerce.${field}`)
}

function extraUploadLabel(field: ExtraShotKey) {
  const id = active.value?.id
  if (id) {
    const key = `home.commerce.tools.${id}.${field}Upload`
    const label = t(key)
    if (label !== key)
      return label
  }
  return t(`home.commerce.${field}Upload`)
}

function followText() {
  const kind = active.value?.followKind
  if (kind === 'video')
    return t('home.commerce.ratioFollowVideo')
  if (kind === 'ref')
    return t('home.commerce.ratioFollowRef')
  return t('home.commerce.ratioFollow')
}

function ratioLabel(item: string) {
  return item === 'follow' ? followText() : item
}

function durationLabel(item: string) {
  return item === 'follow' ? t('home.commerce.durationFollow') : t('home.commerce.seconds', { n: item })
}

function langLabel(item: string) {
  return t(`home.commerce.languages.${item}`)
}

function countryLabel(item: string) {
  return t(`home.commerce.countries.${item}`)
}

function opts(values: readonly string[] | undefined, label?: (value: string) => string) {
  return (values || []).map(value => ({ value, label: label ? label(value) : value }))
}

function videoLabel() {
  return active.value?.id === 'viralVideo' ? t('home.commerce.videoRemake') : t('home.commerce.video')
}

function videoUploadLabel() {
  return active.value?.id === 'viralVideo' ? t('home.commerce.videoRemakeUpload') : t('home.commerce.addVideo')
}

const ready = computed(() => {
  const tool = active.value
  if (!tool)
    return false
  return commerceReady(tool, form.value, {
    products: images.value.length,
    hasReference: Boolean(reference.value),
    hasVideo: Boolean(video.value) || Boolean(form.value.mediaLink.trim()),
  })
})

function open(tool: CommerceTool) {
  releaseAll()
  active.value = tool
  form.value = emptyCommerceForm(tool)
  linkOpen.value = false
  error.value = ''
}

function remixWork(work: Work) {
  if (!requireLogin())
    return
  const tool = COMMERCE_TOOLS.find(item => work.video_url ? item.id === 'viralVideo' : item.id === 'viralImage')
  if (!tool)
    return
  open(tool)
  const url = resolveMediaUrl(work.video_url || work.cover_url)
  if (tool.id === 'viralVideo' && url) {
    form.value.mediaLink = url
    linkOpen.value = true
  }
}

function close() {
  if (busy.value)
    return
  active.value = null
  releaseAll()
}

function releaseShot(item: Shot | null | undefined) {
  if (item?.file)
    URL.revokeObjectURL(item.url)
}

function releaseAll() {
  for (const item of images.value)
    releaseShot(item)
  for (const list of Object.values(extraShots.value)) {
    for (const item of list)
      releaseShot(item)
  }
  releaseShot(reference.value)
  releaseShot(video.value)
  images.value = []
  extraShots.value = { logo: [], modelRef: [], personRef: [], bgRef: [] }
  reference.value = null
  video.value = null
}

function addExtraFiles(field: ExtraShotKey, files: File[]) {
  const room = extraShotMax(field) - extraShots.value[field].length
  for (const file of files.slice(0, room)) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type))
      continue
    extraShots.value[field].push({ key: `${field}-${file.name}-${file.size}-${file.lastModified}`, name: file.name, url: URL.createObjectURL(file), file })
  }
}

function onPickExtra(event: Event) {
  const field = event.target as HTMLInputElement
  addExtraFiles(extraTarget.value, Array.from(field.files || []))
  field.value = ''
}

function openExtraPicker(field: ExtraShotKey) {
  extraTarget.value = field
  extraInput.value?.click()
}

function removeExtra(field: ExtraShotKey, index: number) {
  const [item] = extraShots.value[field].splice(index, 1)
  releaseShot(item)
}

function addImageFiles(files: File[]) {
  const tool = active.value
  if (!tool)
    return
  const room = tool.imageMax - images.value.length
  for (const file of files.slice(0, room)) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type))
      continue
    images.value.push({ key: `${file.name}-${file.size}-${file.lastModified}`, name: file.name, url: URL.createObjectURL(file), file })
  }
}

function onPickFiles(event: Event) {
  const field = event.target as HTMLInputElement
  addImageFiles(Array.from(field.files || []))
  field.value = ''
}

function setReferenceFile(file: File | undefined) {
  if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type))
    return
  releaseShot(reference.value)
  reference.value = { key: `${file.name}-${file.size}`, name: file.name, url: URL.createObjectURL(file), file }
}

function onPickReference(event: Event) {
  const field = event.target as HTMLInputElement
  setReferenceFile(field.files?.[0])
  field.value = ''
}

function onDropReference(event: DragEvent) {
  event.preventDefault()
  setReferenceFile(event.dataTransfer?.files?.[0])
}

function setVideoFile(file: File | undefined) {
  if (!file || !/^video\//.test(file.type))
    return
  releaseShot(video.value)
  video.value = { key: `${file.name}-${file.size}`, name: file.name, url: URL.createObjectURL(file), file }
}

function onPickVideo(event: Event) {
  const field = event.target as HTMLInputElement
  setVideoFile(field.files?.[0])
  field.value = ''
}

function onDropVideo(event: DragEvent) {
  event.preventDefault()
  setVideoFile(event.dataTransfer?.files?.[0])
}

function removeImage(index: number) {
  const [item] = images.value.splice(index, 1)
  releaseShot(item)
}

function removeReference() {
  releaseShot(reference.value)
  reference.value = null
}

function removeVideo() {
  releaseShot(video.value)
  video.value = null
}

function pickAssets(assets: Asset[]) {
  const kind = picking.value
  picking.value = undefined
  if (kind === 'video') {
    const asset = assets.find(item => item.type === 'video')
    if (!asset)
      return
    releaseShot(video.value)
    video.value = { key: `asset-${asset.id}`, name: asset.name, url: resolveMediaUrl(asset.url), asset }
    return
  }
  if (kind === 'reference') {
    const asset = assets.find(item => item.type === 'image')
    if (!asset)
      return
    releaseShot(reference.value)
    reference.value = {
      key: `asset-${asset.id}`,
      name: asset.name,
      url: resolveMediaUrl(asset.cover_url || asset.url),
      asset,
    }
    return
  }
  if (kind && kind !== 'product') {
    const max = extraShotMax(kind)
    for (const asset of assets) {
      if (asset.type !== 'image' || extraShots.value[kind].length >= max)
        continue
      extraShots.value[kind].push({
        key: `asset-${kind}-${asset.id}`,
        name: asset.name,
        url: resolveMediaUrl(asset.cover_url || asset.url),
        asset,
      })
    }
    return
  }
  const tool = active.value
  if (!tool)
    return
  for (const asset of assets) {
    if (asset.type !== 'image' || images.value.length >= tool.imageMax)
      continue
    images.value.push({
      key: `asset-${asset.id}`,
      name: asset.name,
      url: resolveMediaUrl(asset.cover_url || asset.url),
      asset,
    })
  }
}

async function uploadMedia(item: Shot, type: 'image' | 'video') {
  if (item.asset)
    return item.asset
  if (!item.file)
    throw new Error(t('上传失败，请稍后重试'))
  const result = await assetApi.upload(item.file)
  if (!result?.success || !result.data?.id || result.data.type !== type)
    throw new Error(result?.message || t('上传失败，请稍后重试'))
  item.asset = result.data
  return result.data
}

function openCanvas(draft: ChatEntryDraft) {
  const id = stashChatEntry(draft)
  const href = localePath({ path: '/canvas', query: { from: 'agent', entry: id } })
  const opened = window.open(href, '_blank')
  if (!opened) {
    dropChatEntry(id)
    writeChatEntry(draft)
    void navigateTo(localePath({ path: '/canvas', query: { from: 'agent' } }))
  }
}

function promptLabels() {
  const named = (prefix: string, keys: readonly string[]) => Object.fromEntries(keys.map(key => [key, t(`home.commerce.${prefix}.${key}`)]))
  return {
    selling: sellingLabel(),
    fidelity: t('home.commerce.fidelity'),
    fidelityStyle: t('home.commerce.fidelityStyle'),
    fidelityStrict: t('home.commerce.fidelityStrict'),
    remakeMode: t('home.commerce.remakeMode'),
    remakeStrict: t('home.commerce.remakeStrict'),
    remakeStructure: t('home.commerce.remakeStructure'),
    name: t('home.commerce.productName'),
    country: t('home.commerce.country'),
    imageType: t('home.commerce.imageType'),
    imageHero: t('home.commerce.imageHero'),
    imageBanner: t('home.commerce.imageBanner'),
    promoType: t('home.commerce.promoType'),
    promoDiscount: t('home.commerce.promoDiscount'),
    promoLaunch: t('home.commerce.promoLaunch'),
    look: t('home.commerce.look'),
    lookClean: t('home.commerce.lookClean'),
    lookPromo: t('home.commerce.lookPromo'),
    sceneText: t('home.commerce.sceneText'),
    sceneTextNone: t('home.commerce.sceneTextNone'),
    sceneTextOn: t('home.commerce.sceneTextOn'),
    display: t('home.commerce.display'),
    displayModel: t('home.commerce.displayModel'),
    displayFlat: t('home.commerce.displayFlat'),
    displayHang: t('home.commerce.displayHang'),
    scene: t('home.commerce.scene'),
    sceneStudio: t('home.commerce.sceneStudio'),
    sceneStreet: t('home.commerce.sceneStreet'),
    sceneLifestyle: t('home.commerce.sceneLifestyle'),
    tone: t('home.commerce.tone'),
    toneWarm: t('home.commerce.toneWarm'),
    toneEnergetic: t('home.commerce.toneEnergetic'),
    tonePro: t('home.commerce.tonePro'),
    subtitle: t('home.commerce.subtitle'),
    subtitleOn: t('home.commerce.subtitleOn'),
    subtitleOff: t('home.commerce.subtitleOff'),
    ethnicity: t('home.commerce.ethnicity'),
    duration: t('home.commerce.duration'),
    durationFollow: t('home.commerce.durationFollow'),
    screens: t('home.commerce.screens'),
    setItems: t('home.commerce.setItems'),
    pageModules: t('home.commerce.pageModules'),
    platform: toolText('platformLabel', 'home.commerce.platform'),
    ratio: toolText('ratioLabel', 'home.commerce.ratio'),
    count: toolText('countLabel', 'home.commerce.count'),
    language: toolText('languageLabel', 'home.commerce.language'),
    ratioFollow: followText(),
    extra: toolText('extraLabel', 'home.commerce.extra'),
    mediaLink: t('home.commerce.mediaLink'),
    languages: named('languages', COMMERCE_LANGUAGES),
    countries: named('countries', COMMERCE_COUNTRIES),
    ethnicities: named('ethnicities', ['asian', 'latino', 'caucasian', 'african', 'middleEast', 'southeast']),
    setItem: named('setItem', ['hero', 'detail', 'scene', 'selling', 'specs']),
    pageModule: named('pageModule', ['brand', 'points', 'detail', 'scene', 'specs']),
  }
}

async function generate() {
  const tool = active.value
  if (!tool || busy.value || !ready.value || !requireLogin())
    return
  busy.value = true
  error.value = ''
  try {
    const uploaded = []
    for (const item of images.value)
      uploaded.push(await uploadMedia(item, 'image'))
    const extras: { field: ExtraShotKey, asset: Asset }[] = []
    for (const field of ['logo', 'modelRef', 'personRef', 'bgRef'] as const) {
      for (const item of extraShots.value[field])
        extras.push({ field, asset: await uploadMedia(item, 'image') })
    }
    const refShot = reference.value ? await uploadMedia(reference.value, 'image') : null
    const clip = video.value ? await uploadMedia(video.value, 'video') : null
    const skill = matched.value.get(tool.slug)
    const labels = promptLabels()
    const shotRole = (field: 'product' | 'reference' | ExtraShotKey) => {
      if ((tool.id === 'viralImage' || tool.id === 'productSet') && field === 'product')
        return 'product' as const
      if (tool.id === 'viralImage' && field === 'reference')
        return field
      if (tool.id !== 'viralVideo')
        return undefined
      if (field === 'product')
        return 'product' as const
      if (field === 'personRef')
        return 'person' as const
      if (field === 'bgRef')
        return 'background' as const
      return undefined
    }
    const imageShot = (item: Asset, role?: 'product' | 'reference' | 'person' | 'background') => ({
      key: `asset-${item.id}`,
      kind: 'image' as const,
      name: item.name,
      assetId: item.id,
      url: resolveMediaUrl(item.url),
      role,
      width: item.width,
      height: item.height,
    })
    const draft: ChatEntryDraft = {
      prompt: [
        composeCommercePrompt(
          titleOf(tool),
          tool,
          form.value,
          labels,
          t(`home.commerce.platforms.${form.value.platform}`),
        ),
        tool.id === 'viralImage' ? viralImageBrief(uploaded.length, Boolean(refShot)) : '',
        tool.id === 'productSet' ? productSetBrief(uploaded.length) : '',
        tool.id === 'viralVideo'
          ? viralVideoBrief({
              products: uploaded.length,
              people: extras.filter(item => item.field === 'personRef').length,
              backgrounds: extras.filter(item => item.field === 'bgRef').length,
            })
          : '',
      ].filter(Boolean).join('\n'),
      workCategory: '商业广告',
      skill: skill
        ? {
            id: skill.id,
            title: skill.title,
            slug: skill.slug,
            cover: resolveMediaUrl(skill.cover_url) || tool.cover,
            description: skill.description || '',
            hasGuide: Boolean(skill.guide?.trim()),
            prompt: skill.prompt || '',
          }
        : null,
      agentAuto: true,
      model: '',
      styleId: 0,
      styleName: '',
      stylePrompt: '',
      attachments: [
        ...uploaded.map(item => imageShot(item, shotRole('product'))),
        ...extras.map(item => imageShot(item.asset, shotRole(item.field))),
        ...(refShot
          ? [imageShot(refShot, shotRole('reference'))]
          : []),
        ...(clip
          ? [{
              key: `asset-${clip.id}`,
              kind: 'video' as const,
              name: clip.name,
              assetId: clip.id,
              url: resolveMediaUrl(clip.cover_url || clip.url),
              src: resolveMediaUrl(clip.url),
            }]
          : []),
      ],
      autoSend: true,
    }
    openCanvas(draft)
    active.value = null
    releaseAll()
  }
  catch (err) {
    error.value = err instanceof Error ? err.message : t('上传失败，请稍后重试')
  }
  finally {
    busy.value = false
  }
}

function updateEdges() {
  const el = scroller.value
  if (!el) {
    atStart.value = true
    atEnd.value = true
    return
  }
  const max = el.scrollWidth - el.clientWidth
  atStart.value = el.scrollLeft <= 1
  atEnd.value = max <= 1 || el.scrollLeft >= max - 1
}

function page(dir: 1 | -1) {
  const el = scroller.value
  if (!el)
    return
  const card = el.querySelector<HTMLElement>('.home-commerce__card')
  const gap = Number.parseFloat(getComputedStyle(el).columnGap || getComputedStyle(el).gap) || 12
  el.scrollBy({ left: dir * ((card?.offsetWidth || el.clientWidth / 4) + gap), behavior: 'smooth' })
}

let resizeObserver: ResizeObserver | undefined
onMounted(() => {
  const el = scroller.value
  if (!el)
    return
  updateEdges()
  resizeObserver = new ResizeObserver(updateEdges)
  resizeObserver.observe(el)
})
onBeforeUnmount(() => resizeObserver?.disconnect())
defineExpose({ remixWork })
</script>

<template>
  <div class="home-commerce">
    <button v-if="!atStart" type="button" class="home-commerce__prev" :aria-label="t('向左')" @click="page(-1)">
      <UIcon name="i-lucide-chevron-left" class="size-5" />
    </button>
    <div ref="scroller" class="home-commerce__scroller" @scroll.passive="updateEdges">
      <button
        v-for="tool in COMMERCE_TOOLS"
        :key="tool.id"
        type="button"
        class="home-commerce__card"
        @click="open(tool)"
      >
        <span class="home-commerce__copy">
          <strong>{{ titleOf(tool) }}</strong>
          <small>{{ descOf(tool) }}</small>
        </span>
        <span class="home-commerce__cover"><img :src="coverOf(tool)" alt=""></span>
      </button>
    </div>
    <button v-if="!atEnd" type="button" class="home-commerce__next" :aria-label="t('向右')" @click="page(1)">
      <UIcon name="i-lucide-chevron-right" class="size-5" />
    </button>
  </div>

  <Teleport to="body">
    <div v-if="active" class="studio-modal-mask" @click.self="close" @keydown.esc.stop="close">
      <div class="studio-modal home-commerce-dialog" role="dialog" aria-modal="true" :aria-labelledby="`commerce-${active.id}`">
        <div class="home-commerce-dialog__preview" :style="{ background: active.tint }">
          <div class="home-commerce-dialog__stage">
            <div class="home-commerce-dialog__chips">
              <span v-for="chip in active.chips" :key="chip" class="home-commerce-dialog__chip">
                <img :src="chip" alt="">
              </span>
            </div>
            <img class="home-commerce-dialog__hero" :src="coverOf(active)" alt="">
          </div>
          <p>{{ t(`home.commerce.tools.${active.id}.blurb`) }}</p>
        </div>
        <form class="home-commerce-dialog__form" @submit.prevent="generate">
          <div class="home-commerce-dialog__head">
            <h2 :id="`commerce-${active.id}`">
              <span class="home-commerce-dialog__mark"><UIcon :name="TOOL_ICONS[active.id]" class="size-5" /></span>
              {{ titleOf(active) }}
            </h2>
            <button type="button" class="home-commerce-dialog__close" :aria-label="t('关闭')" :disabled="busy" @click="close">
              <UIcon name="i-lucide-x" class="size-5" />
            </button>
          </div>
          <div class="home-commerce-dialog__fields">
            <template v-for="field in active.fields" :key="field">
              <div v-if="field === 'products'" class="field">
                <span class="home-commerce-dialog__legend">
                  <span>{{ productLabel() }}<i v-if="isRequired('products')" class="home-commerce-dialog__req">*</i><template v-if="active.imageCount !== false"> ({{ images.length }}/{{ active.imageMax }})</template></span>
                  <button type="button" class="home-commerce-dialog__library" @click="requireLogin() && (picking = 'product')">{{ t('从资产库选择') }}</button>
                </span>
                <div class="home-commerce-dialog__shots">
                  <span v-for="(item, index) in images" :key="item.key" class="home-commerce-dialog__shot">
                    <img :src="item.url" alt="">
                    <button type="button" :aria-label="t('删除')" @click="removeImage(index)"><UIcon name="i-lucide-x" class="size-3" /></button>
                  </span>
                  <button
                    v-if="images.length < active.imageMax"
                    type="button"
                    class="home-commerce-dialog__add"
                    :aria-label="t('home.commerce.addImage')"
                    @click="fileInput?.click()"
                  >
                    <UIcon name="i-lucide-plus" class="size-5" />
                  </button>
                </div>
              </div>
              <div v-else-if="field === 'reference'" class="field">
                <span class="home-commerce-dialog__legend">
                  <span>{{ t('home.commerce.reference') }}<i v-if="isRequired('reference')" class="home-commerce-dialog__req">*</i></span>
                  <button type="button" class="home-commerce-dialog__library" @click="requireLogin() && (picking = 'reference')">{{ t('从资产库选择') }}</button>
                </span>
                <button
                  v-if="!reference"
                  type="button"
                  class="home-commerce-dialog__drop"
                  @click="refInput?.click()"
                  @dragover.prevent
                  @drop="onDropReference"
                >
                  <UIcon name="i-lucide-upload" class="size-5" />
                  <em>{{ t('home.commerce.referenceUpload') }}</em>
                </button>
                <div v-else class="home-commerce-dialog__shots">
                  <span class="home-commerce-dialog__shot">
                    <img :src="reference.url" alt="">
                    <button type="button" :aria-label="t('删除')" @click="removeReference"><UIcon name="i-lucide-x" class="size-3" /></button>
                  </span>
                </div>
              </div>
              <div v-else-if="field === 'video'" class="field">
                <span class="home-commerce-dialog__legend">
                  <span>{{ videoLabel() }}<i v-if="isRequired('video')" class="home-commerce-dialog__req">*</i></span>
                  <button type="button" class="home-commerce-dialog__library" @click="requireLogin() && (picking = 'video')">{{ t('从资产库选择') }}</button>
                </span>
                <button
                  v-if="!video"
                  type="button"
                  class="home-commerce-dialog__drop"
                  @click="videoInput?.click()"
                  @dragover.prevent
                  @drop="onDropVideo"
                >
                  <UIcon name="i-lucide-upload" class="size-5" />
                  <em>{{ videoUploadLabel() }}</em>
                </button>
                <div v-else class="home-commerce-dialog__shots">
                  <span class="home-commerce-dialog__shot">
                    <video :src="video.url" muted />
                    <button type="button" :aria-label="t('删除')" @click="removeVideo"><UIcon name="i-lucide-x" class="size-3" /></button>
                  </span>
                </div>
                <button type="button" class="home-commerce-dialog__library" @click="linkOpen = !linkOpen">{{ t('home.commerce.mediaLink') }}</button>
                <input v-if="linkOpen || form.mediaLink" v-model="form.mediaLink" type="url" :placeholder="t('home.commerce.mediaLinkHint')">
              </div>
              <div v-else-if="field === 'fidelity'" class="field">
                <span>{{ t('home.commerce.fidelity') }}</span>
                <div class="home-commerce-dialog__seg">
                  <button type="button" :class="{ 'is-on': form.fidelity === 'style' }" @click="form.fidelity = 'style'">{{ t('home.commerce.fidelityStyle') }}</button>
                  <button type="button" :class="{ 'is-on': form.fidelity === 'strict' }" @click="form.fidelity = 'strict'">{{ t('home.commerce.fidelityStrict') }}</button>
                </div>
              </div>
              <div v-else-if="field === 'remakeMode'" class="field">
                <span>{{ t('home.commerce.remakeMode') }}</span>
                <div class="home-commerce-dialog__seg">
                  <button type="button" :class="{ 'is-on': form.remakeMode === 'strict' }" @click="form.remakeMode = 'strict'">{{ t('home.commerce.remakeStrict') }}</button>
                  <button type="button" :class="{ 'is-on': form.remakeMode === 'structure' }" @click="form.remakeMode = 'structure'">{{ t('home.commerce.remakeStructure') }}</button>
                </div>
              </div>
              <label v-else-if="field === 'name'">
                <span class="home-commerce-dialog__legend">{{ t('home.commerce.productName') }}<i v-if="isRequired('name')" class="home-commerce-dialog__req">*</i></span>
                <input v-model="form.name" type="text" maxlength="1000" :placeholder="t('home.commerce.productNameHint')">
              </label>
              <label v-else-if="field === 'selling'">
                <span class="home-commerce-dialog__legend">
                  <span>{{ sellingLabel() }}<i v-if="isRequired('selling')" class="home-commerce-dialog__req">*</i></span>
                  <em class="home-commerce-dialog__meter">{{ form.copy.length }}/{{ active.copyMax || 200 }}</em>
                </span>
                <textarea v-model="form.copy" :maxlength="active.copyMax || 200" rows="4" :placeholder="toolText('copyHint', 'home.commerce.extraHint')" />
              </label>
              <label v-else-if="field === 'extra'">
                <span class="home-commerce-dialog__legend">
                  <span>{{ toolText('extraLabel', 'home.commerce.extra') }}</span>
                  <em class="home-commerce-dialog__meter">{{ form.extra.length }}/{{ active.extraMax || 500 }}</em>
                </span>
                <textarea v-model="form.extra" :maxlength="active.extraMax || 500" rows="4" :placeholder="toolText('extraHint', 'home.commerce.extraHint')" />
              </label>
              <div v-else-if="isExtraShotField(field)" class="field">
                <span class="home-commerce-dialog__legend">
                  {{ extraLabel(field) }}{{ extraShotMax(field) > 1 ? ` (${extraShots[field].length}/${extraShotMax(field)})` : '' }}
                  <button type="button" class="home-commerce-dialog__library" @click="requireLogin() && (picking = field)">{{ t('从资产库选择') }}</button>
                </span>
                <div class="home-commerce-dialog__shots">
                  <span v-for="(item, index) in extraShots[field]" :key="item.key" class="home-commerce-dialog__shot">
                    <img :src="item.url" alt="">
                    <button type="button" :aria-label="t('删除')" @click="removeExtra(field, index)"><UIcon name="i-lucide-x" class="size-3" /></button>
                  </span>
                  <button
                    v-if="extraShots[field].length < extraShotMax(field)"
                    type="button"
                    class="home-commerce-dialog__add"
                    :aria-label="extraUploadLabel(field)"
                    @click="openExtraPicker(field)"
                  >
                    <UIcon name="i-lucide-plus" class="size-5" />
                  </button>
                </div>
              </div>
              <div v-else-if="field === 'setItems'" class="field">
                <span>{{ t('home.commerce.setItems') }}<i v-if="isRequired('setItems')" class="home-commerce-dialog__req">*</i></span>
                <div class="home-commerce-dialog__picks">
                  <button
                    v-for="item in active.setItems"
                    :key="item"
                    type="button"
                    :class="{ 'is-on': form.setItems.includes(item) }"
                    :aria-pressed="form.setItems.includes(item)"
                    @click="form.setItems = togglePick(form.setItems, item)"
                  >
                    <i class="home-commerce-dialog__tick" aria-hidden="true" />
                    {{ t(`home.commerce.setItem.${item}`) }}
                  </button>
                </div>
              </div>
              <div v-else-if="field === 'pageModules'" class="field">
                <span>{{ t('home.commerce.pageModules') }}<i v-if="isRequired('pageModules')" class="home-commerce-dialog__req">*</i></span>
                <div class="home-commerce-dialog__picks">
                  <button
                    v-for="item in active.pageModules"
                    :key="item"
                    type="button"
                    :class="{ 'is-on': form.pageModules.includes(item) }"
                    :aria-pressed="form.pageModules.includes(item)"
                    @click="form.pageModules = togglePick(form.pageModules, item)"
                  >
                    <i class="home-commerce-dialog__tick" aria-hidden="true" />
                    {{ t(`home.commerce.pageModule.${item}`) }}
                  </button>
                </div>
              </div>
              <div v-else-if="field === 'imageType'" class="field">
                <span>{{ t('home.commerce.imageType') }}</span>
                <div class="home-commerce-dialog__seg">
                  <button type="button" :class="{ 'is-on': form.imageType === 'hero' }" @click="form.imageType = 'hero'">{{ t('home.commerce.imageHero') }}</button>
                  <button type="button" :class="{ 'is-on': form.imageType === 'banner' }" @click="form.imageType = 'banner'">{{ t('home.commerce.imageBanner') }}</button>
                </div>
              </div>
              <div v-else-if="field === 'promoType'" class="field">
                <span>{{ t('home.commerce.promoType') }}</span>
                <StudioSelect
                  v-model="form.promoType"
                  :options="[{ value: 'discount', label: t('home.commerce.promoDiscount') }, { value: 'launch', label: t('home.commerce.promoLaunch') }]"
                  :sr-label="t('home.commerce.promoType')"
                />
              </div>
              <div v-else-if="field === 'look'" class="field">
                <span>{{ t('home.commerce.look') }}</span>
                <StudioSelect
                  v-model="form.look"
                  :options="opts(active.looks, item => t(`home.commerce.look${item === 'promo' ? 'Promo' : 'Clean'}`))"
                  :sr-label="t('home.commerce.look')"
                />
              </div>
              <div v-else-if="field === 'sceneText'" class="field">
                <span>{{ t('home.commerce.sceneText') }}</span>
                <div class="home-commerce-dialog__seg">
                  <button type="button" :class="{ 'is-on': form.sceneText === 'none' }" @click="form.sceneText = 'none'">{{ t('home.commerce.sceneTextNone') }}</button>
                  <button type="button" :class="{ 'is-on': form.sceneText === 'text' }" @click="form.sceneText = 'text'">{{ t('home.commerce.sceneTextOn') }}</button>
                </div>
              </div>
              <div v-else-if="field === 'display'" class="field">
                <span>{{ t('home.commerce.display') }}</span>
                <div class="home-commerce-dialog__seg is-3">
                  <button type="button" :class="{ 'is-on': form.display === 'model' }" @click="form.display = 'model'">{{ t('home.commerce.displayModel') }}</button>
                  <button type="button" :class="{ 'is-on': form.display === 'flat' }" @click="form.display = 'flat'">{{ t('home.commerce.displayFlat') }}</button>
                  <button type="button" :class="{ 'is-on': form.display === 'hang' }" @click="form.display = 'hang'">{{ t('home.commerce.displayHang') }}</button>
                </div>
              </div>
              <div v-else-if="field === 'scene'" class="field">
                <span>{{ t('home.commerce.scene') }}</span>
                <StudioSelect
                  v-model="form.scene"
                  :options="opts(active.scenes, item => t(`home.commerce.scene${item === 'street' ? 'Street' : item === 'lifestyle' ? 'Lifestyle' : 'Studio'}`))"
                  :sr-label="t('home.commerce.scene')"
                />
              </div>
              <div v-else-if="field === 'tone'" class="field">
                <span>{{ t('home.commerce.tone') }}</span>
                <StudioSelect
                  v-model="form.tone"
                  :options="[{ value: 'warm', label: t('home.commerce.toneWarm') }, { value: 'energetic', label: t('home.commerce.toneEnergetic') }, { value: 'pro', label: t('home.commerce.tonePro') }]"
                  :sr-label="t('home.commerce.tone')"
                />
              </div>
              <div v-else-if="field === 'subtitle'" class="field">
                <span>{{ t('home.commerce.subtitle') }}</span>
                <div class="home-commerce-dialog__seg">
                  <button type="button" :class="{ 'is-on': form.subtitle === 'on' }" @click="form.subtitle = 'on'">{{ t('home.commerce.subtitleOn') }}</button>
                  <button type="button" :class="{ 'is-on': form.subtitle === 'off' }" @click="form.subtitle = 'off'">{{ t('home.commerce.subtitleOff') }}</button>
                </div>
              </div>
              <div v-else-if="field === 'platform'" class="field">
                <span>{{ toolText('platformLabel', 'home.commerce.platform') }}<i v-if="isRequired('platform')" class="home-commerce-dialog__req">*</i></span>
                <StudioSelect
                  v-model="form.platform"
                  :options="opts(active.platforms, item => t(`home.commerce.platforms.${item}`))"
                  :sr-label="t('home.commerce.platform')"
                />
              </div>
              <div v-else-if="field === 'language'" class="field">
                <span>{{ toolText('languageLabel', 'home.commerce.language') }}</span>
                <StudioSelect v-model="form.language" :options="opts(active.languages, langLabel)" :sr-label="toolText('languageLabel', 'home.commerce.language')" />
              </div>
              <div v-else-if="field === 'country'" class="field">
                <span>{{ t('home.commerce.country') }}<i v-if="isRequired('country')" class="home-commerce-dialog__req">*</i></span>
                <StudioSelect v-model="form.country" :options="opts(active.countries, countryLabel)" :sr-label="t('home.commerce.country')" />
              </div>
              <div v-else-if="field === 'ethnicity'" class="field">
                <span>{{ t('home.commerce.ethnicity') }}</span>
                <StudioSelect
                  v-model="form.ethnicity"
                  :options="opts(['asian', 'latino', 'caucasian', 'african', 'middleEast', 'southeast'], item => t(`home.commerce.ethnicities.${item}`))"
                  :sr-label="t('home.commerce.ethnicity')"
                />
              </div>
              <div v-else-if="field === 'ratio'" class="field">
                <span>{{ toolText('ratioLabel', 'home.commerce.ratio') }}</span>
                <StudioSelect v-model="form.ratio" :options="opts(active.ratios, ratioLabel)" :sr-label="t('home.commerce.ratio')" />
              </div>
              <div v-else-if="field === 'count'" class="field">
                <span>{{ toolText('countLabel', 'home.commerce.count') }}</span>
                <div class="home-commerce-dialog__stepper">
                  <button type="button" :aria-label="t('home.commerce.decrease')" :disabled="Number(form.count) <= (active.countMin || 1)" @click="bumpQty('count', -1)">
                    <UIcon name="i-lucide-minus" class="size-3.5" />
                  </button>
                  <input v-model="form.count" type="number" :min="active.countMin || 1" :max="active.countMax || 10" step="1" @change="clampQty('count')">
                  <button type="button" :aria-label="t('home.commerce.increase')" :disabled="Number(form.count) >= (active.countMax || 10)" @click="bumpQty('count', 1)">
                    <UIcon name="i-lucide-plus" class="size-3.5" />
                  </button>
                </div>
              </div>
              <div v-else-if="field === 'screens'" class="field">
                <span>{{ t('home.commerce.screens') }}</span>
                <div class="home-commerce-dialog__stepper">
                  <button type="button" :aria-label="t('home.commerce.decrease')" :disabled="Number(form.screens) <= (active.countMin || 1)" @click="bumpQty('screens', -1)">
                    <UIcon name="i-lucide-minus" class="size-3.5" />
                  </button>
                  <input v-model="form.screens" type="number" :min="active.countMin || 1" :max="active.countMax || 10" step="1" @change="clampQty('screens')">
                  <button type="button" :aria-label="t('home.commerce.increase')" :disabled="Number(form.screens) >= (active.countMax || 10)" @click="bumpQty('screens', 1)">
                    <UIcon name="i-lucide-plus" class="size-3.5" />
                  </button>
                </div>
              </div>
              <div v-else-if="field === 'duration'" class="field">
                <span>{{ t('home.commerce.duration') }}</span>
                <StudioSelect v-model="form.duration" :options="opts(active.durations, durationLabel)" :sr-label="t('home.commerce.duration')" />
              </div>
            </template>
            <p v-if="error" class="home-commerce-dialog__error">{{ error }}</p>
          </div>
          <div class="home-commerce-dialog__submit">
            <button class="home-commerce-dialog__go" :disabled="busy || !ready">
              <UIcon v-if="busy" name="i-lucide-loader-circle" class="size-4 animate-spin" />
              {{ t('home.commerce.generate') }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>

  <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp" multiple hidden @change="onPickFiles">
  <input ref="refInput" type="file" accept="image/png,image/jpeg,image/webp" hidden @change="onPickReference">
  <input ref="extraInput" type="file" accept="image/png,image/jpeg,image/webp" :multiple="extraShotMax(extraTarget) > 1" hidden @change="onPickExtra">
  <input ref="videoInput" type="file" accept="video/mp4,video/quicktime,video/webm" hidden @change="onPickVideo">
  <CanvasAssetPicker
    v-if="picking"
    canvas
    open
    :single="picking !== 'product' && picking !== 'logo'"
    :accept="[picking === 'video' ? 'video' : 'image']"
    :title="picking === 'video' ? t('canvas.workspace.refVideo') : t('从资产库选择')"
    @close="picking = undefined"
    @pick="pickAssets"
  />
</template>

<style scoped>
@import './home-commerce.css';
</style>

<style>
/* StudioSelect 触发器在子组件里，portal 菜单挂到 body，scoped 套不上。 */
.home-commerce-dialog .studio-select {
  width: 100%;
  flex: none;
}

.home-commerce-dialog .studio-select__trigger {
  height: 40px;
  padding: 0 14px 0 16px;
  border: 0;
  border-radius: 14px;
  background: color-mix(in srgb, var(--st-text) 5.5%, var(--st-pop));
  font-size: 14px;
  font-weight: 400;
}

.home-commerce-dialog .studio-select__trigger:hover,
.home-commerce-dialog .studio-select.is-open .studio-select__trigger,
.home-commerce-dialog .studio-select__trigger:focus {
  border-color: transparent;
  background: color-mix(in srgb, var(--st-text) 8%, var(--st-pop));
}

.home-commerce-dialog .studio-select__chevron {
  width: 16px;
  height: 16px;
  color: color-mix(in srgb, var(--st-muted) 88%, transparent);
}
</style>
