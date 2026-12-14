<script setup lang="ts">
import { useStudioNavigation } from '~/composables/useStudioNavigation'
/**
 * 页面顶部的一级标签（探索：全部 / 关注 / 榜单；资产：生成历史 / 主体库 / 我上传的 / 提示词库 / 回收站）。
 * 各页面仍是独立路由，方便分享与刷新；同一页用 source 区分的标签走查询参数。
 */
interface SectionTab { to: string, label: string, auth?: boolean, source?: 'generated' | 'upload' }

defineProps<{
  items: readonly SectionTab[]
  /** 读屏用的组名 */
  label: string
  /** 当前页用本地标签（如回收站）占住选中态时，路由标签不再高亮 */
  quiet?: boolean
}>()

const emit = defineEmits<{
  select: [item: SectionTab]
}>()

const { t } = useI18n()
const localePath = useLocalePath()
const { displayRoute, navigate: navigateWithFeedback } = useStudioNavigation()
const { requireLogin } = useRequireLogin()

function isOn(item: SectionTab) {
  const route = displayRoute.value
  const resolved = localePath(item.to)
  const pathOn = route.path === resolved || route.path.startsWith(`${resolved}/`)
  if (!pathOn)
    return false
  const current = String(route.query.source ?? '')
  if (item.source === 'generated')
    return current !== 'upload'
  if (item.source)
    return current === item.source
  return true
}

function tabTo(item: SectionTab) {
  if (item.source)
    return localePath({ path: item.to, query: { source: item.source } })
  return localePath(item.to)
}

function gotoTab(event: MouseEvent, item: SectionTab, navigate: (event?: MouseEvent) => unknown) {
  if (item.auth && !requireLogin(localePath(item.to))) {
    event.preventDefault()
    return
  }
  emit('select', item)
  void navigateWithFeedback(event, tabTo(item), navigate)
}
</script>

<template>
  <nav class="section-tabs" :aria-label="label">
    <NuxtLink
      v-for="item in items"
      :key="`${item.to}-${item.source ?? ''}`"
      v-slot="{ href, navigate }"
      :to="tabTo(item)"
      prefetch
      custom
    >
      <a
        :href="href"
        class="section-tabs__item"
        :class="{ 'is-on': !quiet && isOn(item) }"
        :aria-current="!quiet && isOn(item) ? 'page' : undefined"
        @click="gotoTab($event, item, navigate)"
      >
        {{ t(item.label) }}
      </a>
    </NuxtLink>
    <slot />
  </nav>
</template>
