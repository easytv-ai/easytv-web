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

async function loadQuickSkills() {
  const official = await skillApi.list({ page: 1, page_size: 4, source: 'official' }).catch(() => null)
  const items = official?.success ? (official.data?.items ?? []) : []
  if (items.length) {
    quickSkills.value = items
    return
  }
  const fallback = await skillApi.list({ page: 1, page_size: 4 }).catch(() => null)
  if (fallback?.success)
    quickSkills.value = fallback.data?.items ?? []
}

function useQuickSkill(skill: Skill) {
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

// 首页三张入口卡先收起，恢复时再打开
// function goAuth(path: string) {
//   const to = localePath(path)
//   if (!requireLogin(to))
//     return
//   void navigateTo(to)
// }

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
  if (assets?.length)
    entryChat.value?.addAssetAttachments(assets)
}

onMounted(() => {
  gotoSkillFromQuery()
  void loadQuickSkills()
})

watch(() => route.query.skill, gotoSkillFromQuery)
</script>

<template>
  <section class="agent-page">
    <div class="agent-hero" :class="{ 'is-canvas': homeMode === 'canvas' }">
      <h1 v-if="homeMode !== 'canvas'">{{ t('你好，今天想让') }}<em>{{ t('哪个想法') }}</em>{{ t('成片？') }}</h1>
      <!-- 对话创作还没定，先只留画布创作
      <div class="agent-modes" role="tablist">
        <button type="button" role="tab" :aria-selected="homeMode === 'canvas'" :class="{ 'is-on': homeMode === 'canvas' }" @click="homeMode = 'canvas'">{{ t('画布创作') }}</button>
        <button type="button" role="tab" :aria-selected="homeMode === 'dialogue'" :class="{ 'is-on': homeMode === 'dialogue' }" @click="homeMode = 'dialogue'">{{ t('对话创作') }}</button>
      </div>
      -->
      <StudioHomeCanvas v-if="homeMode === 'canvas'" />
      <CanvasChat
        ref="entryChat"
        entry
        :home-mode="homeMode"
        :canvas-id="0"
        @open-style="styleOpen = true"
        @pick-asset="openAssets"
        @create-skill="openCreate"
      />
      <div v-if="homeMode !== 'canvas' && quickSkills.length" class="agent-skills">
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

    <!-- 首页三张入口卡先收起：一句话成片 / 无限画布 / 技能广场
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
    -->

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
