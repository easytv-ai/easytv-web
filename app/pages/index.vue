<script setup lang="ts">
import skillApi from '~/api/skill'
import type { Asset, Skill, Style } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'

const { t } = useI18n()

/** 首页匿名可看：上面是创作入口，下面是精选成片；资产、创建 Skill、加入创作台需要登录 */
definePageMeta({
  layout: 'studio',
  // 列表页缓存实例：从详情页返回时保留已加载的数据与滚动位置
  keepalive: true,
})

useHead({ title: t('首页') })

const route = useRoute()
const localePath = useLocalePath()
const { requireLogin } = useRequireLogin()

const homeMode = ref<'canvas' | 'dialogue'>('canvas')
const quickSkills = ref<Skill[]>([])
const skillsLoading = ref(false)
let skillRequest = 0

/** 对话创作的场景入口。只换提示词和技能，不改下面的精选成片；画布创作不读这些 */
interface HomeScene {
  id: 'creator' | 'drama' | 'commerce' | 'brand' | 'game' | 'mv'
  label: string
  /** 技能分类 */
  skill: string
  hints: string[]
  /** 同一技能分类里再拆开。电商和品牌广告目前都落在「商业广告」 */
  match?: RegExp
}

const HOME_SCENES: HomeScene[] = [
  {
    id: 'creator',
    label: 'home.creator',
    skill: '自媒体创作',
    hints: ['home.creatorHint1', 'home.creatorHint2', 'home.creatorHint3'],
  },
  {
    id: 'drama',
    label: '短剧',
    skill: '短剧漫剧',
    hints: ['home.dramaHint1', 'home.dramaHint2', 'home.dramaHint3'],
  },
  {
    id: 'commerce',
    label: 'home.commerce',
    skill: '商业广告',
    match: /电商|带货|卖点|商品|产品/,
    hints: ['home.commerceHint1', 'home.commerceHint2', 'home.commerceHint3'],
  },
  {
    id: 'brand',
    label: 'home.brand',
    skill: '商业广告',
    match: /广告|品牌|TVC|营销|美妆/,
    hints: ['home.brandHint1', 'home.brandHint2', 'home.brandHint3'],
  },
  {
    id: 'game',
    label: 'home.game',
    skill: '动漫游戏',
    hints: ['home.gameHint1', 'home.gameHint2', 'home.gameHint3'],
  },
  {
    id: 'mv',
    label: '音乐 MV',
    skill: '音乐MV',
    hints: ['home.mvHint1', 'home.mvHint2', 'home.mvHint3'],
  },
]

const homeScene = ref<HomeScene['id']>('creator')
const activeScene = computed(() => HOME_SCENES.find(item => item.id === homeScene.value) || HOME_SCENES[0])
const hintIndex = ref(0)
const scenePlaceholder = computed(() => {
  if (homeMode.value !== 'dialogue')
    return ''
  const hints = activeScene.value?.hints ?? []
  if (!hints.length)
    return ''
  const key = hints[hintIndex.value % hints.length]
  return key ? t(key) : ''
})
const HINT_MS = 4000
let hintTimer: ReturnType<typeof setInterval> | undefined

function stopHintRotation() {
  if (!hintTimer)
    return
  clearInterval(hintTimer)
  hintTimer = undefined
}

function syncHintRotation() {
  stopHintRotation()
  if (homeMode.value !== 'dialogue' || (activeScene.value?.hints.length ?? 0) < 2)
    return
  hintTimer = setInterval(() => {
    const count = activeScene.value?.hints.length ?? 0
    if (count > 1)
      hintIndex.value = (hintIndex.value + 1) % count
  }, HINT_MS)
}

async function loadQuickSkills() {
  const scene = activeScene.value
  if (!scene)
    return
  const seq = ++skillRequest
  skillsLoading.value = true
  try {
    const query = { page: 1, page_size: 12, source: 'official' as const, category: scene.skill || undefined }
    const official = await skillApi.list(query).catch(() => null)
    if (seq !== skillRequest)
      return
    let items = official?.success ? (official.data?.items ?? []) : []
    if (scene.skill)
      items = items.filter(item => item.category === scene.skill)
    if (scene.match)
      items = items.filter(item => scene.match?.test(item.title))
    if (items.length || scene.skill || scene.match) {
      quickSkills.value = items
      return
    }
    const fallback = await skillApi.list({ page: 1, page_size: 8 }).catch(() => null)
    if (seq !== skillRequest)
      return
    quickSkills.value = fallback?.success ? (fallback.data?.items ?? []) : []
  }
  finally {
    if (seq === skillRequest)
      skillsLoading.value = false
  }
}

