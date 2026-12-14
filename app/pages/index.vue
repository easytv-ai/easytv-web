<script setup lang="ts">
import type { Asset, Style } from '~/types/creative'

const { t } = useI18n()

/** 首页匿名可看：上面是画布创作入口，下面是精选成片；资产、创建 Skill、加入创作台需要登录 */
definePageMeta({
  layout: 'studio',
  // 列表页缓存实例：从详情页返回时保留已加载的数据与滚动位置
  keepalive: true,
})

useHead({ title: t('首页') })

const route = useRoute()
const localePath = useLocalePath()
const { requireLogin } = useRequireLogin()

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
  if (!assets?.length)
    return
  entryChat.value?.addAssetAttachments(assets)
}

onMounted(gotoSkillFromQuery)
watch(() => route.query.skill, gotoSkillFromQuery)
</script>

<template>
  <section class="agent-page">
    <div class="agent-hero is-canvas">
      <StudioHomeCanvas />
      <CanvasChat
        ref="entryChat"
        entry
        :canvas-id="0"
        @open-style="styleOpen = true"
        @pick-asset="openAssets"
        @create-skill="openCreate"
      />
    </div>

    <div class="agent-entries">
      <button type="button" class="agent-entry agent-entry--film" @click="goAuth('/create')">
        <span>
          <b>{{ t('一句话成片') }}</b>
          <small>{{ t('home.index.chatDesc') }}</small>
        </span>
        <UIcon name="i-lucide-clapperboard" class="size-8" />
      </button>
      <button type="button" class="agent-entry agent-entry--canvas" @click="goAuth('/canvas')">
        <span>
          <b>{{ t('home.index.infiniteCanvas') }}</b>
          <small>{{ t('home.index.canvasDesc') }}</small>
        </span>
        <UIcon name="i-lucide-layout-grid" class="size-7" />
      </button>
      <NuxtLink :to="localePath('/skills')" class="agent-entry agent-entry--skill">
        <span>
          <b>{{ t('技能广场') }}</b>
          <small>{{ t('home.index.skillDesc') }}</small>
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
