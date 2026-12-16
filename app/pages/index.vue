<script setup lang="ts">
import StudioHomeHero from '~/components/studio/StudioHomeHero.vue'
import type { Asset, Style } from '~/types/creative'

const { t } = useI18n()

/** 首页匿名可看：上面是画布创作入口，下面是精选成片；资产、创建 Skill、加入创作台需要登录 */
definePageMeta({
  layout: 'studio',
  // 列表页缓存实例：从详情页返回时保留已加载的数据与滚动位置
  keepalive: true,
})

useHead(() => ({ title: t('首页') }))

const route = useRoute()
const localePath = useLocalePath()
const { requireLogin } = useRequireLogin()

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

const hero = useTemplateRef('hero')
const entryChat = computed(() => hero.value?.chat)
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
  <section class="agent-page home-page">
    <div class="agent-feed">
      <StudioWorkFeed featured :hot="false">
        <template #before="{ tags, active, select }">
          <StudioHomeHero
            ref="hero"
            :tags="tags"
            :active-tag="active"
            @select-tag="select"
            @open-style="styleOpen = true"
            @pick-asset="openAssets"
            @create-skill="openCreate"
          />
        </template>
      </StudioWorkFeed>
    </div>

    <StudioSkillEditor :open="editorOpen" :skill="null" @close="editorOpen = false" />
    <ClientOnly>
      <CanvasAssetPicker
        canvas
        :open="pickerOpen"
        :title="t('从资产库选择')"
        @close="pickerOpen = false"
        @pick="onAssetPicked"
      />
      <CanvasStyleLibrary
        v-if="styleOpen"
        from-chat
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

.agent-page.home-page {
  padding-top: 0;
}
</style>