function useQuickSkill(skill: Skill) {
  if (dramaOpen.value) {
    dramaShell.value?.useSkill(skill.prompt || skill.description || skill.title)
    return
  }
  entryChat.value?.startSkillDraft({
    id: skill.id,
    title: skill.title,
    slug: skill.slug || `/skill/${skill.id}`,
    cover: skill.cover_url || '',
    description: skill.description || '',
    hasGuide: Boolean(skill.guide),
    prompt: skill.prompt,
  })
}

function goAuth(path: string) {
  const to = localePath(path)
  if (!requireLogin(to))
    return
  void navigateTo(to)
}

/** Skill 详情搬到了技能库，旧链接 /?skill=:id（以及 /agent?skill=:id）转过去 */
function gotoSkillFromQuery() {
  const sid = Number(route.query.skill) || 0
  if (sid)
    void navigateTo(localePath({ path: '/skills', query: { skill: String(sid) } }), { replace: true })
}

// ---- 输入栏里的「新建 Skill」 ----
const editorOpen = ref(false)

function openCreate() {
  if (!requireLogin())
    return
  editorOpen.value = true
}

function openAssets() {
  if (!requireLogin())
    return
  pickerOpen.value = true
}

// ---- 风格库 / 资产：交给画布同一套输入栏
const entryChat = ref<any>(null)
const dramaShell = ref<{ useSkill: (prompt: string) => void, addAssets: (assets: Asset[]) => void } | null>(null)
const dramaOpen = computed(() => homeMode.value === 'dialogue' && homeScene.value === 'drama')
const styleOpen = ref(false)
const styleEditOpen = ref(false)
const styleEditTarget = ref<Style | null>(null)
const styleMineVersion = ref(0)
const pickerOpen = ref(false)

function onStylePick(style: Style) {
  entryChat.value?.applyStyle({ id: style.id, name: style.name, prompt: style.prompt || style.name, cover_url: style.cover_url })
}

function onStyleCreate() {
  styleEditTarget.value = null
  styleEditOpen.value = true
}

function onStyleEdit(style: Style) {
  styleEditTarget.value = style
  styleEditOpen.value = true
}

function onStyleSaved() {
  styleMineVersion.value++
  styleEditOpen.value = false
}

function onAssetPicked(assets: Asset[]) {
  pickerOpen.value = false
  if (!assets?.length)
    return
  if (dramaOpen.value)
    dramaShell.value?.addAssets(assets)
  else
    entryChat.value?.addAssetAttachments(assets)
}

onMounted(() => {
  gotoSkillFromQuery()
  syncHintRotation()
})
onActivated(syncHintRotation)
onDeactivated(stopHintRotation)
onBeforeUnmount(stopHintRotation)

watch(homeScene, () => {
  hintIndex.value = 0
  syncHintRotation()
})
watch(homeMode, syncHintRotation)
watch([homeScene, homeMode], () => {
  if (homeMode.value === 'dialogue')
    void loadQuickSkills()
})

watch(() => route.query.skill, gotoSkillFromQuery)
</script>

<template>
  <section class="agent-page">
    <div class="agent-hero" :class="{ 'is-canvas': homeMode === 'canvas' }">
      <div class="agent-modes" role="tablist">
        <button type="button" role="tab" :aria-selected="homeMode === 'canvas'" :class="{ 'is-on': homeMode === 'canvas' }" @click="homeMode = 'canvas'">{{ t('画布创作') }}</button>
        <button type="button" role="tab" :aria-selected="homeMode === 'dialogue'" :class="{ 'is-on': homeMode === 'dialogue' }" @click="homeMode = 'dialogue'">{{ t('对话创作') }}</button>
      </div>
      <div v-if="homeMode === 'dialogue'" class="agent-scenes" role="tablist" :aria-label="t('home.sceneLabel')">
        <button
          v-for="scene in HOME_SCENES"
          :key="scene.id"
          type="button"
          role="tab"
          :aria-selected="homeScene === scene.id"
          :class="{ 'is-on': homeScene === scene.id }"
          @click="homeScene = scene.id"
        >
          {{ t(scene.label) }}
        </button>
      </div>
      <StudioHomeCanvas v-if="homeMode === 'canvas'" />
      <StudioHomeDrama v-show="dramaOpen" ref="dramaShell" @pick-asset="openAssets" />
      <CanvasChat
        v-if="!dramaOpen"
        ref="entryChat"
        entry
        :home-mode="homeMode"
        :entry-placeholder="scenePlaceholder"
        :canvas-id="0"
        @open-style="styleOpen = true"
        @pick-asset="openAssets"
        @create-skill="openCreate"
      />
      <p v-if="homeMode === 'dialogue' && !skillsLoading && activeScene?.skill && !quickSkills.length" class="agent-scene-empty">{{ t('home.empty') }}</p>
      <div v-if="homeMode === 'dialogue' && quickSkills.length" class="agent-skills">
        <button v-for="skill in quickSkills" :key="skill.id" type="button" @click="useQuickSkill(skill)">
          <img v-if="skill.cover_url" :src="resolveMediaUrl(skill.cover_url)" :alt="skill.title">
          <span v-else class="agent-skills__ph" aria-hidden="true">
            <UIcon name="i-lucide-sparkles" class="size-4" />
          </span>
          <span>{{ skill.title }}</span>
        </button>
        <NuxtLink :to="localePath('/skills')">
          {{ t('更多技能') }}
          <UIcon name="i-lucide-chevron-right" class="size-3.5" />
        </NuxtLink>
      </div>
    </div>

    <div class="agent-entries">
      <button type="button" class="agent-entry agent-entry--film" @click="goAuth('/create')">
        <span>
          <b>{{ t('一句话成片') }}</b>
          <small>{{ t('从一句灵感到策划案、分镜和成片') }}</small>
        </span>
        <UIcon name="i-lucide-clapperboard" class="size-8" />
      </button>
      <button type="button" class="agent-entry agent-entry--canvas" @click="goAuth('/canvas')">
        <span>
          <b>{{ t('无限画布') }}</b>
          <small>{{ t('串联灵感，节点式自由创作') }}</small>
        </span>
        <UIcon name="i-lucide-layout-grid" class="size-7" />
      </button>
      <NuxtLink :to="localePath('/skills')" class="agent-entry agent-entry--skill">
        <span>
          <b>{{ t('技能广场') }}</b>
          <small>{{ t('复用官方技能，一键同款') }}</small>
        </span>
        <UIcon name="i-lucide-sparkles" class="size-7" />
      </NuxtLink>
    </div>

    <div class="agent-feed">
      <StudioWorkFeed featured :hot="false" />
    </div>

    <StudioSkillEditor :open="editorOpen" :skill="null" @close="editorOpen = false" />
    <ClientOnly>
      <CanvasAssetPicker
        :open="pickerOpen"
        :title="t('从资产库选择')"
        @close="pickerOpen = false"
        @pick="onAssetPicked"
      />
      <CanvasStyleLibrary
        v-if="styleOpen"
        :open="styleOpen"
        :value="entryChat?.activeStyleId || 0"
        :selected-name="entryChat?.activeStyleName || ''"
        :locked="styleEditOpen"
        :mine-version="styleMineVersion"
        @close="styleOpen = false"
        @pick="onStylePick"
        @clear="entryChat?.applyStyle(null)"
        @create="onStyleCreate"
        @edit="onStyleEdit"
      />
      <CanvasStyleEditModal
        v-if="styleEditOpen"
        :open="styleEditOpen"
        :editing="styleEditTarget"
        @close="styleEditOpen = false"
        @saved="onStyleSaved"
      />
    </ClientOnly>
  </section>
</template>
<style>
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio-parts/growth-pages.css';
@import '~/assets/css/studio-parts/canvas.css';
@import '~/assets/css/studio-parts/features.css';
</style>
